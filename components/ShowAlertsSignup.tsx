'use client'

import { useSearchParams } from 'next/navigation'
import SignupForm from '@/components/SignupForm'
import { EMAIL_FREQUENCY_SHORT, resolveSubscriberSource } from '@/lib/newsletter-config'

const NOTE = `${EMAIL_FREQUENCY_SHORT}. Show dates, venues, and the occasional surprise. Unsubscribe anytime.`

export default function ShowAlertsSignup() {
  const params = useSearchParams()
  return (
    <SignupForm source={resolveSubscriberSource(params.get('src'), 'page')} variant="compact" note={NOTE} />
  )
}
