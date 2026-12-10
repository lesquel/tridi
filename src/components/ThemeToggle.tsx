'use client'

import { useSyncExternalStore } from 'react'
import { useMessages } from '@/lib/i18n'

type Theme = 'light' | 'dark'

const KEY = 'tridi-theme'
const listeners = new Set<() => void>()

const MESSAGES = {
  es: { label: 'Cambiar tema' },
  en: { label: 'Switch theme' },
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// The inline script in the root layout sets the attribute before paint.
function read(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
  try {
    window.localStorage.setItem(KEY, theme)
  } catch {}
  listeners.forEach((listener) => listener())
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore<Theme>(subscribe, read, () => 'light')
  const { label } = useMessages(MESSAGES)
  const dark = theme === 'dark'

  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      title={label}
      aria-pressed={dark}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {dark ? (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
          </>
        )}
      </svg>
    </button>
  )
}
