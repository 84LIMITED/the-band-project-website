function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * One centered column shared by the confirmation, invitation, welcome, and newsletter emails.
 * Body is the inner rows. Every text cell in those rows stays centered on its own.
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
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
${options.extraHead || ''}
<style>
  :root { color-scheme: dark; }
  @media (prefers-color-scheme: dark) {
    .btn, .btn span { color:#FFFFFF !important; -webkit-text-fill-color:#FFFFFF !important; }
  }
</style>
<title>${title}</title>
</head>
<body bgcolor="#000000" style="margin:0;padding:0;background-color:#000000;color:#FFFFFF;">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;color:#FFFFFF;">
  <tr>
    <td align="center" bgcolor="#000000" style="padding:32px 16px;background-color:#000000;color:#FFFFFF;text-align:center;">
      <table role="presentation" align="center" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="width:100%;max-width:600px;background-color:#000000;color:#FFFFFF;text-align:center;">
        ${options.body}
      </table>
    </td>
  </tr>
</table>
</body>
</html>`
}

/** A text cell in the 600px column. align and text-align are always center. */
export function emailRow(content: string, style: string): string {
  const extra = style ? `${style.replace(/;?\s*$/, '')};` : ''
  return `<tr>
          <td align="center" bgcolor="#000000" style="${extra}text-align:center;">${content}</td>
        </tr>`
}
