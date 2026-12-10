import type { Metadata, Viewport } from 'next'
import { Bangers, Space_Grotesk } from 'next/font/google'
import { Suspense } from 'react'
import SiteHeader from '@/components/SiteHeader'
import './globals.css'

const display = Bangers({
  variable: '--font-display',
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
})

const sans = Space_Grotesk({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
})

const TITLE = 'Tridi: texto a objetos 3D'
const DESCRIPTION = 'Escribe una idea y obtén un objeto 3D que puedes girar, descargar y compartir.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: 'Tridi',
    locale: 'es',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION,
  },
}

export const viewport: Viewport = {
  themeColor: '#ffffff',
  colorScheme: 'light',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${sans.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">
        <Suspense fallback={<div className="h-16 border-b-[3px] border-ink bg-paper" />}>
          <SiteHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <footer className="border-t-[3px] border-ink px-4 py-3 text-center text-sm text-mute">
          Hecho en Manta durante el Supabase Builder Day.
        </footer>
      </body>
    </html>
  )
}
