'use client'

import { useId } from 'react'
import { useMessages } from '@/lib/i18n'
import { ANIMATIONS, type Animation } from '@/lib/types'
import { messages } from './messages'

interface Props {
  /** Motion preset currently playing. */
  value: Animation
  onChange: (animation: Animation) => void
  className?: string
}

/** Row of chips that picks the motion preset played by the model on screen. */
export default function AnimationPicker({ value, onChange, className }: Props) {
  const labelId = useId()
  const t = useMessages(messages)

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 ${className ?? ''}`}
    >
      <span id={labelId} className="mr-1 text-sm font-bold">
        {t.animate}
      </span>
      {ANIMATIONS.map((key) => (
        <button
          key={key}
          type="button"
          className="chip min-h-10! px-2.5! py-1! text-sm"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {t.animationLabels[key]}
        </button>
      ))}
    </div>
  )
}
