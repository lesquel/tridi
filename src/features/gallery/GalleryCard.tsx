'use client'

import Link from 'next/link'
import type { ModelCard } from '@/lib/api'
import { thumbUrl } from '@/lib/supabase'
import { useMessages } from '@/lib/i18n'
import { LikeButton } from './LikeButton'
import { messages } from './messages'

interface GalleryCardProps {
  card: ModelCard
  liked: boolean
  fresh: boolean
  error?: string
  onToggleLike: () => void
}

export function GalleryCard({ card, liked, fresh, error, onToggleLike }: GalleryCardProps) {
  const t = useMessages(messages)
  const src = thumbUrl(card.thumb_path)
  return (
    <li className={`panel card-lift relative flex min-w-0 flex-col ${fresh ? 'stamp-in' : ''}`}>
      {fresh && (
        <span className="stamp-mark bg-accent text-paper border-ink font-display absolute -top-3 -right-2 z-10 rotate-6 border-[3px] px-2 py-0.5 text-sm">
          {t.fresh}
        </span>
      )}
      {/* The like button lives outside the link so a vote never navigates. */}
      <Link href={`/m/${card.id}`} className="flex min-w-0 flex-1 flex-col">
        <div className="halftone bg-tone border-ink aspect-square w-full overflow-hidden border-b-[3px]">
          {src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              width={512}
              height={512}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          )}
        </div>
        <p className="line-clamp-2 min-h-[2.6em] px-3 pt-2 text-sm leading-[1.3] font-semibold break-words sm:text-base">
          {card.prompt}
        </p>
        {card.description && (
          <p className="text-mute line-clamp-2 px-3 pt-1 text-xs leading-snug break-words sm:text-sm">
            {card.description}
          </p>
        )}
      </Link>
      <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-3">
        <span className="text-mute min-w-0 truncate text-sm">{t.styleLabels[card.style] ?? card.style}</span>
        <LikeButton liked={liked} count={card.likes} onToggle={onToggleLike} />
      </div>
      {error && (
        <p role="status" aria-live="polite" className="text-accent px-3 pb-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </li>
  )
}
