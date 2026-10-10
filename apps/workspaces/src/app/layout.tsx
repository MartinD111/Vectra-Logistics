import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import './globals.css'
import 'leaflet/dist/leaflet.css'
import Navbar from '@/components/layout/Navbar'
import AppShell from '@/components/layout/AppShell'
import { Providers } from '@/components/layout/Providers'

export const metadata: Metadata = {
  title: 'Vectra Workspaces',
  description: 'Your company operational cockpit — programs, fleet, automations, and KPIs.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen flex flex-col">
        <Providers>
          <Navbar />
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  )
}
