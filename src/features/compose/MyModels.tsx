import Link from 'next/link'
import type { ModelCard } from '@/lib/api'
import { thumbUrl } from '@/lib/supabase'

/** Row of the visitor's own recent models. Renders nothing while empty. */
export default function MyModels({ models }: { models: ModelCard[] }) {
  if (models.length === 0) return null

  return (
    <section aria-labelledby="mine-title" className="mt-8 border-t-[3px] border-ink pt-5">
      <h2 id="mine-title" className="title text-3xl sm:text-4xl">
        Tus objetos
      </h2>
      <ul className="-mx-4 mt-3 flex gap-4 overflow-x-auto px-4 pb-4 pt-1">
        {models.map((model) => {
          const src = thumbUrl(model.thumb_path)
          return (
            <li key={model.id} className="w-36 shrink-0 sm:w-40">
              <Link href={`/m/${model.id}`} className="group block">
                <div className="panel halftone aspect-square overflow-hidden [--dot-size:8px] [--dot:#d9d9d9] group-hover:-translate-y-0.5">
                  {src && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={src} alt="" width={160} height={160} loading="lazy" className="h-full w-full object-cover" />
                  )}
                </div>
                <p className="mt-3 line-clamp-2 text-sm font-bold group-hover:text-accent">{model.prompt}</p>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
