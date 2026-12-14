function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export const EMAIL_FONT = "Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif"

const FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700&display=swap" rel="stylesheet">'

/**
 * One centered column shared by the confirmation, invitation, welcome, and newsletter emails.
 * The outer table is fluid. The inner table stays 600px wide for Outlook and shrinks on a phone.
 */
export function emailDocument(options: {
  title: string
  preheader?: string
  body: string
  extraHead?: string
}): string {
  const title = escapeHtml(options.title)
  const preheader = options.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;color:#FFFFFF;background-color:#000000;">${escapeHtml(options.preheader)}</div>`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<meta name="supported-color-schemes" content="dark light">
${FONT_LINK}
${options.extraHead || ''}
<style>
  :root { color-scheme: dark light; }
  @media (prefers-color-scheme: dark) {
    .btn, .btn span { color:#FFFFFF !important; -webkit-text-fill-color:#FFFFFF !important; }
  }
</style>
<title>${title}</title>
</head>
<body bgcolor="#000000" style="margin:0;padding:0;background-color:#000000;color:#FFFFFF;">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="width:100%;background-color:#000000;color:#FFFFFF;">
  <tr>
    <td align="center" bgcolor="#000000" style="padding:32px 16px;background-color:#000000;color:#FFFFFF;text-align:center;">
      <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="width:100%;max-width:600px;margin:0 auto;background-color:#000000;color:#FFFFFF;text-align:center;">
        ${options.body}
      </table>
    </td>
  </tr>
</table>
</body>
</html>`
}

/** A text cell in the 600px column. align and text-align are always center. The style must include a px line-height. */
export function emailRow(content: string, style: string): string {
  const extra = style ? `${style.replace(/;?\s*$/, '')};` : ''
  return `<tr>
          <td align="center" bgcolor="#000000" style="${extra}text-align:center;">${content}</td>
        </tr>`
}

/** Button sized to its label. A white cell around a black cell draws the outline, and the only padding is on the link. */
export function emailButtonRow(href: string, label: string, margin = '0 auto'): string {
  const safeHref = escapeHtml(href)
  const safeLabel = escapeHtml(label)
  const safeMargin = escapeHtml(margin)
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0;background-color:#000000;text-align:center;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:${safeMargin};">
              <tr>
                <td align="center" bgcolor="#FFFFFF" style="padding:2px;background-color:#FFFFFF;">
                  <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center">
                    <tr>
                      <td align="center" bgcolor="#000000" style="background-color:#000000;font-family:${EMAIL_FONT};font-size:13px;line-height:18px;">
                        <a href="${safeHref}" target="_blank" class="btn" style="display:inline-block;padding:16px 24px;color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;font-family:${EMAIL_FONT};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;text-decoration:none;white-space:nowrap;background:#000000;">${safeLabel}</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
}

/** Plain-text URL under a button. The address wraps, and the cell is 13px. */
export function emailUrlFallback(url: string): string {
  const safe = escapeHtml(url)
  return `<tr>
          <td align="center" bgcolor="#000000" style="font-family:${EMAIL_FONT};font-size:14px;line-height:22px;color:#BDBDBD;background-color:#000000;padding:0 0 8px 0;text-align:center;">
            <p align="center" style="margin:0;font-family:${EMAIL_FONT};font-size:14px;line-height:22px;color:#BDBDBD;background-color:#000000;text-align:center;">Button not working? Paste this link into your browser:</p>
          </td>
        </tr>
        <tr>
          <td align="center" bgcolor="#000000" style="font-family:${EMAIL_FONT};font-size:13px;line-height:20px;color:#FFFFFF;background-color:#000000;padding:0 0 28px 0;text-align:center;">
            <a href="${safe}" target="_blank" style="word-break:break-all;overflow-wrap:anywhere;font-family:${EMAIL_FONT};font-size:13px;line-height:20px;color:#FFFFFF;background-color:#000000;text-decoration:underline;">${safe}</a>
          </td>
        </tr>`
}
