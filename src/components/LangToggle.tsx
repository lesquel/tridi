'use client'

import { setLang, useLang, useMessages } from '@/lib/i18n'

const MESSAGES = {
  es: { label: 'Cambiar idioma' },
  en: { label: 'Switch language' },
}

export default function LangToggle() {
  const lang = useLang()
  const { label } = useMessages(MESSAGES)

  return (
    <button
      type="button"
      className="icon-btn text-sm"
      aria-label={label}
      title={label}
      onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
    >
      <span aria-hidden="true">{lang === 'es' ? 'ES' : 'EN'}</span>
    </button>
  )
}
