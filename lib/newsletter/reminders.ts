import readline from 'readline'
import { mkdirSync, writeFileSync } from 'fs'
import path from 'path'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { scanShowItems } from '@/lib/aws'
import { hasValidShowDate, showStartHasPassed } from '@/lib/calendar'
import { sendEmail, unsubscribeApiUrl, unsubscribePageUrl } from '@/lib/email'
import { awsRegion } from '@/lib/newsletter-config'
import { reminderIssueId, renderReminder } from '@/lib/newsletter/reminder-email'
import showsData from '@/content/shows.json'
import type { Show } from '@/lib/schema'
import { calendarDateParts } from '@/lib/show-line'
import {
  alreadyReceived,
  isInviteStopError,
  listActive,
  markSent,
  type Subscriber,
} from '@/lib/subscribers'
import { REMINDER_STAGES, type ReminderStage } from '@/newsletters/reminder-copy'

const SEND_INTERVAL_MS = 200

export interface ReminderShow extends Show {
  remindersEnabled: boolean
  skipStages: ReminderStage[]
  reminderSent: Partial<Record<ReminderStage, string>>
}

export interface DueReminder {
  show: ReminderShow
  stage: ReminderStage
  daysUntil: number
}

function showsTable(): string | undefined {
  const name = process.env.SHOWS_TABLE?.trim()
  return name || undefined
}

let documentClient: DynamoDBDocumentClient | undefined

function db(): DynamoDBDocumentClient {
  if (!documentClient) {
    documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({ region: awsRegion() }), {
      marshallOptions: { removeUndefinedValues: true },
    })
  }
  return documentClient
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

function stageList(value: unknown): ReminderStage[] {
  const raw = value instanceof Set ? [...value] : Array.isArray(value) ? value : []
  return raw.filter((item): item is ReminderStage => item === 'd30' || item === 'd7' || item === 'd0')
}

function sentMap(value: unknown): Partial<Record<ReminderStage, string>> {
  if (!value || typeof value !== 'object' || value instanceof Set) return {}
  const sent: Partial<Record<ReminderStage, string>> = {}
  for (const stage of REMINDER_STAGES) {
    const stamp = text((value as Record<string, unknown>)[stage])
    if (stamp) sent[stage] = stamp
  }
  return sent
}

export function parseReminderShow(item: object): ReminderShow | null {
  const record = item as Record<string, unknown>
  const id = text(record.id)
  const date = text(record.date)
  const venue = text(record.venue)
  const city = text(record.city)
  const state = text(record.state)
  if (!id || !date || !venue || !city || !state) return null
  const show: ReminderShow = {
    id,
    date,
    venue,
    city,
    state,
    isUpcoming: false,
    remindersEnabled: record.remindersEnabled !== false,
    skipStages: stageList(record.skipStages),
    reminderSent: sentMap(record.reminderSent),
  }
  const address = text(record.address)
  const time = text(record.time)
  const doors = text(record.doors)
  const ticketUrl = text(record.ticketUrl)
  if (address) show.address = address
  if (time) show.time = time
  if (doors) show.doors = doors
  if (ticketUrl) show.ticketUrl = ticketUrl
  return show
}

export function newYorkDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function calendarDaysBetween(fromDate: string, toDate: string): number | null {
  if (!hasValidShowDate({ date: fromDate }) || !hasValidShowDate({ date: toDate })) return null
  const [fromYear, fromMonth, fromDay] = fromDate.split('-').map(Number)
  const [toYear, toMonth, toDay] = toDate.split('-').map(Number)
  const fromUtc = Date.UTC(fromYear, fromMonth - 1, fromDay)
  const toUtc = Date.UTC(toYear, toMonth - 1, toDay)
  return Math.round((toUtc - fromUtc) / 86400000)
}

export function daysUntilShow(show: { date?: string }, now = new Date()): number | null {
  if (!show.date || !hasValidShowDate(show)) return null
  return calendarDaysBetween(newYorkDate(now), show.date)
}

export function shiftCalendarDate(date: string, days: number): string | null {
  if (!hasValidShowDate({ date })) return null
  const [year, month, day] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day + days))
  const shiftedYear = utc.getUTCFullYear()
  const shiftedMonth = String(utc.getUTCMonth() + 1).padStart(2, '0')
  const shiftedDay = String(utc.getUTCDate()).padStart(2, '0')
  return `${shiftedYear}-${shiftedMonth}-${shiftedDay}`
}

export function windowOpenDate(showDate: string, stage: ReminderStage): string | null {
  if (stage === 'd30') return shiftCalendarDate(showDate, -30)
  if (stage === 'd7') return shiftCalendarDate(showDate, -7)
  return hasValidShowDate({ date: showDate }) ? showDate : null
}

export function formatLongDate(date: string): string {
  const parts = calendarDateParts(date)
  if (!parts) return date
  return `${parts.weekday}, ${parts.month} ${parts.day}, ${parts.year}`
}

export function stageBlockReason(show: ReminderShow, stage: ReminderStage, now = new Date()): string | null {
  if (stageIsDue(show, stage, now)) return null
  if (!hasValidShowDate(show)) return 'no date'
  const days = daysUntilShow(show, now)
  if (days === null) return 'no date'
  if (days < 0) return 'show is in the past'
  if (show.remindersEnabled === false) return 'reminders are off'
  if (show.skipStages.includes(stage)) return 'skipped'
  if (show.reminderSent[stage]) return 'already sent'
  if (stage === 'd0' && days === 0 && showStartHasPassed(show, now)) return 'start time has passed'
  if (stage === 'd30' && days > 30) return 'window has not opened'
  if (stage === 'd30' && days < 21) return 'window has closed'
  if (stage === 'd7' && days > 7) return 'window has not opened'
  if (stage === 'd7' && days < 4) return 'window has closed'
  if (stage === 'd0' && days > 0) return 'window has not opened'
  return 'not due'
}

export function stageWindowOpen(show: ReminderShow, stage: ReminderStage, now = new Date()): boolean {
  if (!hasValidShowDate(show)) return false
  const days = daysUntilShow(show, now)
  if (days === null || days < 0) return false
  if (stage === 'd30') return days <= 30 && days >= 21
  if (stage === 'd7') return days <= 7 && days >= 4
  return days === 0 && !showStartHasPassed(show, now)
}

export function stageIsDue(show: ReminderShow, stage: ReminderStage, now = new Date()): boolean {
  if (show.remindersEnabled === false) return false
  if (show.skipStages.includes(stage)) return false
  if (show.reminderSent[stage]) return false
  return stageWindowOpen(show, stage, now)
}

export function dueReminders(shows: ReminderShow[], now = new Date()): DueReminder[] {
  const due: DueReminder[] = []
  for (const show of shows) {
    const days = daysUntilShow(show, now)
    if (days === null) continue
    for (const stage of REMINDER_STAGES) {
      if (stageIsDue(show, stage, now)) due.push({ show, stage, daysUntil: days })
    }
  }
  return due
}

export async function loadReminderShows(): Promise<ReminderShow[]> {
  const table = showsTable()
  const raw = table ? await scanShowItems(table) : (showsData as object[])
  return raw
    .map((item) => parseReminderShow(item))
    .filter((show): show is ReminderShow => show !== null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export async function loadReminderShow(id: string): Promise<ReminderShow | null> {
  const shows = await loadReminderShows()
  return shows.find((show) => show.id === id) ?? null
}

async function updateShow(id: string, expression: string, names: Record<string, string> | undefined, values: Record<string, unknown>): Promise<void> {
  const table = showsTable()
  if (!table) throw new Error('SHOWS_TABLE is unset')
  await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { id },
      UpdateExpression: expression,
      ConditionExpression: 'attribute_exists(id)',
      ...(names ? { ExpressionAttributeNames: names } : {}),
      ...(Object.keys(values).length > 0 ? { ExpressionAttributeValues: values } : {}),
    })
  )
}

export async function setRemindersEnabled(id: string, enabled: boolean): Promise<void> {
  await updateShow(id, 'SET remindersEnabled = :enabled', undefined, { ':enabled': enabled })
}

export async function skipReminderStage(id: string, stage: ReminderStage): Promise<void> {
  const show = await loadReminderShow(id)
  if (!show) throw new Error(`No show with id ${id}`)
  const skipStages = [...new Set([...show.skipStages, stage])]
  await updateShow(id, 'SET skipStages = :stages', undefined, { ':stages': new Set(skipStages) })
}

export async function unskipReminderStage(id: string, stage: ReminderStage): Promise<void> {
  const show = await loadReminderShow(id)
  if (!show) throw new Error(`No show with id ${id}`)
  const skipStages = show.skipStages.filter((item) => item !== stage)
  if (skipStages.length === 0) {
    await updateShow(id, 'REMOVE skipStages', undefined, {})
    return
  }
  await updateShow(id, 'SET skipStages = :stages', undefined, { ':stages': new Set(skipStages) })
}

export async function markReminderSent(id: string, stage: ReminderStage, sentAt: string): Promise<void> {
  const show = await loadReminderShow(id)
  if (!show) throw new Error(`No show with id ${id}`)
  const reminderSent = { ...show.reminderSent, [stage]: sentAt }
  await updateShow(id, 'SET reminderSent = :sent', undefined, { ':sent': reminderSent })
}

export function reminderStatusLines(show: ReminderShow): string[] {
  const lines = [
    `${show.id}  ${show.venue}  ${show.date}`,
    `Reminders: ${show.remindersEnabled ? 'on' : 'off'}`,
    `Skip: ${show.skipStages.length > 0 ? show.skipStages.join(', ') : 'none'}`,
    'Sent:',
  ]
  for (const stage of REMINDER_STAGES) {
    lines.push(`  ${stage}  ${show.reminderSent[stage] ?? 'not sent'}`)
  }
  return lines
}

export function calendarLines(shows: ReminderShow[], now = new Date()): string[] {
  const lines: string[] = []
  const upcoming = shows.filter((show) => {
    const days = daysUntilShow(show, now)
    return days !== null && days >= 0 && hasValidShowDate(show)
  })
  if (upcoming.length === 0) return ['No upcoming shows.']
  for (const show of upcoming) {
    lines.push(`${show.id}  ${show.venue}  ${show.date}`)
    for (const stage of REMINDER_STAGES) {
      const opens = windowOpenDate(show.date, stage)
      const notes = [
        show.skipStages.includes(stage) ? 'skipped' : '',
        show.reminderSent[stage] ? `sent ${show.reminderSent[stage]}` : '',
        show.remindersEnabled ? '' : 'reminders off',
      ].filter(Boolean)
      const when = opens ? `${opens}  ${formatLongDate(opens)}` : 'unknown'
      lines.push(`  ${stage}  ${when}${notes.length ? `  ${notes.join(', ')}` : ''}`)
    }
  }
  return lines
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

export interface ReminderRunOptions {
  mode: 'due' | 'calendar' | 'preview' | 'test' | 'send'
  showId?: string
  stage?: ReminderStage
  testAddress?: string
  dryRun?: boolean
  yes?: boolean
  now?: Date
}

function requireStage(stage: string | undefined): ReminderStage {
  if (stage === 'd30' || stage === 'd7' || stage === 'd0') return stage
  throw new Error('Pass --stage d30, d7, or d0')
}

async function deliver(
  show: ReminderShow,
  stage: ReminderStage,
  subscriber: Subscriber,
  subjectPrefix = ''
): Promise<void> {
  const rendered = renderReminder({
    show,
    stage,
    unsubscribeUrl: unsubscribePageUrl(subscriber.email, subscriber.unsubscribeToken),
  })
  await sendWithRetry(() =>
    sendEmail({
      to: subscriber.email,
      subject: `${subjectPrefix}${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      unsubscribeApiUrl: unsubscribeApiUrl(subscriber.email, subscriber.unsubscribeToken),
    })
  )
}

export async function runReminders(options: ReminderRunOptions): Promise<void> {
  const now = options.now ?? new Date()
  const shows = await loadReminderShows()

  if (options.mode === 'calendar') {
    for (const line of calendarLines(shows, now)) console.log(line)
    return
  }

  if (options.mode === 'preview' || options.mode === 'test') {
    if (!options.showId) throw new Error('Pass --show <showId>')
    const stage = requireStage(options.stage)
    const show = shows.find((item) => item.id === options.showId)
    if (!show) throw new Error(`No show with id ${options.showId}`)
    if (options.mode === 'preview') {
      const rendered = renderReminder({
        show,
        stage,
        unsubscribeUrl: unsubscribePageUrl('preview@example.com', 'preview-token'),
      })
      const dir = path.join(process.cwd(), '.data')
      mkdirSync(dir, { recursive: true })
      const file = path.join(dir, 'reminder-preview.html')
      writeFileSync(file, rendered.html)
      console.log(file)
      return
    }
    const address = options.testAddress?.trim()
    if (!address) throw new Error('Pass --test you@example.com')
    await deliver(show, stage, { email: address, status: 'active', unsubscribeToken: 'test-token', createdAt: '' }, '[TEST] ')
    console.log(`Test sent to ${address}`)
    return
  }

  if (options.mode === 'due') {
    const subscribers = await listActive()
    const due = dueReminders(shows, now)
    if (due.length === 0) {
      console.log('Nothing due.')
      return
    }
    for (const item of due) {
      const remaining = subscribers.filter(
        (subscriber) => !alreadyReceived(subscriber, reminderIssueId(item.show.id, item.stage))
      ).length
      console.log(
        `${item.show.id}  ${item.show.venue}  ${item.show.date}  ${item.stage}  ${item.daysUntil} days away  ${remaining} recipients`
      )
    }
    return
  }

  const subscribers = await listActive()
  let targets = dueReminders(shows, now)
  if (options.showId || options.stage) {
    if (!options.showId || !options.stage) throw new Error('Pass both --show and --stage')
    const stage = requireStage(options.stage)
    const show = shows.find((item) => item.id === options.showId)
    if (!show) throw new Error(`No show with id ${options.showId}`)
    const reason = stageBlockReason(show, stage, now)
    if (reason === 'already sent') {
      console.log(`${show.id} ${stage} already sent at ${show.reminderSent[stage]}.`)
      console.log(`Summary: sent 0, skipped ${subscribers.length} (already received), failed 0`)
      return
    }
    if (reason) {
      console.log(`${show.id} ${stage} is not due (${reason}).`)
      return
    }
    const days = daysUntilShow(show, now) ?? 0
    targets = [{ show, stage, daysUntil: days }]
  }

  if (targets.length === 0) {
    if (!options.showId && !options.stage) {
      const recorded = shows.flatMap((show) => {
        if (show.remindersEnabled === false) return []
        const days = daysUntilShow(show, now)
        if (days === null) return []
        return REMINDER_STAGES.filter(
          (stage) => show.reminderSent[stage] && !show.skipStages.includes(stage) && stageWindowOpen(show, stage, now)
        ).map((stage) => ({ show, stage }))
      })
      if (recorded.length > 0) {
        for (const item of recorded) {
          console.log(`${item.show.id} ${item.stage} already sent at ${item.show.reminderSent[item.stage]}.`)
          console.log(`Summary: sent 0, skipped ${subscribers.length} (already received), failed 0`)
        }
        return
      }
    }
    console.log('Nothing due.')
    return
  }

  if (!options.dryRun && !options.yes && !process.stdin.isTTY) {
    throw new Error('Refusing to send without a TTY. Pass --yes for a scheduled run.')
  }

  let sent = 0
  let skipped = 0
  let failed = 0

  for (const target of targets) {
    const issueId = reminderIssueId(target.show.id, target.stage)
    const pending = subscribers.filter((subscriber) => subscriber.status === 'active' && !alreadyReceived(subscriber, issueId))
    const already = subscribers.length - pending.length
    console.log(`${target.show.id}  ${target.show.venue}  ${target.stage}  ${pending.length} recipients`)
    if (options.dryRun) {
      for (const subscriber of pending) console.log(subscriber.email)
      console.log('Dry run: no email sent and no records updated.')
      skipped += already
      continue
    }
    if (subscribers.length === 0) {
      console.log('No active subscribers. Nothing to send.')
      continue
    }
    if (!options.yes) {
      const typed = await ask(`Type ${pending.length} to send: `)
      if (typed !== String(pending.length)) {
        console.error('Count did not match. Nothing sent.')
        process.exit(1)
      }
    }

    let stageFailed = 0
    let consecutiveStops = 0
    let nextSendAt = 0
    let stopped = false
    for (const subscriber of pending) {
      if (subscriber.status !== 'active') {
        skipped += 1
        continue
      }
      const wait = nextSendAt - Date.now()
      if (wait > 0) await sleep(wait)
      nextSendAt = Date.now() + SEND_INTERVAL_MS
      try {
        await deliver(target.show, target.stage, subscriber)
        await markSent(subscriber.email, issueId)
        sent += 1
        consecutiveStops = 0
        console.log(`Sent ${subscriber.email}`)
      } catch (error) {
        failed += 1
        stageFailed += 1
        const name = error instanceof Error ? error.name : 'Error'
        const message = error instanceof Error ? error.message : String(error)
        console.error(`Failed ${subscriber.email}: ${name}: ${message}`)
        if (isInviteStopError(name)) {
          consecutiveStops += 1
          if (consecutiveStops >= 2) {
            console.error('Stopping: SES rejected two recipients in a row. Check the account before sending again.')
            stopped = true
            break
          }
        } else {
          consecutiveStops = 0
        }
      }
    }
    skipped += already
    if (!stopped && stageFailed === 0 && subscribers.length > 0) {
      await markReminderSent(target.show.id, target.stage, new Date().toISOString())
      console.log(`Recorded ${target.show.id} ${target.stage}.`)
    }
    if (stopped) break
  }

  console.log(`Summary: sent ${sent}, skipped ${skipped} (already received), failed ${failed}`)
  if (failed > 0) process.exitCode = 1
}
