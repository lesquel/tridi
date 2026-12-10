'use client'

import { useId } from 'react'
import { useMessages } from '@/lib/i18n'
import { STYLES, type Style } from '@/lib/types'
import { messages } from './messages'

interface Props {
  /** Look currently on screen. */
  value: Style
  onChange: (style: Style) => void
  className?: string
}

/** Row of chips that re-renders the model on screen in another look. */
export default function StyleSwitcher({ value, onChange, className }: Props) {
  const labelId = useId()
  const t = useMessages(messages)

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 ${className ?? ''}`}
    >
      <span id={labelId} className="mr-1 text-sm font-bold">
        {t.viewAs}
      </span>
      {STYLES.map((key) => (
        <button
          key={key}
          type="button"
          className="chip min-h-10! px-2.5! py-1! text-sm"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {t.styleLabels[key]}
        </button>
      ))}
    </div>
  )
}
