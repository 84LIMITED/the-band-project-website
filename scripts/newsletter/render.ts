import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'
import { getShowById } from '../../lib/aws'
import { buildLocalGoogleCalendarUrl } from '../../lib/calendar'
import { EMAIL_LOGO_URL, emailHeaderHtml } from '../../lib/email-header'
import { emailDocument } from '../../lib/email-layout'
import { SITE_ORIGIN, SPONSOR } from '../../lib/newsletter-config'
import { calendarBlockHtml, calendarBlockText } from './calendar'

export interface NewsletterShow {
  title: string
  date: string
  time: string
  location: string
  details: string
  showId?: string
  doorsLine?: string
  showTime?: string
}

export interface NewsletterIssue {
  id: string
  subject: string
  preheader: string
  headline: string
  intro: string
  shows: NewsletterShow[]
  buttonText: string
  buttonUrl: string
  closing: string
  sponsor?: boolean
}

const ISSUE_DIR = path.join(process.cwd(), 'newsletters', 'issues')

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function latestIssuePath(): string {
  const files = readdirSync(ISSUE_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.join(ISSUE_DIR, name))
  if (files.length === 0) {
    throw new Error('No issue files in newsletters/issues/')
  }
  files.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  return files[0]
}

export function loadIssue(filePath: string): NewsletterIssue {
  const issue = JSON.parse(readFileSync(filePath, 'utf8')) as NewsletterIssue
  if (!issue.id || !issue.subject || !Array.isArray(issue.shows)) {
    throw new Error(`Issue file is missing id, subject, or shows: ${filePath}`)
  }
  if (issue.buttonUrl && !/^https?:\/\//i.test(issue.buttonUrl)) {
    throw new Error('buttonUrl must start with http:// or https://')
  }
  return issue
}

function showFields(show: NewsletterShow): Record<string, string> {
  const parts = show.time.split(/\s*\|\s*/).map((part) => part.trim()).filter(Boolean)
  const doorsLine = parts.length > 1 ? parts[0] : ''
  const showTime = parts.length > 1 ? parts.slice(1).join(' | ') : show.time
  return {
    title: show.title,
    date: show.date,
    time: show.time,
    location: show.location,
    details: show.details,
    showId: show.showId || '',
    doorsLine,
    showTime,
  }
}

function fillBlock(block: string, values: Record<string, string>, escape: boolean): string {
  const withConditionals = block.replace(/\{\{#(\w+)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_match, key: string, inner: string) => {
    return values[key] ? fillBlock(inner, values, escape) : ''
  })
  return withConditionals.replace(/\{\{(\w+)\}\}/g, (_token, key: string) => {
    const value = values[key] ?? ''
    return escape ? escapeHtml(value) : value
  })
}

function fillShows(template: string, shows: NewsletterShow[], escape: boolean): string {
  return template.replace(/\{\{#shows\}\}([\s\S]*?)\{\{\/shows\}\}/g, (_match, block: string) => {
    return shows.map((show) => fillBlock(block, showFields(show), escape)).join('')
  })
}

function fill(template: string, values: Record<string, string>, escape: boolean): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_token, key: string) => {
    const value = values[key] ?? ''
    return escape ? escapeHtml(value) : value
  })
}

function calendarOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim().replace(/\/$/, '')
  if (configured && /^https:\/\//i.test(configured)) return configured
  return SITE_ORIGIN
}

function sponsorHtml(logoUrl: string): string {
  const safeLogoUrl = escapeHtml(logoUrl)
  const href = escapeHtml(SPONSOR.url)
  const thanks = escapeHtml(SPONSOR.thanks)
  const alt = escapeHtml(SPONSOR.name)
  const width = SPONSOR.logoWidth
  return `<tr>
          <td align="center" bgcolor="#000000" style="border-top:1px solid #E5E7EB;padding:0;background-color:#000000;text-align:center;">
            <p align="center" style="margin:0;padding:28px 0 8px;font-family:Montserrat,Helvetica,Arial,sans-serif;font-size:13px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${thanks}</p>
            <a href="${href}" target="_blank" style="text-decoration:none;">
              <img src="${safeLogoUrl}" width="${width}" alt="${alt}" style="display:block;border:0;width:${width}px;height:auto;margin:0 auto;">
            </a>
            <div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>
          </td>
        </tr>`
}

function sponsorText(): string {
  return `${SPONSOR.thanks} ${SPONSOR.url}\n`
}

async function calendarPieces(issue: NewsletterIssue): Promise<{ html: string; text: string }> {
  const blocks: string[] = []
  const lines: string[] = []
  for (const entry of issue.shows) {
    if (!entry.showId) continue
    const show = await getShowById(entry.showId)
    const googleUrl = show ? buildLocalGoogleCalendarUrl(show) : null
    if (!show || !googleUrl) {
      console.error(`newsletter: no calendar for show ${entry.showId}`)
      continue
    }
    const icsUrl = `${calendarOrigin()}/calendar/${encodeURIComponent(entry.showId)}.ics`
    blocks.push(calendarBlockHtml(escapeHtml(icsUrl), escapeHtml(googleUrl)))
    lines.push(calendarBlockText(icsUrl, googleUrl))
  }
  return { html: blocks.join('\n'), text: lines.join('\n') }
}

export async function renderIssue(
  issue: NewsletterIssue,
  options: { unsubscribeUrl: string; postalAddress: string; subjectPrefix?: string; preview?: boolean }
): Promise<{ subject: string; html: string; text: string }> {
  const htmlTemplate = readFileSync(path.join(process.cwd(), 'emails', 'newsletter.html'), 'utf8')
  const textTemplate = readFileSync(path.join(process.cwd(), 'emails', 'newsletter.txt'), 'utf8')
  const calendar = await calendarPieces(issue)
  const sponsorOn = issue.sponsor === true
  const logoUrl = options.preview
    ? '../public/images/email/the-band-project-logo-email.png'
    : EMAIL_LOGO_URL
  const sponsorLogoUrl = options.preview
    ? `../public${SPONSOR.logoPath}`
    : `${SITE_ORIGIN}${SPONSOR.logoPath}`
  const subject = `${options.subjectPrefix || ''}${issue.subject}`
  const fields = {
    headline: issue.headline,
    intro: issue.intro,
    buttonText: issue.buttonText,
    buttonUrl: issue.buttonUrl,
    closing: issue.closing,
    postalAddress: options.postalAddress,
    unsubscribeUrl: options.unsubscribeUrl,
    detailsButtonMargin: calendar.html ? '28px auto 16px auto' : '28px auto',
  }

  const body = fill(
    fillShows(htmlTemplate, issue.shows, true)
      .replaceAll('{{emailHeader}}', emailHeaderHtml(logoUrl))
      .replaceAll('{{calendarBlock}}', calendar.html)
      .replaceAll('{{sponsorBlock}}', sponsorOn ? sponsorHtml(sponsorLogoUrl) : ''),
    fields,
    true
  )
  const html = emailDocument({ title: subject, preheader: issue.preheader, body })
  const text = fill(
    fillShows(textTemplate, issue.shows, false)
      .replaceAll('{{calendarText}}', calendar.text)
      .replaceAll('{{sponsorText}}', sponsorOn ? sponsorText() : ''),
    fields,
    false
  ).replace(/\n{3,}/g, '\n\n')

  return { subject, html, text }
}
