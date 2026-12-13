import HomePage from '@/components/HomePage'
import { getUpcomingShows } from '@/lib/aws'

// Amplify Hosting keeps a prerendered page until the next deploy, so revalidate
// alone never picks up a new show. Render on each request instead.
export const dynamic = 'force-dynamic'
export const revalidate = 300

export default async function Page() {
  const upcomingShows = (await getUpcomingShows()).slice(0, 3)
  return <HomePage upcomingShows={upcomingShows} />
}
