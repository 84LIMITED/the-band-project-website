import { readFileSync } from 'fs'
import path from 'path'
import { emailButtonRow, emailDocument, emailUrlFallback } from '@/lib/email-layout'
import {
  BAND_SIGN_OFF,
  EMAIL_FREQUENCY_TEXT,
  POSTAL_ADDRESS,
  TAGLINE,
  siteUrl,
} from '@/lib/newsletter-config'
import { formatPsShow } from '@/lib/show-line'
import type { Show } from '@/lib/schema'

export const INVITE_SUBJECT = 'Thanks for supporting The Band Project'

export function invitePreheader(): string {
  return `Confirm to get show updates ${EMAIL_FREQUENCY_TEXT}. If you'd rather skip it, ignore this email.`
}

const FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&display=swap" rel="stylesheet">'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function inviteQueryUrl(pathname: string, email: string, token: string): string {
  return `${siteUrl()}${pathname}?e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}`
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_token, key: string) => values[key] ?? '')
}

function psPieces(show: Show | null): { html: string; text: string } {
  const line = show ? formatPsShow(show) : null
  if (!line) return { html: '', text: '' }
  const showsUrl = `${siteUrl()}/shows`
  const html = `<tr>
          <td align="center" bgcolor="#000000" style="font-family:Montserrat, 'Helvetica Neue', Arial, sans-serif;font-size:16px;line-height:26px;color:#FFFFFF;background-color:#000000;padding:0 0 28px 0;text-align:center;">
            <p align="center" style="margin:0 0 8px 0;font-family:Montserrat, 'Helvetica Neue', Arial, sans-serif;font-size:16px;line-height:26px;color:#FFFFFF;background-color:#000000;text-align:center;">P.S. Hope you'll join us on ${escapeHtml(line)}</p>
            <p align="center" style="margin:0;font-family:Montserrat, 'Helvetica Neue', Arial, sans-serif;font-size:13px;line-height:21px;text-align:center;"><a href="${escapeHtml(showsUrl)}" target="_blank" style="color:#FFFFFF;background-color:#000000;text-decoration:underline;">Show details</a></p>
          </td>
        </tr>`
  return { html, text: `P.S. Hope you'll join us on ${line}\nShow details: ${showsUrl}\n` }
}

export function renderInvite(options: {
  email: string
  confirmToken: string
  unsubscribeToken: string
  show: Show | null
}): { subject: string; html: string; text: string } {
  const confirmUrl = inviteQueryUrl('/newsletter/confirm', options.email, options.confirmToken)
  const unsubscribeUrl = inviteQueryUrl('/unsubscribe', options.email, options.unsubscribeToken)
  const ps = psPieces(options.show)
  const fields = {
    logoUrl: escapeHtml(`${siteUrl()}/images/the-band-project-logo.png`),
    homeUrl: escapeHtml(`${siteUrl()}/`),
    tagline: escapeHtml(TAGLINE),
    frequency: escapeHtml(EMAIL_FREQUENCY_TEXT),
    confirmUrl: escapeHtml(confirmUrl),
    signOff: escapeHtml(BAND_SIGN_OFF),
    postalAddress: escapeHtml(POSTAL_ADDRESS),
    unsubscribeUrl: escapeHtml(unsubscribeUrl),
  }
  const htmlTemplate = readFileSync(path.join(process.cwd(), 'emails', 'invite.html'), 'utf8')
  const textTemplate = readFileSync(path.join(process.cwd(), 'emails', 'invite.txt'), 'utf8')
  const body = fill(htmlTemplate.replaceAll('{{psBlock}}', ps.html), {
    ...fields,
    confirmButton: emailButtonRow(confirmUrl, 'Yes, send me show updates', '28px auto'),
    fallbackLink: emailUrlFallback(confirmUrl),
  })
  const text = fill(textTemplate.replaceAll('{{psText}}', ps.text), {
    ...fields,
    confirmUrl,
    unsubscribeUrl,
    logoUrl: `${siteUrl()}/images/the-band-project-logo.png`,
    homeUrl: `${siteUrl()}/`,
    tagline: TAGLINE,
    frequency: EMAIL_FREQUENCY_TEXT,
    signOff: BAND_SIGN_OFF,
    postalAddress: POSTAL_ADDRESS,
  }).replace(/\n{3,}/g, '\n\n')
  return {
    subject: INVITE_SUBJECT,
    html: emailDocument({
      title: INVITE_SUBJECT,
      preheader: invitePreheader(),
      body,
      extraHead: FONT_LINK,
    }),
    text,
  }
}
