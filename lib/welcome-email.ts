import { readFileSync } from 'fs'
import path from 'path'
import { getNextShow } from '@/lib/aws'
import { buildLocalGoogleCalendarUrl } from '@/lib/calendar'
import { calendarBlockHtml, calendarBlockText, showBlockHtml, sponsorBlockHtml, sponsorBlockText } from '@/lib/email-blocks'
import { emailHeaderHtml } from '@/lib/email-header'
import { sendEmail, unsubscribeApiUrl, unsubscribePageUrl } from '@/lib/email'
import { emailDocument, emailRow } from '@/lib/email-layout'
import {
  BAND_SIGN_OFF,
  EMAIL_FREQUENCY_TEXT,
  POSTAL_ADDRESS,
  SITE_ORIGIN,
  SPONSOR,
  TAGLINE,
  fromEmailAddress,
  siteBaseUrl,
} from '@/lib/newsletter-config'
import { formatShowDate } from '@/lib/show-line'
import type { Show } from '@/lib/schema'
import { claimWelcomeSend, releaseWelcomeSend, subscribersTable } from '@/lib/subscribers'

export const WELCOME_SUBJECT = "You're in! Welcome to The Band Project show alerts"
export const WELCOME_PREHEADER = "Thanks for joining. Here's what's next."
const NO_SHOW = "We'll email you as soon as the next show is announced."
const FONT = 'Montserrat,Helvetica,Arial,sans-serif'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_token, key: string) => values[key] ?? '')
}

function buttonRow(href: string, label: string, margin: string): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0;background-color:#000000;color:#FFFFFF;text-align:center;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:${margin};">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border:2px solid #FFFFFF;border-radius:4px;text-align:center;">
                  <a href="${href}" target="_blank" class="btn" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;text-decoration:none;">
                    <span style="color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;">${label}</span>
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
}

function nextPieces(show: Show | null): { html: string; text: string } {
  if (!show) {
    return {
      html: emailRow(
        `<p align="center" style="margin:0;color:#BDBDBD;background-color:#000000;text-align:center;">${NO_SHOW}</p>`,
        `font-family:${FONT};font-size:16px;line-height:1.6;color:#BDBDBD;background-color:#000000;padding:20px 0 28px 0`
      ),
      text: `${NO_SHOW}\n`,
    }
  }

  const doorsLine = show.doors ? `Doors open ${show.doors}` : ''
  const showTime = show.time ? `Show ${show.time}` : ''
  const details = show.address || [show.city, show.state].filter(Boolean).join(', ')
  const showsUrl = `${siteBaseUrl()}/shows`
  const icsUrl = `${siteBaseUrl()}/calendar/${encodeURIComponent(show.id)}.ics`
  const googleUrl = buildLocalGoogleCalendarUrl(show)
  const rows = [
    emailRow(
      'Next up',
      `font-family:${FONT};font-size:14px;line-height:1.4;font-weight:700;color:#BDBDBD;background-color:#000000;padding:20px 0 0 0`
    ),
    showBlockHtml({
      date: escapeHtml(formatShowDate(show.date)),
      title: escapeHtml(show.venue),
      details: escapeHtml(details),
      doorsLine: doorsLine ? escapeHtml(doorsLine) : '',
      showTime: escapeHtml(showTime),
    }),
    buttonRow(escapeHtml(showsUrl), 'Show details', googleUrl ? '28px auto 16px auto' : '28px auto'),
  ]
  if (googleUrl) rows.push(calendarBlockHtml(escapeHtml(icsUrl), escapeHtml(googleUrl)))
  else rows.push(buttonRow(escapeHtml(icsUrl), 'Add to calendar', '0 auto 16px auto'))

  const text = [
    'Next up',
    formatShowDate(show.date),
    show.venue,
    details,
    doorsLine,
    showTime,
    `Show details: ${showsUrl}`,
    `Add to calendar: ${icsUrl}`,
    googleUrl || '',
    '',
  ]
    .filter((line) => line !== '')
    .join('\n')

  return { html: rows.join('\n'), text: `${text}\n` }
}

export async function renderWelcome(options: {
  email: string
  unsubscribeToken: string
  show: Show | null
}): Promise<{ subject: string; html: string; text: string }> {
  const unsubscribeUrl = unsubscribePageUrl(options.email, options.unsubscribeToken)
  const next = nextPieces(options.show)
  const logoUrl = `${SITE_ORIGIN}${SPONSOR.logoPath}`
  const fields = {
    frequency: escapeHtml(EMAIL_FREQUENCY_TEXT),
    signOff: escapeHtml(BAND_SIGN_OFF),
    tagline: escapeHtml(TAGLINE),
    postalAddress: escapeHtml(POSTAL_ADDRESS),
    unsubscribeUrl: escapeHtml(unsubscribeUrl),
  }
  const htmlTemplate = readFileSync(path.join(process.cwd(), 'emails', 'welcome.html'), 'utf8')
  const textTemplate = readFileSync(path.join(process.cwd(), 'emails', 'welcome.txt'), 'utf8')
  const body = fill(
    htmlTemplate
      .replaceAll('{{emailHeader}}', emailHeaderHtml())
      .replaceAll('{{nextBlock}}', next.html)
      .replaceAll('{{sponsorBlock}}', sponsorBlockHtml(logoUrl)),
    fields
  )
  const text = fill(
    textTemplate.replaceAll('{{nextText}}', next.text).replaceAll('{{sponsorText}}', sponsorBlockText()),
    {
      frequency: EMAIL_FREQUENCY_TEXT,
      signOff: BAND_SIGN_OFF,
      tagline: TAGLINE,
      postalAddress: POSTAL_ADDRESS,
      unsubscribeUrl,
    }
  ).replace(/\n{3,}/g, '\n\n')
  return {
    subject: WELCOME_SUBJECT,
    html: emailDocument({ title: WELCOME_SUBJECT, preheader: WELCOME_PREHEADER, body }),
    text,
  }
}

export async function sendWelcomeEmail(email: string, unsubscribeToken: string): Promise<void> {
  const claimed = await claimWelcomeSend(email)
  if (!claimed) return
  try {
    const show = await getNextShow()
    const rendered = await renderWelcome({ email, unsubscribeToken, show })
    if (!subscribersTable() || !fromEmailAddress()) {
      console.info(`[newsletter] Welcome email for ${email}:\n${rendered.text}`)
      return
    }
    await sendEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      unsubscribeUrl: unsubscribePageUrl(email, unsubscribeToken),
      unsubscribeApiUrl: unsubscribeApiUrl(email, unsubscribeToken),
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error'
    const message = (error instanceof Error ? error.message : String(error)).replace(
      /[^\s@<>]+@[^\s@<>]+/g,
      '[redacted]'
    )
    console.error(`welcome: ses error ${name}: ${message}`)
    await releaseWelcomeSend(email)
  }
}
