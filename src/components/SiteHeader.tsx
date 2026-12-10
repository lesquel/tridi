'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import AccountButton from '@/features/auth/AccountButton'
import { useMessages } from '@/lib/i18n'
import LangToggle from './LangToggle'
import ThemeToggle from './ThemeToggle'

const MESSAGES = {
  es: { create: 'Crear', gallery: 'Galería', home: 'Tridi, inicio', nav: 'Principal' },
  en: { create: 'Create', gallery: 'Gallery', home: 'Tridi, home', nav: 'Main' },
}

const LINKS = [
  { href: '/crear', key: 'create' },
  { href: '/galeria', key: 'gallery' },
] as const

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href)
}

export default function SiteHeader() {
  const pathname = usePathname() ?? '/'
  const t = useMessages(MESSAGES)

  return (
    <header className="border-b-[3px] border-ink bg-paper">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-1 px-2 py-2 min-[480px]:gap-2 min-[480px]:px-3 sm:gap-3 sm:px-4">
        <Link
          href="/"
          className="wordmark title flex min-h-11 shrink-0 items-center gap-2 text-2xl min-[480px]:text-3xl sm:text-4xl"
          aria-label={t.home}
        >
          {/* Fixed white: this text sits on the accent in both themes. */}
          <span className="inline-block -rotate-3 bg-accent px-1.5 pt-1 text-white min-[480px]:px-2">Tridi</span>
        </Link>
        <nav
          aria-label={t.nav}
          className="flex min-w-0 flex-wrap items-center justify-end gap-0.5 min-[480px]:gap-1 sm:gap-2"
        >
          {LINKS.map(({ href, key }) => {
            const current = isCurrent(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`nav-link flex min-h-11 items-center border-[3px] px-1 text-[13px] font-bold min-[480px]:px-2 min-[480px]:text-sm sm:px-3 sm:text-base ${
                  current ? 'border-ink bg-ink text-paper' : 'border-transparent hover:border-ink'
                }`}
              >
                {t[key]}
              </Link>
            )
          })}
          <ThemeToggle />
          <LangToggle />
          <AccountButton />
        </nav>
      </div>
    </header>
  )
}
