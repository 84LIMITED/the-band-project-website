import { existsSync, readFileSync } from 'fs'
import {
  applyNewsletterScriptDefaults,
  assertLiveSiteUrl,
  fromEmailAddress,
  postalAddressIsSet,
} from '../../lib/newsletter-config'
import { runReminders, type ReminderRunOptions } from '../../lib/newsletter/reminders'
import type { ReminderStage } from '../../newsletters/reminder-copy'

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

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function parseArgs(argv: string[]): ReminderRunOptions {
  let due = false
  let calendar = false
  let preview = false
  let send = false
  let dryRun = false
  let yes = false
  let showId: string | undefined
  let stage: string | undefined
  let testAddress: string | undefined

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--due') due = true
    else if (arg === '--calendar') calendar = true
    else if (arg === '--preview') preview = true
    else if (arg === '--send') send = true
    else if (arg === '--dry-run') dryRun = true
    else if (arg === '--yes') yes = true
    else if (arg === '--show') {
      if (!next || next.startsWith('--')) fail('Pass --show <showId>')
      showId = next
      index += 1
    } else if (arg === '--stage') {
      if (!next || next.startsWith('--')) fail('Pass --stage d30, d7, or d0')
      stage = next
      index += 1
    } else if (arg === '--test') {
      if (!next || next.startsWith('--')) fail('Pass --test you@example.com')
      testAddress = next
      index += 1
    } else {
      fail(`Unknown flag ${arg}`)
    }
  }

  const chosen = [preview, Boolean(testAddress), send].filter(Boolean).length
  if (chosen > 1) fail('Choose one of --preview, --test, or --send')
  if (dryRun && !send) fail('--dry-run is only used with --send')
  if ((showId && !stage) || (!showId && stage)) {
    if (preview || testAddress || send) fail('Pass both --show and --stage')
  }
  if (stage && stage !== 'd30' && stage !== 'd7' && stage !== 'd0') fail('Pass --stage d30, d7, or d0')

  let mode: ReminderRunOptions['mode'] = 'due'
  if (calendar) mode = 'calendar'
  else if (preview) mode = 'preview'
  else if (testAddress) mode = 'test'
  else if (send) mode = 'send'
  else if (due || argv.length === 0) mode = 'due'

  return {
    mode,
    showId,
    stage: stage as ReminderStage | undefined,
    testAddress,
    dryRun,
    yes,
  }
}

async function main(): Promise<void> {
  loadLocalEnv()
  const options = parseArgs(process.argv.slice(2))
  if (!postalAddressIsSet()) {
    fail(
      'Refusing to run: set POSTAL_ADDRESS in lib/newsletter-config.ts to a real mailing address. CAN-SPAM requires one, and it is still TODO.'
    )
  }

  applyNewsletterScriptDefaults()
  if (options.mode === 'test' || options.mode === 'send') {
    assertLiveSiteUrl()
    if (!options.dryRun && !fromEmailAddress()) fail('NEWSLETTER_FROM_EMAIL is unset')
  }

  await runReminders(options)
}

main().catch((error) => {
  const name = error instanceof Error ? error.name : 'Error'
  const message = error instanceof Error ? error.message : String(error)
  console.error(`${name}: ${message}`)
  process.exit(1)
})
