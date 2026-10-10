import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import './globals.css'
import 'leaflet/dist/leaflet.css'
import Navbar from '@/components/Navbar'
import { Providers } from '@/components/Providers'
import SmartActionsToast from '@/components/SmartActionsToast'

export const metadata: Metadata = {
  title: 'Vectra Marketplace',
  description: 'Find and offer freight capacity on the Vectra network.',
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
          <main className="flex-1 w-full relative">
            {children}
          </main>
          <SmartActionsToast />
        </Providers>
      </body>
    </html>
  )
}
