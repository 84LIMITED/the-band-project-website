export const EMAIL_LOGO_URL = 'https://thebandproject.live/images/email/the-band-project-logo-email.png'

/** Shared email header. Confirmation, newsletter, and later invitation emails all use this. */
export function emailHeaderHtml(logoUrl = EMAIL_LOGO_URL): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:0 0 32px 0;background-color:#000000;text-align:center;">
            <a href="https://thebandproject.live/" target="_blank" style="text-decoration:none;">
              <img src="${logoUrl}" width="240" alt="The Band Project" style="display:block;border:0;width:240px;height:auto;margin:0 auto;">
            </a>
          </td>
        </tr>`
}
