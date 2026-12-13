import ShowsListing from '@/components/ShowsListing'
import { getUpcomingShows } from '@/lib/aws'

// Amplify Hosting keeps a prerendered page until the next deploy, so revalidate
// alone never picks up a new show. Render on each request instead.
export const dynamic = 'force-dynamic'
export const revalidate = 300

export default async function ShowsPage() {
  const shows = await getUpcomingShows()
  return <ShowsListing shows={shows} />
}
