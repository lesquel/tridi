'use client'

import Link from 'next/link'
import type { ModelCard } from '@/lib/api'
import { useMessages } from '@/lib/i18n'
import { thumbUrl } from '@/lib/supabase'
import { messages } from './messages'

/** The visitor's own models: a vertical rail on desktop, a horizontal row below it. */
export default function MyModels({ models }: { models: ModelCard[] }) {
  const t = useMessages(messages)
  return (
    <section
      aria-labelledby="mine-title"
      className="order-3 flex min-h-0 min-w-0 flex-col border-ink max-lg:border-t-[3px] lg:order-none lg:border-l-[3px]"
    >
      <h2 id="mine-title" className="title shrink-0 px-4 pb-1 pt-4 text-2xl">
        {t.mineTitle}
      </h2>
      {models.length === 0 ? (
        <p className="px-4 pb-4 pt-1 text-sm text-mute">{t.mineEmpty}</p>
      ) : (
        <ul className="studio-scroll flex min-h-0 gap-4 overflow-x-auto px-4 pb-4 pt-2 lg:flex-1 lg:flex-col lg:gap-3 lg:overflow-y-auto lg:overflow-x-hidden">
          {models.map((model) => {
            const src = thumbUrl(model.thumb_path)
            return (
              <li key={model.id} className="w-32 shrink-0 lg:w-auto">
                <Link href={`/m/${model.id}`} className="group flex min-h-11 flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
                  <div className="halftone aspect-square w-full shrink-0 overflow-hidden border-[3px] border-ink shadow-[3px_3px_0_var(--ink)] [--dot-size:8px] [--dot:#d9d9d9] lg:w-16">
                    {src && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt="" width={128} height={128} loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <p className="line-clamp-2 min-w-0 text-sm font-bold leading-snug group-hover:text-accent lg:line-clamp-3">
                    {model.prompt}
                  </p>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
