import { EMAIL_FONT, emailButtonRow } from '@/lib/email-layout'
import { SPONSOR } from '@/lib/newsletter-config'

const FONT = EMAIL_FONT

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface ShowBlockFields {
  date: string
  title: string
  details: string
  doorsLine?: string
  showTime: string
}

/** Centered show card shared by the newsletter and the welcome email. Values must already be escaped. */
export function showBlockHtml(show: ShowBlockFields): string {
  const doors = show.doorsLine
    ? `<p align="center" style="margin:0 0 4px 0;font-family:${FONT};font-size:14px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${show.doorsLine}</p>\n                  `
    : ''
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:20px 0 0 0;background-color:#000000;color:#FFFFFF;text-align:center;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="width:100%;background-color:#000000;">
              <tr>
                <td align="center" bgcolor="#000000" style="border:1px solid #E5E7EB;padding:20px 16px;background-color:#000000;color:#FFFFFF;line-height:26px;text-align:center;">
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${show.date}</p>
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:20px;line-height:26px;font-weight:700;color:#FFFFFF;background-color:#000000;text-align:center;">${show.title}</p>
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:20px;color:#FFFFFF;background-color:#000000;text-align:center;">${show.details}</p>
                  ${doors}<p align="center" style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${show.showTime}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
}

export function calendarBlockHtml(icsUrl: string, googleUrl: string): string {
  const safeGoogle = escapeHtml(googleUrl)
  return `${emailButtonRow(icsUrl, 'Add to calendar', '0 auto 12px auto')}
        <tr>
          <td align="center" bgcolor="#000000" style="padding:0 0 16px 0;background-color:#000000;font-family:${FONT};font-size:12px;line-height:20px;color:#BDBDBD;text-align:center;">
            <p align="center" style="margin:0;font-family:${FONT};font-size:12px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">Use Google Calendar? <a href="${safeGoogle}" target="_blank" style="font-family:${FONT};color:#FFFFFF;background-color:#000000;text-decoration:underline;">Add it here</a></p>
          </td>
        </tr>`
}

export function calendarBlockText(icsUrl: string, googleUrl: string): string {
  return `Add to calendar: ${icsUrl}
${googleUrl}
`
}

export function sponsorBlockHtml(logoUrl: string): string {
  const safeLogoUrl = escapeHtml(logoUrl)
  const href = escapeHtml(SPONSOR.url)
  const thanks = escapeHtml(SPONSOR.thanks)
  const alt = escapeHtml(SPONSOR.name)
  const width = SPONSOR.logoWidth
  return `<tr>
          <td align="center" bgcolor="#000000" style="border-top:1px solid #E5E7EB;padding:0;background-color:#000000;font-size:13px;line-height:20px;text-align:center;">
            <p align="center" style="margin:0;padding:28px 0 8px;font-family:${FONT};font-size:13px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${thanks}</p>
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center">
              <tr>
                <td align="center" bgcolor="#000000" style="background:#000000;background-color:#000000;font-size:0;line-height:0;">
                  <a href="${href}" target="_blank" style="text-decoration:none;">
                    <img src="${safeLogoUrl}" width="${width}" alt="${alt}" style="display:block;border:0;width:100%;max-width:${width}px;height:auto;margin:0 auto;">
                  </a>
                </td>
              </tr>
            </table>
            <div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>
          </td>
        </tr>`
}

export function sponsorBlockText(): string {
  return `${SPONSOR.thanks} ${SPONSOR.url}\n`
}
