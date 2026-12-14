/** Production origin used for canonical URLs and share links. */
export const SITE_ORIGIN = 'https://thebandproject.live'

/** Canonical signup page. Rename this to move the page. */
export const SIGNUP_PAGE_PATH = '/show-alerts'

export const SIGNUP_PAGE_TITLE = 'Show Alerts: NJ Cover Band Updates | The Band Project'

/** Cadence phrase for emails, the FAQ, and the signup pages. */
export const EMAIL_FREQUENCY_TEXT = 'a few times for each show'

/** Sentence-case label under the footer and shows signup forms. */
export const EMAIL_FREQUENCY_SHORT = 'A few emails for each show'

export const SIGNUP_PAGE_DESCRIPTION =
  `Get show updates from The Band Project, a Wyckoff, NJ cover band. Sign up for dates, venues, and news on upcoming events. ${EMAIL_FREQUENCY_SHORT.charAt(0).toLowerCase()}${EMAIL_FREQUENCY_SHORT.slice(1)}.`

export const BAND_SIGN_OFF = 'Lauren, Charles, Amir, Avrum, Mike and Chris'

export const TAGLINE = 'Timeless Covers. Original Music. Always a Party.'

const SIGNUP_SOURCE_PATTERN = /^[a-z0-9_-]{1,20}$/

/** Keep `footer`, `shows`, `page`, `import`, and short `src` slugs. Anything else uses the fallback. */
export function resolveSubscriberSource(value: unknown, fallback = 'footer'): string {
  if (typeof value !== 'string') return fallback
  const normalized = value.trim().toLowerCase()
  return SIGNUP_SOURCE_PATTERN.test(normalized) ? normalized : fallback
}

/** Display name on newsletter and confirmation messages. */
export const FROM_NAME = 'The Band Project'

/**
 * CAN-SPAM requires a real postal address in every commercial email.
 * Replace TODO with a PO box or the business address before sending.
 */
export const POSTAL_ADDRESS = 'The Band Project | 35 Manor Rd, Wyckoff, NJ 07481'

export const CONFIGURATION_SET = 'band-project-newsletter'

export const LOGO_URL = 'https://thebandproject.live/images/the-band-project-logo.png'

export const SPONSOR = {
  name: 'ImageTEK Signs',
  url: 'https://www.imageteksigns.com/',
  logoPath: '/images/sponsors/imagetek-logo-white-black.png',
  logoWidth: 140,
  thanks: 'Thanks to our friends at ImageTEK Signs for their support of The Band Project.',
}

export function postalAddressIsSet(): boolean {
  const value = POSTAL_ADDRESS.trim()
  return value.length > 0 && !value.toUpperCase().includes('TODO')
}

export function replyToAddress(): string {
  return process.env.CONTACT_EMAIL?.trim() || 'book@thebandproject.live'
}

export function fromEmailAddress(): string | null {
  const value = process.env.NEWSLETTER_FROM_EMAIL?.trim()
  return value || null
}

/**
 * SITE_URL. Reads NEXT_PUBLIC_BASE_URL at call time so a CLI script can load
 * .env first. When that variable is unset, emails use the live site, never localhost.
 */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim().replace(/\/$/, '')
  return configured || SITE_ORIGIN
}

export function siteBaseUrl(): string {
  return siteUrl()
}

export function awsRegion(): string {
  return process.env.AMPLIFY_REGION?.trim() || process.env.AWS_REGION?.trim() || 'us-east-1'
}

/** Defaults for newsletter CLI scripts on a machine with AWS credentials and no Amplify env. */
export function applyNewsletterScriptDefaults(): void {
  const fill = (key: string, value: string) => {
    if (!process.env[key]?.trim()) process.env[key] = value
  }
  fill('NEWSLETTER_FROM_EMAIL', 'news@thebandproject.live')
  fill('CONTACT_EMAIL', 'book@thebandproject.live')
  fill('SUBSCRIBERS_TABLE', 'band-project-subscribers')
  fill('SHOWS_TABLE', 'the-band-project-shows')
  fill('MESSAGES_TABLE', 'the-band-project-messages')
  if (!process.env.AMPLIFY_REGION?.trim() && !process.env.AWS_REGION?.trim()) {
    process.env.AWS_REGION = 'us-east-1'
  }
}

export function assertLiveSiteUrl(): void {
  const url = siteUrl()
  if (url.includes('localhost') || url.includes('127.0.0.1')) {
    console.error('SITE_URL must be https://thebandproject.live for real sends.')
    process.exit(1)
  }
}
