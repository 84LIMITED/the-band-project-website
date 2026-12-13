import { siteUrl } from '@/lib/newsletter-config'

export function emailLogoUrl(): string {
  return `${siteUrl()}/images/email/the-band-project-logo-email.png`
}

/** Shared email header. Confirmation, welcome, and the newsletter use this. */
export function emailHeaderHtml(logoUrl = emailLogoUrl()): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="padding:24px 0;background-color:#000000;text-align:center;">
            <a href="${siteUrl()}/" target="_blank" style="text-decoration:none;">
              <img src="${logoUrl}" width="320" alt="The Band Project" style="display:block;border:0;width:320px;max-width:100%;height:auto;margin:0 auto;">
            </a>
          </td>
        </tr>`
}
