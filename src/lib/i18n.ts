'use client'

import { useSyncExternalStore } from 'react'

export type Lang = 'es' | 'en'

const KEY = 'tridi-lang'
const listeners = new Set<() => void>()
let current: Lang | null = null

function read(): Lang {
  if (current) return current
  try {
    const saved = window.localStorage.getItem(KEY)
    current = saved === 'en' || saved === 'es' ? saved : 'es'
  } catch {
    current = 'es'
  }
  return current
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Current interface language. Spanish on the server and on first paint. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, read, () => 'es')
}

/** Changes the interface language and remembers it on this device. */
export function setLang(lang: Lang): void {
  current = lang
  try {
    window.localStorage.setItem(KEY, lang)
  } catch {}
  document.documentElement.lang = lang
  listeners.forEach((listener) => listener())
}

/**
 * Picks the dictionary for the current language. Each feature keeps its own
 * `{ es, en }` object next to its components.
 */
export function useMessages<T>(messages: { es: T; en: T }): T {
  return messages[useLang()]
}
