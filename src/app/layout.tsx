import type { Metadata, Viewport } from 'next'
import { Bangers, Space_Grotesk } from 'next/font/google'
import { Suspense } from 'react'
import SiteFooter from '@/components/SiteFooter'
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
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#121212' },
  ],
  colorScheme: 'light dark',
}

// Runs before first paint so the saved theme and language never flash.
const BOOT_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem('tridi-theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}d.dataset.theme=t;var l=localStorage.getItem('tridi-lang');if(l==='en'||l==='es'){d.lang=l}}catch(e){}})()`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${display.variable} ${sans.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-paper font-sans text-ink">
        <Suspense fallback={<div className="h-16 border-b-[3px] border-ink bg-paper" />}>
          <SiteHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  )
}
