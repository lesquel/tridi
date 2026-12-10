'use client'

import { useMessages } from '@/lib/i18n'

const MESSAGES = {
  es: { line: 'Hecho en Manta durante el Supabase Builder Day.' },
  en: { line: 'Made in Manta during Supabase Builder Day.' },
}

export default function SiteFooter() {
  const { line } = useMessages(MESSAGES)

  return (
    <footer className="border-t-[3px] border-ink px-4 py-3 text-center text-sm text-mute">{line}</footer>
  )
}
