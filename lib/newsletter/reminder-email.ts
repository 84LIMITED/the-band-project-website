import { buildLocalGoogleCalendarUrl } from '@/lib/calendar'
import { calendarBlockHtml, calendarBlockText, showBlockHtml, sponsorBlockHtml, sponsorBlockText } from '@/lib/email-blocks'
import { emailHeaderHtml } from '@/lib/email-header'
import { EMAIL_FONT, emailButtonRow, emailDocument, emailRow, emailUrlFallback } from '@/lib/email-layout'
import { POSTAL_ADDRESS, SPONSOR, siteUrl } from '@/lib/newsletter-config'
import type { Show } from '@/lib/schema'
import { calendarDateParts, formatShowDate } from '@/lib/show-line'
import { REMINDER_CLOSING, REMINDER_COPY, doorsLine, type ReminderStage } from '@/newsletters/reminder-copy'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function reminderIssueId(showId: string, stage: ReminderStage): string {
  return `reminder-${showId}-${stage}`
}

export function fillReminderText(template: string, show: Show): string {
  const parts = calendarDateParts(show.date)
  const filled = template
    .replaceAll('{venue}', show.venue)
    .replaceAll('{weekday}', parts?.weekday ?? '')
    .replaceAll('{month}', parts?.month ?? '')
    .replaceAll('{day}', parts ? String(parts.day) : '')
    .replaceAll('{doorsLine}', doorsLine(show.doors))
  return filled.replace(/[ \t]{2,}/g, ' ').replace(/\s+\./g, '.').trim()
}

function footerHtml(unsubscribeUrl: string): string {
  const safeUnsubscribe = escapeHtml(unsubscribeUrl)
  const safePostal = escapeHtml(POSTAL_ADDRESS)
  return `<tr>
          <td align="center" bgcolor="#000000" style="font-family:${EMAIL_FONT};font-size:12px;line-height:20px;color:#BDBDBD;background-color:#000000;border-top:1px solid #E5E7EB;padding:20px 0 0 0;text-align:center;">
            <p align="center" style="margin:0 0 8px 0;font-family:${EMAIL_FONT};font-size:12px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">You're getting this because you signed up for show reminders at thebandproject.live.</p>
            <p align="center" style="margin:0 0 8px 0;font-family:${EMAIL_FONT};font-size:12px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${safePostal}</p>
            <p align="center" style="margin:0;font-family:${EMAIL_FONT};font-size:12px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;"><a href="${safeUnsubscribe}" style="word-break:break-all;overflow-wrap:anywhere;font-family:${EMAIL_FONT};color:#FFFFFF;background-color:#000000;text-decoration:underline;">Unsubscribe</a></p>
          </td>
        </tr>`
}

export function renderReminder(options: {
  show: Show
  stage: ReminderStage
  unsubscribeUrl: string
}): { subject: string; html: string; text: string } {
  const copy = REMINDER_COPY[options.stage]
  const subject = fillReminderText(copy.subject, options.show)
  const headline = fillReminderText(copy.headline, options.show)
  const intro = fillReminderText(copy.intro, options.show)
  const preheader = fillReminderText(copy.preheader, options.show)
  const showsUrl = `${siteUrl()}/shows`
  const icsUrl = `${siteUrl()}/calendar/${encodeURIComponent(options.show.id)}.ics`
  const googleUrl = buildLocalGoogleCalendarUrl(options.show)
  const doors = options.show.doors?.trim() ? `Doors open ${options.show.doors.trim()}` : ''
  const showTime = options.show.time?.trim() ? `Show ${options.show.time.trim()}` : ''
  const details = options.show.address || [options.show.city, options.show.state].filter(Boolean).join(', ')
  const rows = [
    emailHeaderHtml(),
    emailRow(
      escapeHtml(headline),
      `font-family:${EMAIL_FONT};font-size:32px;line-height:40px;font-weight:700;color:#FFFFFF;background-color:#000000;padding:0 0 16px 0`
    ),
    emailRow(
      escapeHtml(intro),
      `font-family:${EMAIL_FONT};font-size:16px;line-height:26px;color:#BDBDBD;background-color:#000000;padding:0 0 8px 0`
    ),
    showBlockHtml({
      date: escapeHtml(formatShowDate(options.show.date)),
      title: escapeHtml(options.show.venue),
      details: escapeHtml(details),
      doorsLine: doors ? escapeHtml(doors) : '',
      showTime: escapeHtml(showTime),
    }),
    emailButtonRow(showsUrl, 'Show details', googleUrl ? '28px auto 16px auto' : '28px auto'),
  ]
  if (googleUrl) rows.push(calendarBlockHtml(icsUrl, googleUrl))
  else rows.push(emailButtonRow(icsUrl, 'Add to calendar', '0 auto 16px auto'))
  rows.push(
    emailUrlFallback(showsUrl),
    emailRow(
      escapeHtml(REMINDER_CLOSING),
      `font-family:${EMAIL_FONT};font-size:16px;line-height:24px;font-weight:700;color:#FFFFFF;background-color:#000000;padding:0 0 28px 0`
    ),
    sponsorBlockHtml(`${siteUrl()}${SPONSOR.logoPath}`),
    footerHtml(options.unsubscribeUrl)
  )

  const textLines = [headline, '', intro, '', formatShowDate(options.show.date), options.show.venue, details]
  if (doors) textLines.push(doors)
  if (showTime) textLines.push(showTime)
  textLines.push(
    '',
    `Show details: ${showsUrl}`,
    calendarBlockText(icsUrl, googleUrl || '').trimEnd(),
    '',
    REMINDER_CLOSING,
    '',
    sponsorBlockText().trim(),
    '---',
    "You're getting this because you signed up for show reminders at thebandproject.live.",
    POSTAL_ADDRESS,
    `Unsubscribe: ${options.unsubscribeUrl}`,
    ''
  )
  const text = textLines.join('\n').replace(/\n{3,}/g, '\n\n')

  return {
    subject,
    html: emailDocument({ title: subject, preheader, body: rows.join('\n') }),
    text,
  }
}
