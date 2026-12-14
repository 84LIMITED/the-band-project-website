function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const FONT = "Montserrat, 'Helvetica Neue', Arial, sans-serif"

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

/** Bulletproof button. Padding lives on both the cell and the link so a client that drops one still shows the full button. */
export function emailButtonRow(href: string, label: string, margin = '0 auto'): string {
  const safeHref = escapeHtml(href)
  const safeLabel = escapeHtml(label)
  const safeMargin = escapeHtml(margin)
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0;background-color:#000000;line-height:20px;text-align:center;">
            <table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center" style="margin:${safeMargin};max-width:100%;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border:2px solid #FFFFFF;padding:16px 28px;line-height:20px;text-align:center;">
                  <a href="${safeHref}" target="_blank" class="btn" style="padding:16px 28px;display:inline-block;min-width:220px;max-width:100%;box-sizing:border-box;font-family:${FONT};font-size:14px;line-height:20px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;text-decoration:none;">${safeLabel}</a>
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
          <td align="center" bgcolor="#000000" style="font-family:${FONT};font-size:14px;line-height:22px;color:#BDBDBD;background-color:#000000;padding:0 0 8px 0;text-align:center;">
            <p align="center" style="margin:0;font-family:${FONT};font-size:14px;line-height:22px;color:#BDBDBD;background-color:#000000;text-align:center;">Button not working? Paste this link into your browser:</p>
          </td>
        </tr>
        <tr>
          <td align="center" bgcolor="#000000" style="font-family:${FONT};font-size:13px;line-height:20px;color:#FFFFFF;background-color:#000000;padding:0 0 28px 0;text-align:center;">
            <a href="${safe}" target="_blank" style="word-break:break-all;overflow-wrap:anywhere;font-size:13px;line-height:20px;color:#FFFFFF;background-color:#000000;text-decoration:underline;">${safe}</a>
          </td>
        </tr>`
}
