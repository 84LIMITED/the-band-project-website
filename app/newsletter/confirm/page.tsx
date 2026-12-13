import type { Metadata } from 'next'
import { Suspense } from 'react'
import ConfirmSubscription from '@/components/ConfirmSubscription'
import { getNextShow } from '@/lib/aws'
import { buildLocalGoogleCalendarUrl } from '@/lib/calendar'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Confirm your subscription',
  robots: { index: false, follow: false },
}

export default async function ConfirmPage() {
  const show = await getNextShow()
  const googleUrl = show ? buildLocalGoogleCalendarUrl(show) : null
  return (
    <Suspense fallback={<main className="pt-32 pb-24 px-4 text-secondary">Loading…</main>}>
      <ConfirmSubscription show={show} googleUrl={googleUrl} />
    </Suspense>
  )
}
