'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { listModels, PAGE_SIZE, watchModels, type ModelCard } from '@/lib/api'
import { GalleryCard } from './GalleryCard'
import { useLikes } from './useLikes'

type Sort = 'new' | 'top'
type Status = 'loading' | 'ready' | 'error'

const SORTS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Recientes' },
  { value: 'top', label: 'Más votados' },
]
const FRESH_MS = 8000
const NEW_MODEL_MS = 5 * 60 * 1000
const GRID = 'grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-cols-4'

export function Gallery() {
  const [sort, setSort] = useState<Sort>('new')
  const [items, setItems] = useState<ModelCard[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState('')
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  const [attempt, setAttempt] = useState(0)
  const { liked, errors, toggle } = useLikes()

  const sortRef = useRef(sort)
  const idsRef = useRef(new Set<string>())
  useEffect(() => {
    sortRef.current = sort
  }, [sort])
  useEffect(() => {
    idsRef.current = new Set(items.map((item) => item.id))
  }, [items])

  // First page of the current sort. Loading state is set by the handlers.
  useEffect(() => {
    let alive = true
    listModels(0, sort)
      .then((res) => {
        if (!alive) return
        if (!res.ok) {
          setError(res.error)
          setStatus('error')
          return
        }
        setItems(res.data)
        setPage(0)
        setHasMore(res.data.length >= PAGE_SIZE)
        setStatus('ready')
      })
      .catch(() => {
        if (!alive) return
        setError('No se pudo cargar la galería.')
        setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [sort, attempt])

  // Live feed: new models, like counts and deletions.
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const unsubscribe = watchModels((row, event) => {
      if (event === 'DELETE') {
        setItems((prev) => prev.filter((item) => item.id !== row.id))
        return
      }
      const known = idsRef.current.has(row.id)
      if (known) {
        setItems((prev) => prev.map((item) => (item.id === row.id ? { ...item, ...row } : item)))
        return
      }
      // An update for a row outside the loaded pages (a like on an old model)
      // is not a new model: only recently created ones enter the list.
      if (!row.thumb_path || sortRef.current !== 'new') return
      const age = Date.now() - new Date(row.created_at).getTime()
      if (!(age < NEW_MODEL_MS)) return
      idsRef.current.add(row.id)
      setItems((prev) => (prev.some((item) => item.id === row.id) ? prev : [row, ...prev]))
      setFresh((prev) => new Set(prev).add(row.id))
      const timer = setTimeout(() => {
        timers.delete(timer)
        setFresh((prev) => {
          const copy = new Set(prev)
          copy.delete(row.id)
          return copy
        })
      }, FRESH_MS)
      timers.add(timer)
    })
    return () => {
      unsubscribe()
      timers.forEach(clearTimeout)
    }
  }, [])

  const changeSort = (next: Sort) => {
    if (next === sort) return
    setStatus('loading')
    setItems([])
    setHasMore(false)
    setMoreError('')
    setFresh(new Set())
    setSort(next)
  }

  const retry = () => {
    setStatus('loading')
    setAttempt((n) => n + 1)
  }

  const loadMore = async () => {
    if (loadingMore) return
    setLoadingMore(true)
    setMoreError('')
    const requestedSort = sort
    const nextPage = page + 1
    try {
      const res = await listModels(nextPage, requestedSort)
      if (sortRef.current !== requestedSort) return
      if (!res.ok) {
        setMoreError(res.error)
        return
      }
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id))
        return [...prev, ...res.data.filter((item) => !seen.has(item.id))]
      })
      setPage(nextPage)
      setHasMore(res.data.length >= PAGE_SIZE)
    } catch {
      setMoreError('No se pudo cargar la galería.')
    } finally {
      setLoadingMore(false)
    }
  }

  const bumpLikes = useCallback((id: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, likes: Math.max(0, item.likes + delta) } : item)),
    )
  }, [])

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="title text-5xl sm:text-6xl">Galería</h1>
          <p className="mt-2 max-w-prose">Objetos creados por los visitantes. Aparecen aquí al instante.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="border-ink bg-paper inline-flex items-center gap-2 border-[3px] px-2.5 py-1 text-sm font-semibold">
            <span aria-hidden="true" className="live-dot bg-accent h-2.5 w-2.5 rounded-full" />
            En vivo
          </span>
          <div role="group" aria-label="Orden de la galería" className="flex gap-2">
            {SORTS.map((option) => (
              <button
                key={option.value}
                type="button"
                className="chip min-h-11 px-4"
                aria-pressed={sort === option.value}
                onClick={() => changeSort(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {status === 'loading' && (
        <div className={GRID} role="status" aria-live="polite" aria-label="Cargando la galería">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="panel">
              <div className="border-ink relative aspect-square w-full overflow-hidden border-b-[3px]">
                <div className="halftone halftone-drift absolute -inset-4" />
              </div>
              <div className="space-y-2 p-3">
                <div className="bg-tone h-4 w-4/5" />
                <div className="bg-tone h-4 w-2/5" />
                <div className="h-11" />
              </div>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <div className="panel mx-auto max-w-md p-6 text-center" role="status" aria-live="polite">
          <p className="font-display text-xl">{error}</p>
          <p className="mt-1">Revisa tu conexión y vuelve a intentarlo.</p>
          <button type="button" className="btn btn-accent mt-5 min-h-11" onClick={retry}>
            Reintentar
          </button>
        </div>
      )}

      {status === 'ready' && items.length === 0 && (
        <div className="panel halftone mx-auto max-w-lg p-8 text-center">
          <p className="title text-4xl">Aún no hay objetos</p>
          <p className="bg-paper mx-auto mt-3 inline-block px-2">
            Escribe una idea y crea el primer objeto de la galería.
          </p>
          <div className="mt-6">
            <Link href="/" className="btn btn-accent inline-flex min-h-11 items-center">
              Crear el primer objeto
            </Link>
          </div>
        </div>
      )}

      {status === 'ready' && items.length > 0 && (
        <>
          <ul className={GRID}>
            {items.map((card) => (
              <GalleryCard
                key={card.id}
                card={card}
                liked={liked.has(card.id)}
                fresh={fresh.has(card.id)}
                error={errors[card.id]}
                onToggleLike={() => toggle(card.id, (delta) => bumpLikes(card.id, delta))}
              />
            ))}
          </ul>
          <div className="mt-10 flex flex-col items-center gap-3">
            {hasMore && (
              <button type="button" className="btn min-h-11" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Cargando…' : 'Cargar más'}
              </button>
            )}
            <p role="status" aria-live="polite" className="text-accent text-sm font-semibold">
              {moreError}
            </p>
          </div>
        </>
      )}
    </main>
  )
}
