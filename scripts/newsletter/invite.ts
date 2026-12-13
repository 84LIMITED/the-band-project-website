import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'fs'
import path from 'path'
import readline from 'readline'
import { getNextShow } from '../../lib/aws'
import { sendEmail, unsubscribeApiUrl } from '../../lib/email'
import { INVITE_SUBJECT, inviteQueryUrl, renderInvite } from '../../lib/invite-email'
import {
  applyNewsletterScriptDefaults,
  assertLiveSiteUrl,
  fromEmailAddress,
  postalAddressIsSet,
  siteUrl,
} from '../../lib/newsletter-config'
import type { Show } from '../../lib/schema'
import {
  claimInvite,
  deletePruneCandidate,
  isInviteStopError,
  listImportedSubscribers,
  listInviteCandidates,
  listPruneCandidates,
  newToken,
  pruneCutoff,
  rollbackInvite,
  type Subscriber,
} from '../../lib/subscribers'

const GROUPS = ['guests', 'wix', 'other'] as const
const LIMIT_CAP = 250
const SEND_INTERVAL_MS = 200

function loadLocalEnv(): void {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq === -1) continue
      const key = trimmed.slice(0, eq).trim()
      let value = trimmed.slice(eq + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}

function argValue(flag: string): string | undefined {
  const args = process.argv
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index + 1]
    if (args[index] === flag && value && !value.startsWith('--')) return value
  }
  return undefined
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isThrottle(error: unknown): boolean {
  const name = error instanceof Error ? error.name : ''
  const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode
  return (
    status === 429 ||
    name === 'TooManyRequestsException' ||
    name === 'Throttling' ||
    name === 'ThrottlingException' ||
    name === 'LimitExceededException'
  )
}

async function sendWithRetry(task: () => Promise<void>): Promise<void> {
  let delay = 400
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await task()
      return
    } catch (error) {
      if (!isThrottle(error) || attempt === 4) throw error
      await sleep(delay)
      delay *= 2
    }
  }
}

function ask(prompt: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

function waveId(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  const hour = value('hour') === '24' ? '00' : value('hour')
  return `${value('year')}${value('month')}${value('day')}-${hour}${value('minute')}`
}

function limitValue(): number {
  const raw = argValue('--limit')
  if (!raw) return 25
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    console.error('--limit must be a positive integer')
    process.exit(1)
  }
  if (value > LIMIT_CAP) {
    console.log(`Limit capped at ${LIMIT_CAP}`)
    return LIMIT_CAP
  }
  return value
}

async function nextShow(): Promise<Show | null> {
  try {
    return await getNextShow()
  } catch (error) {
    console.error('invite: could not read the next show', error instanceof Error ? error.message : error)
    return null
  }
}

function printReport(subscribers: Subscriber[]): void {
  const groups = Array.from(new Set([...GROUPS, ...subscribers.map((item) => item.importGroup || 'unset')]))
  const rows = groups.map((group) => {
    const items = subscribers.filter((item) => (item.importGroup || 'unset') === group)
    const invited = items.filter((item) => item.inviteSentAt).length
    const active = items.filter((item) => item.status === 'active').length
    const waves = items.map((item) => item.inviteWave).filter((item): item is string => Boolean(item)).sort()
    return {
      importGroup: group,
      total: items.length,
      notYetInvited: items.filter((item) => !item.inviteSentAt).length,
      invited,
      confirmed: active,
      stillPending: items.filter((item) => item.status === 'pending').length,
      bounced: items.filter((item) => item.status === 'bounced').length,
      complained: items.filter((item) => item.status === 'complained').length,
      unsubscribed: items.filter((item) => item.status === 'unsubscribed').length,
      confirmRate: invited === 0 ? 'n/a' : `${active}/${invited} (${Math.round((active / invited) * 1000) / 10}%)`,
      latestWave: waves.at(-1) || '',
    }
  })
  console.table(rows)
  const latest = subscribers
    .map((item) => item.inviteWave)
    .filter((item): item is string => Boolean(item))
    .sort()
    .at(-1)
  console.log(`Most recent wave: ${latest || 'none'}`)
}

async function main(): Promise<void> {
  loadLocalEnv()
  if (!postalAddressIsSet()) {
    console.error(
      'Refusing to run: set POSTAL_ADDRESS in lib/newsletter-config.ts to a real mailing address. CAN-SPAM requires one, and it is still TODO.'
    )
    process.exit(1)
  }

  const preview = process.argv.includes('--preview')
  const send = process.argv.includes('--send')
  const dryRun = process.argv.includes('--dry-run')
  const report = process.argv.includes('--report')
  const prune = process.argv.includes('--prune')
  const wantsTest = process.argv.includes('--test')
  const testAddress = argValue('--test')
  const modes = [preview, send, wantsTest, report, prune].filter(Boolean).length
  if (modes !== 1) {
    console.error('Choose one of --preview, --test you@example.com, --send, --report, or --prune')
    process.exit(1)
  }
  if (dryRun && !send) {
    console.error('--dry-run is only used with --send')
    process.exit(1)
  }

  if (preview) {
    const show = await nextShow()
    const rendered = renderInvite({
      email: 'preview@example.com',
      confirmToken: 'preview-token',
      unsubscribeToken: 'preview-unsubscribe',
      show,
    })
    const dir = path.join(process.cwd(), '.data')
    mkdirSync(dir, { recursive: true })
    const htmlPath = path.join(dir, 'invite-preview.html')
    const textPath = path.join(dir, 'invite-preview.txt')
    writeFileSync(htmlPath, rendered.html)
    writeFileSync(textPath, rendered.text)
    console.log(`Wrote ${htmlPath}`)
    console.log(`Wrote ${textPath}`)
    return
  }

  applyNewsletterScriptDefaults()
  if (wantsTest || send) assertLiveSiteUrl()

  if (wantsTest) {
    if (!testAddress) {
      console.error('Pass an address: npm run newsletter:invite -- --test you@example.com')
      process.exit(1)
    }
    if (!fromEmailAddress()) {
      console.error('Set NEWSLETTER_FROM_EMAIL before sending a test.')
      process.exit(1)
    }
    const show = await nextShow()
    const addresses = testAddress.split(',').map((item) => item.trim()).filter(Boolean)
    for (const address of addresses) {
      const token = newToken()
      const unsubscribeToken = newToken()
      const rendered = renderInvite({ email: address, confirmToken: token, unsubscribeToken, show })
      await sendWithRetry(() =>
        sendEmail({
          to: address,
          subject: `[TEST] ${rendered.subject}`,
          html: rendered.html,
          text: rendered.text,
          unsubscribeApiUrl: unsubscribeApiUrl(address, unsubscribeToken),
        })
      )
      console.log(`Test sent to ${address}`)
      await sleep(SEND_INTERVAL_MS)
    }
    return
  }

  if (report) {
    printReport(await listImportedSubscribers())
    return
  }

  if (prune) {
    const raw = argValue('--older-than')
    const days = Number(raw)
    if (!raw || !Number.isInteger(days) || days < 1) {
      console.error('Pass a number of days: --prune --older-than 30')
      process.exit(1)
    }
    const cutoff = pruneCutoff(days)
    const rows = await listPruneCandidates(cutoff)
    console.log(`${rows.length} pending imported invitations are older than ${days} days.`)
    if (rows.length === 0) return
    const typed = await ask(`Type ${rows.length} to delete: `)
    if (typed !== String(rows.length)) {
      console.error('Count did not match. Nothing deleted.')
      process.exit(1)
    }
    let deleted = 0
    for (const row of rows) {
      if (await deletePruneCandidate(row.email, cutoff)) deleted += 1
    }
    console.log(`Deleted ${deleted}.`)
    return
  }

  const group = argValue('--group')
  if (!group || !GROUPS.includes(group as (typeof GROUPS)[number])) {
    console.error('--group is required: guests, wix, or other')
    process.exit(1)
  }
  const limit = limitValue()
  const eligible = await listInviteCandidates(group)
  const wave = eligible.slice(0, limit)
  const id = waveId()
  console.log(`Group ${group}`)
  console.log(`Eligible ${eligible.length}`)
  console.log(`This wave ${wave.length}`)
  console.log(`Subject ${INVITE_SUBJECT}`)
  console.log(`Wave ${id}`)

  if (dryRun) {
    console.log('Dry run: no email sent and no records updated.')
    for (const person of wave.slice(0, 3)) {
      const url = `${siteUrl()}/newsletter/confirm?e=${encodeURIComponent(person.email)}&t=<redacted>`
      console.log(`${person.email} ${url}`)
    }
    return
  }

  if (wave.length === 0) {
    console.log('Nothing to send.')
    return
  }
  if (!fromEmailAddress()) {
    console.error('Set NEWSLETTER_FROM_EMAIL before sending.')
    process.exit(1)
  }

  const typed = await ask(`Type ${wave.length} to send: `)
  if (typed !== String(wave.length)) {
    console.error('Count did not match. Nothing sent.')
    process.exit(1)
  }

  const show = await nextShow()
  let sent = 0
  let skipped = 0
  let failed = 0
  let consecutiveStops = 0
  let nextSendAt = 0

  for (const person of wave) {
    const claim = await claimInvite(person.email, id)
    if (!claim.claimed) {
      skipped += 1
      console.log(`${sent} sent, ${skipped} skipped, ${failed} failed`)
      continue
    }

    const wait = nextSendAt - Date.now()
    if (wait > 0) await sleep(wait)
    nextSendAt = Date.now() + SEND_INTERVAL_MS

    try {
      const rendered = renderInvite({
        email: person.email,
        confirmToken: claim.token,
        unsubscribeToken: person.unsubscribeToken,
        show,
      })
      await sendWithRetry(() =>
        sendEmail({
          to: person.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          unsubscribeApiUrl: unsubscribeApiUrl(person.email, person.unsubscribeToken),
        })
      )
      sent += 1
      consecutiveStops = 0
    } catch (error) {
      await rollbackInvite(person.email)
      failed += 1
      const name = error instanceof Error ? error.name : 'Error'
      const message = error instanceof Error ? error.message : String(error)
      console.error(`Failed ${person.email}: ${name}: ${message}`)
      if (isInviteStopError(name)) {
        consecutiveStops += 1
        if (consecutiveStops >= 2) {
          console.error(
            'Stopping the wave: SES rejected two recipients in a row. Check the account before sending again.'
          )
          console.log(`Summary: sent ${sent}, skipped ${skipped}, failed ${failed}, wave ${id}`)
          process.exit(1)
        }
      } else {
        consecutiveStops = 0
      }
    }
    console.log(`${sent} sent, ${skipped} skipped, ${failed} failed`)
  }

  console.log(`Summary: sent ${sent}, skipped ${skipped}, failed ${failed}, wave ${id}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
