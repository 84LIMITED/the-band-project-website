import { NextResponse } from 'next/server'
import { getShowById } from '@/lib/aws'
import { buildIcs, icsDownloadName } from '@/lib/calendar'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const raw = decodeURIComponent((await context.params).id)
  const id = raw.replace(/\.ics$/i, '')
  const show = await getShowById(id)
  const ics = show ? buildIcs(show) : null
  if (!show || !ics) {
    return new NextResponse('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  }

  const filename = icsDownloadName(show)
  return new NextResponse(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'public, max-age=300',
    },
  })
}
