import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { showStartHasPassed } from '../calendar'
import { renderReminder } from './reminder-email'
import {
  calendarLines,
  daysUntilShow,
  dueReminders,
  formatLongDate,
  parseReminderShow,
  stageBlockReason,
  stageIsDue,
  windowOpenDate,
  type ReminderShow,
} from './reminders'
import { alreadyReceived } from '../subscribers'

const NOW = new Date('2026-12-14T17:00:00.000Z')

function show(overrides: Partial<ReminderShow> = {}): ReminderShow {
  return {
    id: 'show-3',
    date: '2027-01-09',
    venue: 'Shortways Barn',
    city: 'Hawthorne',
    state: 'NJ',
    address: '991 Goffle Rd, Hawthorne, NJ 07506',
    time: '9:00 PM – 12:00 AM',
    doors: '8:00 PM',
    isUpcoming: true,
    remindersEnabled: true,
    skipStages: [],
    reminderSent: {},
    ...overrides,
  }
}

describe('reminder windows', () => {
  it('counts whole New York calendar days without shifting the date', () => {
    assert.equal(daysUntilShow(show(), NOW), 26)
    assert.equal(daysUntilShow(show({ date: '2027-05-22' }), NOW), 159)
    assert.equal(windowOpenDate('2027-01-09', 'd30'), '2026-12-10')
    assert.equal(windowOpenDate('2027-01-09', 'd7'), '2027-01-02')
    assert.equal(windowOpenDate('2027-01-09', 'd0'), '2027-01-09')
    assert.equal(windowOpenDate('2027-05-22', 'd30'), '2027-04-22')
    assert.equal(windowOpenDate('2027-05-22', 'd7'), '2027-05-15')
    assert.equal(formatLongDate('2026-12-10'), 'Thursday, December 10, 2026')
    assert.equal(formatLongDate('2027-01-02'), 'Saturday, January 2, 2027')
    assert.equal(formatLongDate('2027-01-09'), 'Saturday, January 9, 2027')
    assert.equal(formatLongDate('2027-04-22'), 'Thursday, April 22, 2027')
    assert.equal(formatLongDate('2027-05-15'), 'Saturday, May 15, 2027')
    assert.equal(formatLongDate('2027-05-22'), 'Saturday, May 22, 2027')
  })

  it('treats d30 as due from 30 days out through 21, then never again', () => {
    assert.equal(stageIsDue(show(), 'd30', new Date('2026-12-10T17:00:00.000Z')), true)
    assert.equal(stageIsDue(show(), 'd30', NOW), true)
    assert.equal(stageIsDue(show(), 'd30', new Date('2026-12-19T17:00:00.000Z')), true)
    assert.equal(stageIsDue(show(), 'd30', new Date('2026-12-20T17:00:00.000Z')), false)
    assert.equal(stageBlockReason(show(), 'd30', new Date('2026-12-20T17:00:00.000Z')), 'window has closed')
    assert.equal(stageBlockReason(show(), 'd30', new Date('2026-12-09T17:00:00.000Z')), 'window has not opened')
  })

  it('treats d7 as due from 7 days out through 4', () => {
    assert.equal(stageIsDue(show(), 'd7', new Date('2027-01-02T17:00:00.000Z')), true)
    assert.equal(stageIsDue(show(), 'd7', new Date('2027-01-05T17:00:00.000Z')), true)
    assert.equal(stageIsDue(show(), 'd7', new Date('2027-01-06T17:00:00.000Z')), false)
    assert.equal(stageBlockReason(show(), 'd7', NOW), 'window has not opened')
  })

  it('sends d0 only on the show date before the start time', () => {
    const showDayNoon = new Date('2027-01-09T17:00:00.000Z')
    const showDayAfterStart = new Date('2027-01-10T03:00:00.000Z')
    assert.equal(showStartHasPassed(show(), showDayNoon), false)
    assert.equal(showStartHasPassed(show(), showDayAfterStart), true)
    assert.equal(stageIsDue(show(), 'd0', showDayNoon), true)
    assert.equal(stageIsDue(show(), 'd0', showDayAfterStart), false)
    assert.equal(stageBlockReason(show(), 'd0', showDayAfterStart), 'start time has passed')
    assert.equal(showStartHasPassed(show({ time: undefined }), showDayNoon), false)
    assert.equal(showStartHasPassed(show({ time: undefined }), new Date('2027-01-10T05:00:00.000Z')), true)
  })

  it('never sends a past show, a show with no date, a disabled show, a skip, or a finished stage', () => {
    const past = show({ id: 'show-1', date: '2026-01-10' })
    const mason = show({
      id: 'show-6',
      date: '2027-05-22',
      venue: 'The Mason Jar',
      doors: undefined,
      time: '8:00 PM – 11:00 PM',
    })
    const skipped = show({ skipStages: ['d30'] })
    const sent = show({ reminderSent: { d30: '2026-12-14T12:00:00.000Z' } })
    const off = show({ remindersEnabled: false })
    assert.equal(stageIsDue(past, 'd30', NOW), false)
    assert.equal(stageBlockReason(past, 'd30', NOW), 'show is in the past')
    assert.equal(stageIsDue(show({ date: 'not-a-date' }), 'd30', NOW), false)
    assert.equal(stageIsDue(off, 'd30', NOW), false)
    assert.equal(stageIsDue(skipped, 'd30', NOW), false)
    assert.equal(stageIsDue(sent, 'd30', NOW), false)
    assert.equal(stageBlockReason(sent, 'd30', NOW), 'already sent')
    assert.deepEqual(dueReminders([past, skipped, mason], NOW), [])
    assert.equal(dueReminders([show()], NOW).map((item) => item.stage).join(','), 'd30')
  })

  it('reads missing reminder fields as on, and accepts a set or a list of skips', () => {
    const bare = parseReminderShow({
      id: 'show-6',
      date: '2027-05-22',
      venue: 'The Mason Jar',
      city: 'Mahwah',
      state: 'NJ',
    })
    assert.equal(bare?.remindersEnabled, true)
    assert.deepEqual(bare?.skipStages, [])
    assert.deepEqual(bare?.reminderSent, {})
    const flagged = parseReminderShow({
      id: 'show-3',
      date: '2027-01-09',
      venue: 'Shortways Barn',
      city: 'Hawthorne',
      state: 'NJ',
      remindersEnabled: false,
      skipStages: new Set(['d30', 'nope']),
      reminderSent: { d7: '2027-01-02T15:00:00.000Z' },
    })
    assert.equal(flagged?.remindersEnabled, false)
    assert.deepEqual(flagged?.skipStages, ['d30'])
    assert.equal(flagged?.reminderSent.d7, '2027-01-02T15:00:00.000Z')
  })

  it('prints the dates each window opens', () => {
    const lines = calendarLines(
      [
        show({ skipStages: ['d30'] }),
        show({
          id: 'show-6',
          date: '2027-05-22',
          venue: 'The Mason Jar',
          city: 'Mahwah',
          doors: undefined,
        }),
      ],
      NOW
    )
    assert.ok(lines.some((line) => line.includes('d30') && line.includes('2026-12-10') && line.includes('skipped')))
    assert.ok(lines.some((line) => line.includes('d7') && line.includes('2027-01-02')))
    assert.ok(lines.some((line) => line.includes('d30') && line.includes('2027-04-22') && !line.includes('skipped')))
  })
})

describe('reminder email', () => {
  it('fills each stage from the show and keeps a plain-text version', () => {
    const shortways = show()
    const mason = show({
      id: 'show-6',
      date: '2027-05-22',
      venue: 'The Mason Jar',
      city: 'Mahwah',
      address: '219 Ramapo Valley Rd, Mahwah, NJ 07430',
      doors: undefined,
      time: '8:00 PM – 11:00 PM',
    })
    const d30 = renderReminder({ show: shortways, stage: 'd30', unsubscribeUrl: 'https://thebandproject.live/unsubscribe?e=a&t=b' })
    const d7 = renderReminder({ show: shortways, stage: 'd7', unsubscribeUrl: 'https://thebandproject.live/unsubscribe?e=a&t=b' })
    const tonight = renderReminder({ show: mason, stage: 'd0', unsubscribeUrl: 'https://thebandproject.live/unsubscribe?e=a&t=b' })
    assert.equal(d30.subject, 'Save the date: The Band Project at Shortways Barn, Saturday January 9')
    assert.match(d30.html, /Save the date!/)
    assert.match(d30.html, /Mark your calendar and bring your friends/)
    assert.match(d30.html, /Show details/)
    assert.match(d30.html, /Add to calendar/)
    assert.match(d30.html, /Add it here/)
    assert.match(d30.html, /ImageTEK/)
    assert.match(d30.html, /Timeless Covers\. Original Music\. Always a Party\./)
    assert.match(d30.html, /Unsubscribe/)
    assert.match(d30.text, /Shortways Barn/)
    assert.match(d30.text, /991 Goffle Rd/)
    assert.match(d7.html, /Doors open 8:00 PM/)
    assert.match(d7.text, /Doors open 8:00 PM\./)
    assert.equal(tonight.subject, 'Tonight! The Band Project at The Mason Jar')
    assert.match(tonight.html, /We're at The Mason Jar tonight\./)
    assert.doesNotMatch(tonight.text, /Doors open 8:00 PM/)
    assert.match(tonight.text, /The Mason Jar/)
    assert.match(tonight.html, /text-align:center/)
  })
})

describe('reminder dedupe', () => {
  it('remembers a reminder without forgetting the last newsletter', () => {
    assert.equal(alreadyReceived({ lastIssueSent: '2026-12-shows' }, 'reminder-show-3-d7'), false)
    assert.equal(
      alreadyReceived({ lastIssueSent: 'reminder-show-3-d7', issuesSent: ['2026-12-shows', 'reminder-show-3-d7'] }, '2026-12-shows'),
      true
    )
    assert.equal(
      alreadyReceived(
        { lastIssueSent: '2026-12-shows', issuesSent: new Set(['reminder-show-3-d30']) as unknown as string[] },
        'reminder-show-3-d30'
      ),
      true
    )
  })
})
