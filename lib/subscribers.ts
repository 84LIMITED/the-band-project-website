import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import path from 'path'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import { awsRegion } from '@/lib/newsletter-config'

export type SubscriberStatus = 'pending' | 'active' | 'unsubscribed' | 'bounced' | 'complained'

export interface Subscriber {
  email: string
  status: SubscriberStatus
  confirmToken?: string
  /** Token that confirmed this address. Repeat clicks compare against it. */
  usedConfirmToken?: string
  unsubscribeToken: string
  createdAt: string
  confirmedAt?: string
  unsubscribedAt?: string
  lastConfirmSentAt?: string
  /** Invitation links stay valid until this instant. Website signups omit it and use the 7-day window. */
  confirmExpiresAt?: string
  /** Set when the one-time import invitation goes out. */
  inviteSentAt?: string
  /** Wave id such as 20261209-1015. */
  inviteWave?: string
  /** Set when the welcome email is claimed. Removed if that send fails. */
  welcomeSentAt?: string
  /** `footer`, `shows`, `page`, `import`, or a sanitized `src` value (`[a-z0-9_-]`, max 20). */
  source?: string
  /** `guests`, `wix`, or `other` on imported rows. */
  importGroup?: string
  lastIssueSent?: string
  /** Every issue id this address has been sent, including reminders. */
  issuesSent?: string[]
}

export const CONFIRM_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const INVITE_CONFIRM_MS = 30 * 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const CONFIRM_THROTTLE_MS = 60 * 60 * 1000
const RATE_LIMIT_MAX = 5
const RATE_LIMIT_WINDOW_SEC = 60 * 60
const DATA_FILE = path.join(process.cwd(), '.data', 'subscribers.json')

interface LocalStore {
  subscribers: Subscriber[]
}

export function subscribersTable(): string | undefined {
  const name = process.env.SUBSCRIBERS_TABLE?.trim()
  return name || undefined
}

export function newToken(): string {
  return randomBytes(32).toString('hex')
}

export function tokensMatch(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length === 0 || a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase()
}

export function isValidEmail(value: string): boolean {
  if (value.length < 3 || value.length > 254) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export function confirmTokenFresh(subscriber: Subscriber, now = Date.now()): boolean {
  if (!subscriber.confirmToken) return false
  if (subscriber.confirmExpiresAt) {
    const expires = Date.parse(subscriber.confirmExpiresAt)
    if (Number.isNaN(expires)) return false
    return now <= expires
  }
  if (!subscriber.lastConfirmSentAt) return false
  const sent = Date.parse(subscriber.lastConfirmSentAt)
  if (Number.isNaN(sent)) return false
  return now - sent <= CONFIRM_TTL_MS
}

export type ConfirmDecision =
  | { action: 'activate' }
  | { action: 'already' }
  | { action: 'reject'; reason: 'invalid' | 'expired' }

export function classifyConfirm(subscriber: Subscriber | null, token: string, now = Date.now()): ConfirmDecision {
  if (!subscriber || !token) return { action: 'reject', reason: 'invalid' }
  if (subscriber.status === 'active') {
    if (subscriber.usedConfirmToken && tokensMatch(subscriber.usedConfirmToken, token)) return { action: 'already' }
    return { action: 'reject', reason: 'invalid' }
  }
  if (subscriber.status === 'pending' && subscriber.confirmToken && tokensMatch(subscriber.confirmToken, token)) {
    return confirmTokenFresh(subscriber, now) ? { action: 'activate' } : { action: 'reject', reason: 'expired' }
  }
  return { action: 'reject', reason: 'invalid' }
}

/** Pending resend: new token, back on the 7-day window, invitation bookkeeping left in place. */
export function nextPendingSubscriber(existing: Subscriber, source: string): Subscriber {
  const subscriber: Subscriber = {
    ...existing,
    status: 'pending',
    confirmToken: newToken(),
    source: source || existing.source,
  }
  delete subscriber.lastConfirmSentAt
  delete subscriber.confirmExpiresAt
  return subscriber
}

export function isInviteCandidate(subscriber: Subscriber, group: string): boolean {
  return (
    subscriber.status === 'pending' &&
    subscriber.source === 'import' &&
    subscriber.importGroup === group &&
    !subscriber.inviteSentAt
  )
}

export function pruneCutoff(days: number, now = Date.now()): string {
  return new Date(now - days * DAY_MS).toISOString()
}

export function isPruneCandidate(subscriber: Subscriber, cutoffIso: string): boolean {
  return (
    subscriber.status === 'pending' &&
    subscriber.source === 'import' &&
    Boolean(subscriber.inviteSentAt) &&
    subscriber.inviteSentAt! < cutoffIso
  )
}

export function isInviteStopError(name: string): boolean {
  return name === 'MessageRejected' || name === 'AccountSuspendedException' || name === 'SendingPausedException'
}

function confirmationIsThrottled(subscriber: Subscriber, now = Date.now()): boolean {
  if (!subscriber.lastConfirmSentAt) return false
  const sent = Date.parse(subscriber.lastConfirmSentAt)
  if (Number.isNaN(sent)) return false
  return now - sent < CONFIRM_THROTTLE_MS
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

let writeChain: Promise<void> = Promise.resolve()

async function readLocal(): Promise<LocalStore> {
  try {
    const raw = await readFile(DATA_FILE, 'utf8')
    const parsed = JSON.parse(raw) as LocalStore
    return { subscribers: Array.isArray(parsed.subscribers) ? parsed.subscribers : [] }
  } catch {
    return { subscribers: [] }
  }
}

async function writeLocal(store: LocalStore): Promise<void> {
  await mkdir(path.dirname(DATA_FILE), { recursive: true })
  const tmp = `${DATA_FILE}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(store, null, 2))
  await rename(tmp, DATA_FILE)
}

function withLocal<T>(fn: (store: LocalStore) => Promise<T> | T): Promise<T> {
  const run = writeChain.then(async () => {
    const store = await readLocal()
    const result = await fn(store)
    await writeLocal(store)
    return result
  })
  writeChain = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

export async function getSubscriber(email: string): Promise<Subscriber | null> {
  const table = subscribersTable()
  if (!table) {
    const store = await readLocal()
    return store.subscribers.find((item) => item.email === email) ?? null
  }
  const result = await db().send(new GetCommand({ TableName: table, Key: { email } }))
  return (result.Item as Subscriber | undefined) ?? null
}

async function saveSubscriber(subscriber: Subscriber): Promise<void> {
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const index = store.subscribers.findIndex((item) => item.email === subscriber.email)
      if (index === -1) store.subscribers.push(subscriber)
      else store.subscribers[index] = subscriber
    })
    return
  }
  await db().send(new PutCommand({ TableName: table, Item: subscriber }))
}

export interface PreparedSubscription {
  subscriber: Subscriber
  send: boolean
  created: boolean
}

/**
 * Create or refresh a pending subscription.
 * Returns send: false when no confirmation email should go out.
 */
export async function prepareSubscription(email: string, source: string): Promise<PreparedSubscription> {
  const existing = await getSubscriber(email)
  const now = new Date().toISOString()

  if (!existing) {
    const subscriber: Subscriber = {
      email,
      status: 'pending',
      confirmToken: newToken(),
      unsubscribeToken: newToken(),
      createdAt: now,
      source,
    }
    await saveSubscriber(subscriber)
    return { subscriber, send: true, created: true }
  }

  if (existing.status === 'active' || existing.status === 'bounced' || existing.status === 'complained') {
    return { subscriber: existing, send: false, created: false }
  }

  if (existing.status === 'pending' && confirmationIsThrottled(existing)) {
    return { subscriber: existing, send: false, created: false }
  }

  const subscriber = nextPendingSubscriber(existing, source)
  await saveSubscriber(subscriber)
  return { subscriber, send: true, created: false }
}

export async function markConfirmationSent(email: string): Promise<void> {
  const now = new Date().toISOString()
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (item) item.lastConfirmSentAt = now
    })
    return
  }
  await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { email },
      UpdateExpression: 'SET lastConfirmSentAt = :now',
      ExpressionAttributeValues: { ':now': now },
    })
  )
}

export type ConfirmOutcome =
  | { ok: true; already: false; unsubscribeToken: string }
  | { ok: true; already: true }
  | { ok: false; reason: 'invalid' | 'expired' }

export async function confirmSubscriber(email: string, token: string): Promise<ConfirmOutcome> {
  const subscriber = await getSubscriber(email)
  const decision = classifyConfirm(subscriber, token)
  if (decision.action === 'reject') return { ok: false, reason: decision.reason }
  if (decision.action === 'already') return { ok: true, already: true }

  const now = new Date().toISOString()
  const applied = await applyActivation(email, token, now)
  if (applied && subscriber) return { ok: true, already: false, unsubscribeToken: subscriber.unsubscribeToken }

  const again = classifyConfirm(await getSubscriber(email), token)
  if (again.action === 'already') return { ok: true, already: true }
  if (again.action === 'reject') return { ok: false, reason: again.reason }
  return { ok: false, reason: 'invalid' }
}

async function applyActivation(email: string, token: string, now: string): Promise<boolean> {
  const table = subscribersTable()
  if (!table) {
    let applied = false
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item || classifyConfirm(item, token).action !== 'activate' || !item.confirmToken) return
      item.usedConfirmToken = item.confirmToken
      item.status = 'active'
      item.confirmedAt = now
      delete item.confirmToken
      delete item.confirmExpiresAt
      applied = true
    })
    return applied
  }

  try {
    await db().send(
      new UpdateCommand({
        TableName: table,
        Key: { email },
        UpdateExpression:
          'SET #status = :active, confirmedAt = :now, usedConfirmToken = :token REMOVE confirmToken, confirmExpiresAt',
        ConditionExpression: '#status = :pending AND confirmToken = :token',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':active': 'active',
          ':pending': 'pending',
          ':now': now,
          ':token': token,
        },
      })
    )
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}

export async function unsubscribeSubscriber(email: string, token: string): Promise<boolean> {
  const subscriber = await getSubscriber(email)
  if (!subscriber?.unsubscribeToken || !tokensMatch(subscriber.unsubscribeToken, token)) return false

  const now = new Date().toISOString()
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item?.unsubscribeToken || !tokensMatch(item.unsubscribeToken, token)) return
      item.status = 'unsubscribed'
      item.unsubscribedAt = now
    })
    return true
  }

  try {
    await db().send(
      new UpdateCommand({
        TableName: table,
        Key: { email },
        UpdateExpression: 'SET #status = :status, unsubscribedAt = :now',
        ConditionExpression: 'unsubscribeToken = :token',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':status': 'unsubscribed',
          ':now': now,
          ':token': token,
        },
      })
    )
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}

export async function listActive(): Promise<Subscriber[]> {
  const table = subscribersTable()
  if (!table) {
    const store = await readLocal()
    return store.subscribers.filter((item) => item.status === 'active')
  }

  const items: Subscriber[] = []
  let startKey: Record<string, unknown> | undefined
  do {
    const result = await db().send(
      new ScanCommand({
        TableName: table,
        FilterExpression: '#status = :active',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':active': 'active' },
        ExclusiveStartKey: startKey,
      })
    )
    items.push(...((result.Items as Subscriber[] | undefined) ?? []))
    startKey = result.LastEvaluatedKey
  } while (startKey)
  return items
}

export function receivedIssueIds(subscriber: Pick<Subscriber, 'lastIssueSent' | 'issuesSent'>): string[] {
  const ids = new Set<string>()
  if (subscriber.lastIssueSent) ids.add(subscriber.lastIssueSent)
  const extra = subscriber.issuesSent as unknown
  if (extra instanceof Set) {
    for (const value of extra) if (typeof value === 'string' && value) ids.add(value)
  } else if (Array.isArray(extra)) {
    for (const value of extra) if (typeof value === 'string' && value) ids.add(value)
  }
  return [...ids]
}

export function alreadyReceived(subscriber: Pick<Subscriber, 'lastIssueSent' | 'issuesSent'>, issueId: string): boolean {
  return receivedIssueIds(subscriber).includes(issueId)
}

export async function markSent(email: string, issueId: string): Promise<void> {
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item) return
      const ids = new Set(receivedIssueIds(item))
      ids.add(issueId)
      item.lastIssueSent = issueId
      item.issuesSent = [...ids]
    })
    return
  }

  const current = await db().send(new GetCommand({ TableName: table, Key: { email } }))
  const ids = new Set(receivedIssueIds((current.Item as Subscriber | undefined) ?? { lastIssueSent: undefined }))
  ids.add(issueId)
  await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { email },
      UpdateExpression: 'SET lastIssueSent = :id, issuesSent = :ids',
      ConditionExpression: 'attribute_exists(email)',
      ExpressionAttributeValues: { ':id': issueId, ':ids': new Set(ids) },
    })
  )
}

/** True when this IP is still under 5 subscribe attempts in the current hour. Local dev always allows. */
export async function allowSubscribeAttempt(ip: string): Promise<boolean> {
  const table = subscribersTable()
  if (!table) return true

  const hash = createHash('sha256').update(ip).digest('hex')
  const result = await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { email: `rl#${hash}` },
      UpdateExpression: 'ADD #count :one SET expiresAt = if_not_exists(expiresAt, :exp)',
      ExpressionAttributeNames: { '#count': 'count' },
      ExpressionAttributeValues: {
        ':one': 1,
        ':exp': Math.floor(Date.now() / 1000) + RATE_LIMIT_WINDOW_SEC,
      },
      ReturnValues: 'UPDATED_NEW',
    })
  )
  const count = Number(result.Attributes?.count ?? 0)
  return count <= RATE_LIMIT_MAX
}

async function scanSubscribers(
  filter: string,
  names: Record<string, string>,
  values: Record<string, unknown>
): Promise<Subscriber[]> {
  const table = subscribersTable()
  if (!table) {
    const store = await readLocal()
    return store.subscribers
  }

  const items: Subscriber[] = []
  let startKey: Record<string, unknown> | undefined
  do {
    const result = await db().send(
      new ScanCommand({
        TableName: table,
        FilterExpression: filter,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ExclusiveStartKey: startKey,
      })
    )
    items.push(...((result.Items as Subscriber[] | undefined) ?? []))
    startKey = result.LastEvaluatedKey
  } while (startKey)
  return items
}

export async function listInviteCandidates(group: string): Promise<Subscriber[]> {
  const table = subscribersTable()
  const items = table
    ? await scanSubscribers(
        '#status = :pending AND #source = :import AND importGroup = :group AND attribute_not_exists(inviteSentAt)',
        { '#status': 'status', '#source': 'source' },
        { ':pending': 'pending', ':import': 'import', ':group': group }
      )
    : (await readLocal()).subscribers.filter((item) => isInviteCandidate(item, group))
  return items.filter((item) => isInviteCandidate(item, group)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function listImportedSubscribers(): Promise<Subscriber[]> {
  const table = subscribersTable()
  const items = table
    ? await scanSubscribers('#source = :import', { '#source': 'source' }, { ':import': 'import' })
    : (await readLocal()).subscribers.filter((item) => item.source === 'import')
  return items.filter((item) => item.source === 'import')
}

export async function listPruneCandidates(cutoffIso: string): Promise<Subscriber[]> {
  const table = subscribersTable()
  const items = table
    ? await scanSubscribers(
        '#status = :pending AND #source = :import AND attribute_exists(inviteSentAt) AND inviteSentAt < :cutoff',
        { '#status': 'status', '#source': 'source' },
        { ':pending': 'pending', ':import': 'import', ':cutoff': cutoffIso }
      )
    : (await readLocal()).subscribers.filter((item) => isPruneCandidate(item, cutoffIso))
  return items.filter((item) => isPruneCandidate(item, cutoffIso)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function claimInvite(
  email: string,
  waveId: string
): Promise<{ claimed: true; token: string; confirmExpiresAt: string } | { claimed: false }> {
  const now = new Date().toISOString()
  const token = newToken()
  const confirmExpiresAt = new Date(Date.now() + INVITE_CONFIRM_MS).toISOString()
  const table = subscribersTable()
  if (!table) {
    let claimed = false
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item || item.status !== 'pending' || item.inviteSentAt) return
      item.confirmToken = token
      item.lastConfirmSentAt = now
      item.inviteSentAt = now
      item.inviteWave = waveId
      item.confirmExpiresAt = confirmExpiresAt
      claimed = true
    })
    return claimed ? { claimed: true, token, confirmExpiresAt } : { claimed: false }
  }

  try {
    await db().send(
      new UpdateCommand({
        TableName: table,
        Key: { email },
        UpdateExpression:
          'SET confirmToken = :token, lastConfirmSentAt = :now, inviteSentAt = :now, inviteWave = :wave, confirmExpiresAt = :exp',
        ConditionExpression: '#status = :pending AND attribute_not_exists(inviteSentAt)',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':token': token,
          ':now': now,
          ':wave': waveId,
          ':exp': confirmExpiresAt,
          ':pending': 'pending',
        },
      })
    )
    return { claimed: true, token, confirmExpiresAt }
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return { claimed: false }
    throw error
  }
}

export async function rollbackInvite(email: string): Promise<void> {
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item) return
      delete item.inviteSentAt
      delete item.inviteWave
      delete item.confirmExpiresAt
    })
    return
  }
  await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { email },
      UpdateExpression: 'REMOVE inviteSentAt, inviteWave, confirmExpiresAt',
    })
  )
}

export async function deletePruneCandidate(email: string, cutoffIso: string): Promise<boolean> {
  const table = subscribersTable()
  if (!table) {
    let removed = false
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item || !isPruneCandidate(item, cutoffIso)) return
      store.subscribers = store.subscribers.filter((entry) => entry.email !== email)
      removed = true
    })
    return removed
  }

  try {
    await db().send(
      new DeleteCommand({
        TableName: table,
        Key: { email },
        ConditionExpression: '#status = :pending AND #source = :import AND inviteSentAt < :cutoff',
        ExpressionAttributeNames: { '#status': 'status', '#source': 'source' },
        ExpressionAttributeValues: { ':pending': 'pending', ':import': 'import', ':cutoff': cutoffIso },
      })
    )
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}

export async function claimWelcomeSend(email: string): Promise<boolean> {
  const now = new Date().toISOString()
  const table = subscribersTable()
  if (!table) {
    let claimed = false
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (!item || item.welcomeSentAt) return
      item.welcomeSentAt = now
      claimed = true
    })
    return claimed
  }

  try {
    await db().send(
      new UpdateCommand({
        TableName: table,
        Key: { email },
        UpdateExpression: 'SET welcomeSentAt = :now',
        ConditionExpression: 'attribute_not_exists(welcomeSentAt)',
        ExpressionAttributeValues: { ':now': now },
      })
    )
    return true
  } catch (error) {
    if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false
    throw error
  }
}

export async function releaseWelcomeSend(email: string): Promise<void> {
  const table = subscribersTable()
  if (!table) {
    await withLocal((store) => {
      const item = store.subscribers.find((entry) => entry.email === email)
      if (item) delete item.welcomeSentAt
    })
    return
  }
  await db().send(
    new UpdateCommand({
      TableName: table,
      Key: { email },
      UpdateExpression: 'REMOVE welcomeSentAt',
    })
  )
}
