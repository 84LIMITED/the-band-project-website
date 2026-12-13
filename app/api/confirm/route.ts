import { NextResponse } from 'next/server'
import { sendWelcomeEmail } from '@/lib/welcome-email'
import { confirmSubscriber, normalizeEmail } from '@/lib/subscribers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  let body: { email?: string; token?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 })
  }

  const email = normalizeEmail(typeof body.email === 'string' ? body.email : '')
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (!email || !token) {
    return NextResponse.json({ ok: false, reason: 'invalid' }, { status: 400 })
  }

  try {
    const outcome = await confirmSubscriber(email, token)
    if (!outcome.ok) {
      return NextResponse.json({ ok: false, reason: outcome.reason }, { status: 400 })
    }
    if (!outcome.already) {
      await sendWelcomeEmail(email, outcome.unsubscribeToken)
    }
    return NextResponse.json({ ok: true, already: outcome.already })
  } catch (error) {
    console.error('[newsletter] Confirm failed', error)
    return NextResponse.json({ ok: false, message: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
