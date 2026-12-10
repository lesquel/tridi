'use client'

import type { CSSProperties } from 'react'
import { useMessages } from '@/lib/i18n'
import { messages } from './messages'

/** Seconds the bar takes to fill. It never reaches the end by itself. */
const TARGET_SECONDS = 60
const MAX_FILL = 0.94

function part(dx: number, dy: number): CSSProperties {
  return { '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties
}

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 4,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const

interface Props {
  /** Whole seconds since the request started. */
  elapsed: number
  /** Current status text, without the trailing ellipsis. */
  message: string
}

/** Overlay shown on the stage while a model is being generated. */
export default function WaitingStage({ elapsed, message }: Props) {
  const t = useMessages(messages)
  const overtime = elapsed >= TARGET_SECONDS
  const fill = Math.min(elapsed / TARGET_SECONDS, 1) * MAX_FILL

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-hidden bg-paper/90 px-4 pb-6">
      <div className="speedlines spin-slow pointer-events-none absolute -inset-1/4" aria-hidden />

      {/* Wireframe primitives that assemble, spin and swap. */}
      <div className="relative h-24 w-24 text-ink sm:h-32 sm:w-32" aria-hidden>
        <div className="wait-shape absolute inset-0">
          <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
            <rect x="14" y="34" width="52" height="52" {...STROKE} className="wait-part" style={part(-26, 22)} />
            <rect x="34" y="14" width="52" height="52" {...STROKE} className="wait-part" style={part(26, -22)} />
            <path d="M14 34 34 14M66 34 86 14M14 86 34 66M66 86 86 66" {...STROKE} />
            <rect x="14" y="34" width="52" height="52" fill="var(--tone)" stroke="none" opacity="0.9" />
            <rect x="14" y="34" width="52" height="52" {...STROKE} />
          </svg>
        </div>
        <div className="wait-shape absolute inset-0" style={{ '--d': '2s' } as CSSProperties}>
          <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
            <ellipse cx="50" cy="78" rx="36" ry="10" {...STROKE} className="wait-part" style={part(0, 24)} />
            <path d="M14 78 50 10 86 78" {...STROKE} className="wait-part" style={part(0, -28)} />
            <path d="M50 10 50 88" {...STROKE} strokeDasharray="2 9" />
          </svg>
        </div>
        <div className="wait-shape absolute inset-0" style={{ '--d': '4s' } as CSSProperties}>
          <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
            <circle cx="50" cy="50" r="38" {...STROKE} />
            <ellipse cx="50" cy="50" rx="38" ry="13" {...STROKE} className="wait-part" style={part(-30, 0)} />
            <ellipse cx="50" cy="50" rx="13" ry="38" {...STROKE} className="wait-part" style={part(30, 0)} />
            <circle cx="50" cy="50" r="5" fill="var(--accent)" stroke="none" />
          </svg>
        </div>
      </div>

      <p
        key={message}
        className="sfx-pop title relative -rotate-2 border-[3px] border-ink bg-paper px-3 pt-1.5 pb-0.5 text-center text-3xl shadow-[4px_4px_0_var(--accent)] sm:text-5xl"
      >
        {message}…
      </p>

      <p className="relative bg-paper px-1 text-center text-sm font-bold tabular-nums sm:text-base">
        <span className="bg-accent px-1.5 text-paper">{elapsed} s</span>{' '}
        {overtime ? t.waitOvertime : t.waitUsual}
      </p>

      {/* Ink bar: fills toward a minute, then keeps pulsing until the result arrives. */}
      <div className="absolute inset-x-0 bottom-0 h-3.5 border-t-[3px] border-ink bg-paper" aria-hidden>
        <div
          className={`wait-bar-fill h-full w-full ${overtime ? 'wait-bar-pulse bg-accent' : 'bg-ink'}`}
          style={{ transform: `scaleX(${fill})` }}
        />
      </div>
    </div>
  )
}
