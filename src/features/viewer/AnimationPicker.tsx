'use client'

import { useId } from 'react'
import { ANIMATIONS, ANIMATION_LABELS, type Animation } from '@/lib/types'

interface Props {
  /** Motion preset currently playing. */
  value: Animation
  onChange: (animation: Animation) => void
  className?: string
}

/** Row of chips that picks the motion preset played by the model on screen. */
export default function AnimationPicker({ value, onChange, className }: Props) {
  const labelId = useId()

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 ${className ?? ''}`}
    >
      <span id={labelId} className="mr-1 text-sm font-bold">
        Animar
      </span>
      {ANIMATIONS.map((key) => (
        <button
          key={key}
          type="button"
          className="chip min-h-10! px-2.5! py-1! text-sm"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
        >
          {ANIMATION_LABELS[key]}
        </button>
      ))}
    </div>
  )
}
