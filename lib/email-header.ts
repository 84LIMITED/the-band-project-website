import { siteUrl } from '@/lib/newsletter-config'

export function emailLogoUrl(): string {
  return `${siteUrl()}/images/email/the-band-project-logo-email-black.png`
}

/** Shared email header. Confirmation, welcome, and the newsletter use this. */
export function emailHeaderHtml(logoUrl = emailLogoUrl()): string {
  return `<tr>
          <td align="center" bgcolor="#000000" style="font-size:0;line-height:0;padding:24px 0 16px 0;background:#000000;background-color:#000000;text-align:center;">
            <a href="${siteUrl()}/" target="_blank" style="text-decoration:none;">
              <img src="${logoUrl}" width="320" alt="The Band Project" style="width:100%;max-width:320px;height:auto;display:block;margin:0 auto;border:0;">
            </a>
          </td>
        </tr>`
}
