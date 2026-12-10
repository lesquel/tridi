'use client'

interface LikeButtonProps {
  liked: boolean
  count: number
  onToggle: () => void
  className?: string
}

/** Toggle button with the like count. Selected look comes from `.chip[aria-pressed]`. */
export function LikeButton({ liked, count, onToggle, className = '' }: LikeButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={liked}
      aria-label={`Me gusta, ${count} ${count === 1 ? 'voto' : 'votos'}`}
      title="Me gusta"
      onClick={onToggle}
      className={`chip inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-3 ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="18"
        height="18"
        fill={liked ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      >
        <path d="M12 20.5 3.5 12a5 5 0 0 1 7.1-7.1L12 6.3l1.4-1.4A5 5 0 0 1 20.5 12Z" />
      </svg>
      <span className="font-display tabular-nums">{Math.max(0, count)}</span>
    </button>
  )
}
