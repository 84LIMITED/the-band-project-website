export function calendarBlockHtml(icsUrl: string, googleUrl: string): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0;background-color:#000000;color:#FFFFFF;text-align:center;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto;">
              <tr>
                <td align="center" bgcolor="#000000" style="background-color:#000000;border:2px solid #FFFFFF;border-radius:4px;text-align:center;">
                  <a href="${icsUrl}" target="_blank" class="btn" style="display:inline-block;padding:14px 32px;font-family:Montserrat,Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;text-decoration:none;">
                    <span style="color:#FFFFFF;-webkit-text-fill-color:#FFFFFF;">Add to calendar</span>
                  </a>
                </td>
              </tr>
            </table>
            <p align="center" style="margin:0 0 16px 0;font-family:Montserrat,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#BDBDBD;background-color:#000000;text-align:center;">Use Google Calendar? <a href="${googleUrl}" target="_blank" style="color:#FFFFFF;background-color:#000000;text-decoration:underline;">Add it here</a></p>
          </td>
        </tr>`
}

export function calendarBlockText(icsUrl: string, googleUrl: string): string {
  return `Add to calendar: ${icsUrl}
${googleUrl}
`
}
