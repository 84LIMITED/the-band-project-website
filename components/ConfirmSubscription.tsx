'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { motion } from 'framer-motion'
import ShowCard from '@/components/ShowCard'
import SocialLinks from '@/components/SocialLinks'
import { EMAIL_FREQUENCY_TEXT, SIGNUP_PAGE_PATH } from '@/lib/newsletter-config'
import type { Show } from '@/lib/schema'

type Status = 'idle' | 'loading' | 'success' | 'already' | 'expired' | 'invalid' | 'error'

const buttonClass =
  'inline-block w-full px-8 py-4 bg-white text-black font-medium uppercase tracking-wider text-sm text-center hover:bg-secondary transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto'
const outlinedClass =
  'inline-block w-full px-8 py-4 border-2 border-white text-white font-medium uppercase tracking-wider text-sm text-center hover:bg-white hover:text-black transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto'

function NextUp({ show, googleUrl }: { show: Show | null; googleUrl: string | null }) {
  if (!show) {
    return <p className="text-lg text-secondary">We&apos;ll email you as soon as the next show is announced.</p>
  }

  return (
    <section className="mt-10" aria-labelledby="next-up">
      <h2 id="next-up" className="text-sm uppercase tracking-[0.16em] text-secondary mb-4">
        Next up
      </h2>
      <ShowCard show={show} />
      <div className="mt-6 flex flex-col items-center gap-3">
        <a href={`/calendar/${encodeURIComponent(show.id)}.ics`} className={outlinedClass}>
          Add to calendar
        </a>
        {googleUrl && (
          <p className="text-sm text-secondary text-center">
            Use Google Calendar?{' '}
            <a href={googleUrl} target="_blank" rel="noopener noreferrer" className="text-white underline">
              Add it here
            </a>
          </p>
        )}
      </div>
    </section>
  )
}

function Confirmed({
  heading,
  show,
  googleUrl,
}: {
  heading: string
  show: Show | null
  googleUrl: string | null
}) {
  return (
    <>
      <p className="text-xs tracking-[0.16em] text-secondary mb-3">THE BAND PROJECT · WYCKOFF, NJ</p>
      <h1 className="text-4xl md:text-5xl font-black mb-4">{heading}</h1>
      <p className="text-lg text-secondary">
        Thanks for joining. You&apos;ll hear from us {EMAIL_FREQUENCY_TEXT} with show dates, venues, and set times.
      </p>
      <NextUp show={show} googleUrl={googleUrl} />
      <div className="mt-10 flex flex-col items-center gap-4 text-sm uppercase tracking-wider">
        <Link href="/shows" className="border-b border-white/40 hover:border-white">
          See all shows
        </Link>
        <Link href="/" className="border-b border-white/40 hover:border-white">
          Back to home
        </Link>
      </div>
      <SocialLinks className="mt-8 flex justify-center gap-4" />
    </>
  )
}

export default function ConfirmSubscription({ show, googleUrl }: { show: Show | null; googleUrl: string | null }) {
  const params = useSearchParams()
  const email = params.get('e') || ''
  const token = params.get('t') || ''
  const [status, setStatus] = useState<Status>(email && token ? 'idle' : 'invalid')

  async function confirm() {
    setStatus('loading')
    try {
      const response = await fetch('/api/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token }),
      })
      const data = (await response.json()) as { already?: boolean; reason?: string }
      if (response.ok) {
        setStatus(data.already ? 'already' : 'success')
        return
      }
      if (response.status === 400 && data.reason === 'expired') {
        setStatus('expired')
        return
      }
      if (response.status === 400) {
        setStatus('invalid')
        return
      }
      setStatus('error')
    } catch {
      setStatus('error')
    }
  }

  return (
    <main className="pt-32 pb-24 px-4 md:px-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="container mx-auto max-w-xl text-center"
        aria-live="polite"
      >
        {status === 'success' && <Confirmed heading="You're in!" show={show} googleUrl={googleUrl} />}
        {status === 'already' && <Confirmed heading="You're already on the list!" show={show} googleUrl={googleUrl} />}
        {status === 'expired' && (
          <>
            <h1 className="text-4xl md:text-5xl font-black mb-4">This link has expired.</h1>
            <p className="text-lg text-secondary mb-8">Sign up again and we&apos;ll send you a fresh one.</p>
            <Link href={SIGNUP_PAGE_PATH} className={buttonClass}>
              Sign up again
            </Link>
          </>
        )}
        {status === 'invalid' && (
          <>
            <h1 className="text-4xl md:text-5xl font-black mb-4">That link didn&apos;t work.</h1>
            <p className="text-lg text-secondary mb-8">Sign up again and we&apos;ll send you a fresh one.</p>
            <Link href={SIGNUP_PAGE_PATH} className={buttonClass}>
              Sign up again
            </Link>
          </>
        )}
        {(status === 'idle' || status === 'loading' || status === 'error') && (
          <>
            <h1 className="text-4xl md:text-5xl font-black uppercase mb-6">Confirm subscription</h1>
            <p className="text-secondary mb-8">Confirm your email to get show reminders from The Band Project.</p>
            {status === 'error' && <p className="text-white mb-6">Something went wrong. Please try again.</p>}
            <button type="button" onClick={confirm} disabled={status === 'loading'} className={buttonClass}>
              {status === 'loading' ? 'Confirming…' : 'Confirm my subscription'}
            </button>
          </>
        )}
      </motion.div>
    </main>
  )
}
