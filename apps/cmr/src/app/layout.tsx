import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import './globals.css'
import Navbar from '@/components/Navbar'
import { Providers } from '@/components/Providers'

export const metadata: Metadata = {
  title: 'Vectra CMR Manager',
  description: 'Create, manage, and share e-CMR consignment notes.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="sl" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <body className="h-dvh overflow-hidden flex flex-col">
        <Providers>
          <Navbar />
          <main className="flex-1 min-h-0 w-full relative overflow-y-auto">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  )
}
