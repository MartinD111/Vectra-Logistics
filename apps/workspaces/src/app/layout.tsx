import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import './globals.css'
import 'leaflet/dist/leaflet.css'
import { PublicFrame } from '@/components/layout/PublicFrame'
import { Providers } from '@/components/layout/Providers'

export const metadata: Metadata = {
  title: 'Vectra Workspaces',
  description: 'Your company operational cockpit — programs, fleet, automations, driver tasks, and KPIs.',
  manifest: '/manifest.webmanifest',
  icons: {
    apple: [{ url: '/pwa-icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Vectra Workspaces',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F6F8' },
    { media: '(prefers-color-scheme: dark)', color: '#0E1726' },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body className="workspace-app min-h-screen flex flex-col">
        <Providers>
          <PublicFrame>{children}</PublicFrame>
        </Providers>
      </body>
    </html>
  )
}
