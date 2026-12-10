'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import AccountButton from '@/features/auth/AccountButton'

const LINKS = [
  { href: '/', label: 'Crear' },
  { href: '/galeria', label: 'Galería' },
] as const

function isCurrent(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href)
}

export default function SiteHeader() {
  const pathname = usePathname() ?? '/'

  return (
    <header className="border-b-[3px] border-ink bg-paper">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <Link href="/" className="wordmark title flex min-h-11 items-center gap-2 text-3xl sm:text-4xl" aria-label="Tridi, inicio">
          <span className="inline-block -rotate-3 bg-accent px-2 pt-1 text-paper">Tridi</span>
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-1 sm:gap-2">
          {LINKS.map(({ href, label }) => {
            const current = isCurrent(pathname, href)
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={`nav-link flex min-h-11 items-center border-[3px] px-2 text-sm font-bold sm:px-3 sm:text-base ${
                  current ? 'border-ink bg-ink text-paper' : 'border-transparent hover:border-ink'
                }`}
              >
                {label}
              </Link>
            )
          })}
          <AccountButton />
        </nav>
      </div>
    </header>
  )
}
