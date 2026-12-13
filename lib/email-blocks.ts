import { SPONSOR } from '@/lib/newsletter-config'

const FONT = 'Montserrat,Helvetica,Arial,sans-serif'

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
                <td align="center" bgcolor="#000000" style="border:1px solid #E5E7EB;padding:20px 16px;background-color:#000000;color:#FFFFFF;text-align:center;">
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${show.date}</p>
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:20px;line-height:1.3;font-weight:700;color:#FFFFFF;background-color:#000000;text-align:center;">${show.title}</p>
                  <p align="center" style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:20px;color:#FFFFFF;background-color:#000000;text-align:center;">${show.details}</p>
                  ${doors}<p align="center" style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${show.showTime}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
}

export function calendarBlockHtml(icsUrl: string, googleUrl: string): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0;background-color:#000000;color:#FFFFFF;text-align:center;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border:2px solid #FFFFFF;border-radius:4px;text-align:center;">
                  <a href="${icsUrl}" target="_blank" class="btn" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;text-decoration:none;">
                    <span style="color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;">Add to calendar</span>
                  </a>
                </td>
              </tr>
            </table>
            <p align="center" style="margin:0 0 16px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#BDBDBD;background-color:#000000;text-align:center;">Use Google Calendar? <a href="${googleUrl}" target="_blank" style="color:#FFFFFF;background-color:#000000;text-decoration:underline;">Add it here</a></p>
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
          <td align="center" bgcolor="#000000" style="border-top:1px solid #E5E7EB;padding:0;background-color:#000000;text-align:center;">
            <p align="center" style="margin:0;padding:28px 0 8px;font-family:${FONT};font-size:13px;line-height:20px;color:#BDBDBD;background-color:#000000;text-align:center;">${thanks}</p>
            <a href="${href}" target="_blank" style="text-decoration:none;">
              <img src="${safeLogoUrl}" width="${width}" alt="${alt}" style="display:block;border:0;width:${width}px;height:auto;margin:0 auto;">
            </a>
            <div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>
          </td>
        </tr>`
}

export function sponsorBlockText(): string {
  return `${SPONSOR.thanks} ${SPONSOR.url}\n`
}
