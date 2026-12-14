import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2'
import { emailHeaderHtml } from '@/lib/email-header'
import { emailButtonRow, emailDocument, emailRow, emailUrlFallback } from '@/lib/email-layout'
import {
  CONFIGURATION_SET,
  EMAIL_FREQUENCY_TEXT,
  FROM_NAME,
  awsRegion,
  fromEmailAddress,
  replyToAddress,
  siteBaseUrl,
} from '@/lib/newsletter-config'
import { subscribersTable } from '@/lib/subscribers'

export interface OutboundEmail {
  to: string
  subject: string
  html: string
  text: string
  unsubscribeUrl?: string
  unsubscribeApiUrl?: string
  useConfigurationSet?: boolean
}

function client(): SESv2Client {
  return new SESv2Client({ region: awsRegion() })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function confirmPageUrl(email: string, token: string): string {
  const params = new URLSearchParams({ e: email, t: token })
  return `${siteBaseUrl()}/newsletter/confirm?${params.toString()}`
}

export function unsubscribePageUrl(email: string, token: string): string {
  const params = new URLSearchParams({ e: email, t: token })
  return `${siteBaseUrl()}/unsubscribe?${params.toString()}`
}

export function unsubscribeApiUrl(email: string, token: string): string {
  const params = new URLSearchParams({ e: email, t: token })
  return `${siteBaseUrl()}/api/unsubscribe?${params.toString()}`
}

function confirmationHtml(confirmUrl: string, unsubscribeUrl: string): string {
  const safeUnsubscribe = escapeHtml(unsubscribeUrl)
  const copy = "font-family:Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:14px;line-height:22px;color:#BDBDBD;background-color:#000000;"
  const body = `${emailHeaderHtml()}
        ${emailRow('Confirm your email', "font-family:Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:28px;line-height:36px;font-weight:700;color:#FFFFFF;background-color:#000000;padding:0 0 16px 0")}
        ${emailRow(`Tap the button to get show reminders from The Band Project. We send ${EMAIL_FREQUENCY_TEXT}.`, "font-family:Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:16px;line-height:26px;color:#BDBDBD;background-color:#000000;padding:0 0 8px 0")}
        ${emailButtonRow(confirmUrl, 'Confirm my email', '28px auto')}
        ${emailUrlFallback(confirmUrl)}
        ${emailRow("If you didn't sign up, ignore this email and you won't hear from us.", `${copy}padding:0`)}
        ${emailRow(
          `<a href="${safeUnsubscribe}" target="_blank" style="word-break:break-all;overflow-wrap:anywhere;font-family:Montserrat, 'Helvetica Neue', Helvetica, Arial, sans-serif;color:#FFFFFF;background-color:#000000;text-decoration:underline;">Unsubscribe</a>`,
          `${copy}padding:16px 0 0 0`
        )}`
  return emailDocument({ title: 'Confirm your email for The Band Project', body })
}

export function renderConfirmationEmail(
  email: string,
  confirmToken: string,
  unsubscribeToken: string
): { html: string; text: string } {
  const confirmUrl = confirmPageUrl(email, confirmToken)
  const unsubscribeUrl = unsubscribePageUrl(email, unsubscribeToken)
  return {
    html: confirmationHtml(confirmUrl, unsubscribeUrl),
    text: confirmationText(confirmUrl, unsubscribeUrl),
  }
}

function confirmationText(confirmUrl: string, unsubscribeUrl: string): string {
  return `Confirm your email for The Band Project

Tap the link to get show reminders. We send ${EMAIL_FREQUENCY_TEXT}.

Confirm my email: ${confirmUrl}

Button not working? Paste this link into your browser:
${confirmUrl}

If you didn't sign up, ignore this email and you won't hear from us.

Unsubscribe: ${unsubscribeUrl}
`
}

export async function sendEmail(message: OutboundEmail): Promise<void> {
  const from = fromEmailAddress()
  if (!from) {
    throw new Error('NEWSLETTER_FROM_EMAIL is unset')
  }

  const headers = []
  if (message.unsubscribeApiUrl) {
    headers.push({
      Name: 'List-Unsubscribe',
      Value: `<${message.unsubscribeApiUrl}>, <mailto:${replyToAddress()}?subject=unsubscribe>`,
    })
    headers.push({
      Name: 'List-Unsubscribe-Post',
      Value: 'List-Unsubscribe=One-Click',
    })
  }

  await client().send(
    new SendEmailCommand({
      FromEmailAddress: `${FROM_NAME} <${from}>`,
      Destination: { ToAddresses: [message.to] },
      ReplyToAddresses: [replyToAddress()],
      ConfigurationSetName: message.useConfigurationSet === false ? undefined : CONFIGURATION_SET,
      Content: {
        Simple: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: message.html, Charset: 'UTF-8' },
            Text: { Data: message.text, Charset: 'UTF-8' },
          },
          Headers: headers.length > 0 ? headers : undefined,
        },
      },
    })
  )
}

/**
 * Send the double opt-in message. When SES is not configured, log the confirm
 * link and return true so local development can finish the flow.
 */
export async function sendConfirmationEmail(
  email: string,
  confirmToken: string,
  unsubscribeToken: string
): Promise<boolean> {
  const rendered = renderConfirmationEmail(email, confirmToken, unsubscribeToken)
  const confirmUrl = confirmPageUrl(email, confirmToken)
  const unsubscribeUrl = unsubscribePageUrl(email, unsubscribeToken)
  const apiUrl = unsubscribeApiUrl(email, unsubscribeToken)

  if (!subscribersTable() || !fromEmailAddress()) {
    console.info(`[newsletter] Confirmation link for ${email}: ${confirmUrl}`)
    return true
  }

  try {
    await sendEmail({
      to: email,
      subject: 'Confirm your email for The Band Project',
      html: rendered.html,
      text: rendered.text,
      unsubscribeUrl,
      unsubscribeApiUrl: apiUrl,
    })
    console.log('subscribe: ses send success')
    return true
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error'
    const message = (error instanceof Error ? error.message : String(error)).replace(
      /[^\s@<>]+@[^\s@<>]+/g,
      '[redacted]'
    )
    console.error(`subscribe: ses error ${name}: ${message}`)
    return false
  }
}
