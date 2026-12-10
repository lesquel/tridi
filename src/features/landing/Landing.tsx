'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { DEMO_MODEL } from '@/features/compose/demoModel'
import { listModels, type ModelCard } from '@/lib/api'
import { useMessages } from '@/lib/i18n'
import { thumbUrl } from '@/lib/supabase'
import { messages } from './messages'

// three.js only runs in the browser.
const ModelViewer = dynamic(() => import('@/features/viewer/ModelViewer'), { ssr: false })

const GALLERY_COUNT = 4

/** Newest published models: null while loading, empty when there is nothing to show. */
function useNewest(): ModelCard[] | null {
  const [models, setModels] = useState<ModelCard[] | null>(null)
  useEffect(() => {
    let alive = true
    listModels(0, 'new')
      .then((result) => {
        if (alive) setModels(result.ok ? result.data.slice(0, GALLERY_COUNT) : [])
      })
      .catch(() => {
        if (alive) setModels([])
      })
    return () => {
      alive = false
    }
  }, [])
  return models
}

export function Landing() {
  const t = useMessages(messages)
  const newest = useNewest()

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-16 overflow-x-clip px-4 py-8 sm:px-6 sm:py-12">
      <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="flex min-w-0 flex-col items-start gap-5">
          <h1 className="title text-5xl text-balance sm:text-6xl lg:text-7xl">{t.heroTitle}</h1>
          <p className="max-w-xl text-lg">{t.heroText}</p>
          <div className="flex flex-wrap gap-4">
            <Link href="/crear" className="btn-accent">
              {t.create}
            </Link>
            <Link href="/galeria" className="btn-ghost">
              {t.seeGallery}
            </Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-md min-w-0 lg:max-w-lg">
          <div className="panel relative aspect-square w-full overflow-hidden" role="img" aria-label={t.viewerLabel}>
            <div className="halftone pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
            <ModelViewer model={DEMO_MODEL} className="absolute inset-0 h-full w-full" />
          </div>
          <p className="mt-3 text-sm" style={{ color: 'var(--mute)' }}>
            {t.viewerHint}
          </p>
        </div>
      </section>

      <section aria-labelledby="landing-how">
        <h2 id="landing-how" className="title mb-6 text-4xl sm:text-5xl">
          {t.howTitle}
        </h2>
        <ol className="grid gap-6 md:grid-cols-3">
          {t.steps.map((step, index) => (
            <li key={step.title} className="panel flex min-w-0 flex-col gap-2 p-5">
              <span
                className="title flex h-11 w-11 items-center justify-center border-[3px] text-2xl"
                style={{ background: 'var(--tone)', color: '#111111', borderColor: 'var(--ink)' }}
                aria-hidden="true"
              >
                {index + 1}
              </span>
              <h3 className="text-lg font-bold">{step.title}</h3>
              <p style={{ color: 'var(--mute)' }}>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="landing-styles">
        <h2 id="landing-styles" className="title mb-6 text-4xl sm:text-5xl">
          {t.stylesTitle}
        </h2>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {t.styles.map((style) => (
            <li
              key={style.name}
              className="min-w-0 border-[3px] p-4"
              style={{ borderColor: 'var(--ink)', background: 'var(--paper)' }}
            >
              <h3 className="title text-2xl break-words">{style.name}</h3>
              <p className="mt-1 text-sm" style={{ color: 'var(--mute)' }}>
                {style.hint}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {(newest === null || newest.length > 0) && (
        <section aria-labelledby="landing-gallery">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <h2 id="landing-gallery" className="title text-4xl sm:text-5xl">
              {t.galleryTitle}
            </h2>
            <Link href="/galeria" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
              {t.galleryAll}
            </Link>
          </div>
          {newest === null ? (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4" aria-busy="true" aria-label={t.galleryLoading}>
              {Array.from({ length: GALLERY_COUNT }, (_, index) => (
                <li
                  key={index}
                  className="aspect-square border-[3px] motion-safe:animate-pulse"
                  style={{ borderColor: 'var(--ink)', background: 'var(--mute)', opacity: 0.25 }}
                />
              ))}
            </ul>
          ) : (
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {newest.map((model) => {
                const thumb = thumbUrl(model.thumb_path)
                return (
                  <li key={model.id} className="min-w-0">
                    <Link href={`/m/${model.id}`} className="panel flex h-full flex-col">
                      <span className="relative block aspect-square w-full overflow-hidden">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <span className="halftone absolute inset-0 opacity-30" aria-hidden="true" />
                        )}
                      </span>
                      <span
                        className="line-clamp-2 border-t-[3px] p-3 text-sm font-bold break-words"
                        style={{ borderColor: 'var(--ink)' }}
                      >
                        {model.prompt}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="landing-built" className="border-y-[3px] py-5" style={{ borderColor: 'var(--ink)' }}>
        <p>
          <strong id="landing-built">{t.builtTitle}:</strong> {t.builtText}
        </p>
      </section>

      <section
        className="panel flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
        style={{ background: 'var(--tone)', color: '#111111' }}
      >
        <h2 className="title text-4xl sm:text-5xl">{t.closingTitle}</h2>
        <Link href="/crear" className="btn-accent shrink-0">
          {t.create}
        </Link>
      </section>
    </div>
  )
}
