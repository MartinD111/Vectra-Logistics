import { notFound } from 'next/navigation'
import { Gallery } from './Gallery'

// Evaluate the production notFound() gate per request; a statically prerendered route would be served as 200.
export const dynamic = 'force-dynamic'

// /dev/vx is a dev-only design-system gallery. It is unauthenticated by design (AppShell hides the
// sidebar when there is no user and no middleware exists), so it returns 404 in production builds
// and must never be reachable from any navigation, sitemap or app switcher.
export default function Page() {
  if (process.env.NODE_ENV === 'production') {
    notFound()
  }
  return <Gallery />
}
