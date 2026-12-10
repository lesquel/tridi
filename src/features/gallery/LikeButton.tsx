'use client'

import { useState, type CSSProperties } from 'react'
import { useMessages } from '@/lib/i18n'
import { messages } from './messages'

const DOT_ANGLES = [0, 60, 120, 180, 240, 300]

interface LikeButtonProps {
  liked: boolean
  count: number
  onToggle: () => void
  className?: string
}

/** Toggle button with the like count. Selected look comes from `.chip[aria-pressed]`. */
export function LikeButton({ liked, count, onToggle, className = '' }: LikeButtonProps) {
  const t = useMessages(messages)
  // Only a like made here bursts; hearts already liked on load stay still.
  const [burst, setBurst] = useState(false)
  const popping = burst && liked

  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={t.likeLabel(count)}
      title={t.like}
      onClick={() => {
        setBurst(!liked)
        onToggle()
      }}
      className={`chip inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-3 ${className}`}
    >
      <span className="relative inline-flex">
        {popping &&
          DOT_ANGLES.map((angle) => (
            <span key={angle} aria-hidden="true" className="ink-dot" style={{ '--a': `${angle}deg` } as CSSProperties} />
          ))}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill={liked ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
        className={popping ? 'heart-pop' : undefined}
        onAnimationEnd={() => setBurst(false)}
      >
        <path d="M12 20.5 3.5 12a5 5 0 0 1 7.1-7.1L12 6.3l1.4-1.4A5 5 0 0 1 20.5 12Z" />
      </svg>
      </span>
      <span className="font-display tabular-nums">{Math.max(0, count)}</span>
    </button>
  )
}
