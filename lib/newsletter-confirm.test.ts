import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatPsShow, ordinal, shortDoors } from './show-line'
import {
  CONFIRM_TTL_MS,
  classifyConfirm,
  confirmTokenFresh,
  isInviteCandidate,
  isInviteStopError,
  isPruneCandidate,
  nextPendingSubscriber,
  type Subscriber,
} from './subscribers'

const NOW = Date.parse('2026-12-13T16:00:00.000Z')

function subscriber(overrides: Partial<Subscriber> = {}): Subscriber {
  return {
    email: 'fan@example.com',
    status: 'pending',
    confirmToken: 'abc',
    unsubscribeToken: 'unsub',
    createdAt: '2026-01-01T00:00:00.000Z',
    lastConfirmSentAt: new Date(NOW - 60 * 60 * 1000).toISOString(),
    source: 'page',
    ...overrides,
  }
}

describe('confirm window', () => {
  it('keeps an invitation token valid until confirmExpiresAt', () => {
    const fresh = subscriber({
      source: 'import',
      confirmExpiresAt: new Date(NOW + 60_000).toISOString(),
      lastConfirmSentAt: new Date(NOW - 20 * 24 * 60 * 60 * 1000).toISOString(),
    })
    const expired = subscriber({
      source: 'import',
      confirmExpiresAt: new Date(NOW - 1000).toISOString(),
    })
    assert.equal(confirmTokenFresh(fresh, NOW), true)
    assert.equal(confirmTokenFresh(expired, NOW), false)
    assert.deepEqual(classifyConfirm(expired, 'abc', NOW), { action: 'reject', reason: 'expired' })
  })

  it('keeps a website signup on the 7-day window', () => {
    const fresh = subscriber({ lastConfirmSentAt: new Date(NOW - CONFIRM_TTL_MS).toISOString() })
    const stale = subscriber({ lastConfirmSentAt: new Date(NOW - CONFIRM_TTL_MS - 1).toISOString() })
    assert.equal(confirmTokenFresh(fresh, NOW), true)
    assert.equal(confirmTokenFresh(stale, NOW), false)
    assert.deepEqual(classifyConfirm(stale, 'abc', NOW), { action: 'reject', reason: 'expired' })
    assert.deepEqual(classifyConfirm(fresh, 'nope', NOW), { action: 'reject', reason: 'invalid' })
  })

  it('drops confirmExpiresAt when a pending signup is resent', () => {
    const next = nextPendingSubscriber(
      subscriber({
        source: 'import',
        importGroup: 'guests',
        confirmExpiresAt: new Date(NOW + 1000).toISOString(),
        inviteSentAt: '2026-12-01T00:00:00.000Z',
        inviteWave: '20261201-0900',
      }),
      'page'
    )
    assert.equal(next.confirmExpiresAt, undefined)
    assert.equal(next.lastConfirmSentAt, undefined)
    assert.notEqual(next.confirmToken, 'abc')
    assert.equal(next.inviteSentAt, '2026-12-01T00:00:00.000Z')
    assert.equal(next.inviteWave, '20261201-0900')
    assert.equal(next.source, 'page')
  })

  it('treats a matching used token as already confirmed and any other token as invalid', () => {
    const active = subscriber({ status: 'active', confirmToken: undefined, usedConfirmToken: 'abc' })
    assert.deepEqual(classifyConfirm(active, 'abc', NOW), { action: 'already' })
    assert.deepEqual(classifyConfirm(active, 'other', NOW), { action: 'reject', reason: 'invalid' })
  })
})

describe('invitation selection', () => {
  it('selects only pending imported contacts who have not been invited', () => {
    const guest = subscriber({
      status: 'pending',
      source: 'import',
      importGroup: 'guests',
      inviteSentAt: undefined,
    })
    assert.equal(isInviteCandidate(guest, 'guests'), true)
    assert.equal(isInviteCandidate(guest, 'wix'), false)
    assert.equal(isInviteCandidate({ ...guest, source: 'page' }, 'guests'), false)
    assert.equal(isInviteCandidate({ ...guest, inviteSentAt: '2026-12-01T00:00:00.000Z' }, 'guests'), false)
    assert.equal(isInviteCandidate({ ...guest, status: 'active' }, 'guests'), false)
  })

  it('prunes only old pending imports', () => {
    const old = subscriber({
      status: 'pending',
      source: 'import',
      importGroup: 'wix',
      inviteSentAt: '2026-10-01T00:00:00.000Z',
    })
    assert.equal(isPruneCandidate(old, '2026-11-13T00:00:00.000Z'), true)
    assert.equal(isPruneCandidate({ ...old, source: 'footer' }, '2026-11-13T00:00:00.000Z'), false)
    assert.equal(isPruneCandidate({ ...old, status: 'bounced' }, '2026-11-13T00:00:00.000Z'), false)
    assert.equal(isPruneCandidate({ ...old, status: 'complained' }, '2026-11-13T00:00:00.000Z'), false)
    assert.equal(isPruneCandidate({ ...old, status: 'unsubscribed' }, '2026-11-13T00:00:00.000Z'), false)
    assert.equal(isInviteStopError('MessageRejected'), true)
    assert.equal(isInviteStopError('ThrottlingException'), false)
  })
})

describe('P.S. show line', () => {
  it('formats the January 9 show with doors, and omits parentheses when there are none', () => {
    assert.equal(ordinal(1), '1st')
    assert.equal(ordinal(2), '2nd')
    assert.equal(ordinal(3), '3rd')
    assert.equal(ordinal(4), '4th')
    assert.equal(ordinal(9), '9th')
    assert.equal(ordinal(11), '11th')
    assert.equal(ordinal(22), '22nd')
    assert.equal(shortDoors('8:00 PM'), '8pm')
    assert.equal(shortDoors('8:30 PM'), '8:30pm')
    assert.equal(
      formatPsShow({ date: '2027-01-09', venue: 'Shortways Barn', doors: '8:00 PM' }),
      'Saturday, January 9th at Shortways Barn (doors open at 8pm).'
    )
    assert.equal(
      formatPsShow({ date: '2027-05-22', venue: 'The Mason Jar' }),
      'Saturday, May 22nd at The Mason Jar.'
    )
  })
})
