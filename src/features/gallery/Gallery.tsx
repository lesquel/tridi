'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { listModels, PAGE_SIZE, watchModels, type ModelCard } from '@/lib/api'
import { STYLE_LABELS, STYLES, type Style } from '@/lib/types'
import { GalleryCard } from './GalleryCard'
import { useLikes } from './useLikes'

type Sort = 'new' | 'top'
type Status = 'loading' | 'ready' | 'error'

const SORTS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Recientes' },
  { value: 'top', label: 'Más votados' },
]
const SEARCH_DEBOUNCE_MS = 300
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

  // `search` is what the field shows; `query` is the debounced text sent to the API.
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [style, setStyle] = useState<Style | null>(null)
  // False until the URL query was read, so the first request already has the filters.
  const [hydrated, setHydrated] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)

  const sortRef = useRef(sort)
  const queryRef = useRef(query)
  const styleRef = useRef(style)
  const idsRef = useRef(new Set<string>())
  useEffect(() => {
    sortRef.current = sort
    queryRef.current = query
    styleRef.current = style
  }, [sort, query, style])

  // Read the shared link once (?q=&estilo=&orden=).
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams(window.location.search)
      const q = (params.get('q') ?? '').trim().slice(0, 60)
      const estilo = params.get('estilo')
      setSearch(q)
      setQuery(q)
      if (estilo && (STYLES as readonly string[]).includes(estilo)) setStyle(estilo as Style)
      if (params.get('orden') === 'top') setSort('top')
      setHydrated(true)
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  // Mirror the controls in the URL without adding history entries.
  useEffect(() => {
    if (!hydrated) return
    const params = new URLSearchParams(window.location.search)
    const put = (key: string, value: string | null) => (value ? params.set(key, value) : params.delete(key))
    put('q', query)
    put('estilo', style)
    put('orden', sort === 'top' ? 'top' : null)
    const text = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${text ? `?${text}` : ''}`)
  }, [hydrated, query, style, sort])

  const resetList = useCallback(() => {
    setStatus('loading')
    setItems([])
    setHasMore(false)
    setMoreError('')
    setFresh(new Set())
  }, [])

  // Debounced search: the list reloads from page 0 once typing pauses.
  useEffect(() => {
    const next = search.trim()
    if (!hydrated || next === query) return
    const timer = setTimeout(() => {
      resetList()
      setQuery(next)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search, query, hydrated, resetList])

  // "/" focuses the search field from anywhere outside a text control.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      event.preventDefault()
      searchInput.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    idsRef.current = new Set(items.map((item) => item.id))
  }, [items])

  // First page of the current sort and filters. Loading state is set by the handlers.
  useEffect(() => {
    if (!hydrated) return
    let alive = true
    listModels(0, sort, { q: query, style })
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
  }, [sort, query, style, attempt, hydrated])

  // Live feed: new models, like counts and deletions.
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const unsubscribe = watchModels((row, event) => {
      if (event === 'DELETE') {
        setItems((prev) => prev.filter((item) => item.id !== row.id))
        return
      }
      const known = idsRef.current.has(row.id)
      if (known && row.published === false) {
        // Taken back from the gallery by its owner.
        idsRef.current.delete(row.id)
        setItems((prev) => prev.filter((item) => item.id !== row.id))
        return
      }
      if (known) {
        setItems((prev) => prev.map((item) => (item.id === row.id ? { ...item, ...row } : item)))
        return
      }
      // An update for a row outside the loaded pages (a like on an old model)
      // is not a new model: only recently created ones enter the list.
      if (!row.published || !row.thumb_path || sortRef.current !== 'new') return
      if (queryRef.current || (styleRef.current && styleRef.current !== row.style)) return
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
    resetList()
    setSort(next)
  }

  const changeStyle = (next: Style | null) => {
    if (next === style) return
    resetList()
    setStyle(next)
  }

  const clearSearch = () => {
    setSearch('')
    if (query) {
      resetList()
      setQuery('')
    }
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
    const requestedQuery = query
    const requestedStyle = style
    const nextPage = page + 1
    try {
      const res = await listModels(nextPage, requestedSort, { q: requestedQuery, style: requestedStyle })
      if (
        sortRef.current !== requestedSort ||
        queryRef.current !== requestedQuery ||
        styleRef.current !== requestedStyle
      )
        return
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
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="title text-5xl sm:text-6xl">Galería</h1>
          <p className="mt-2 max-w-prose">Objetos creados por los visitantes. Aparecen aquí al instante.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="border-ink bg-paper inline-flex items-center gap-2 border-[3px] px-2.5 py-1 text-sm font-semibold">
            <span aria-hidden="true" className="live-dot bg-accent h-2.5 w-2.5 rounded-full" />
            En vivo
          </span>
        </div>
      </header>

      <div className="panel mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 p-3">
        <div role="search" className="relative min-w-0 flex-1 basis-56">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          >
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m15.5 15.5 5 5" />
          </svg>
          <input
            ref={searchInput}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            maxLength={60}
            className="field"
            // Inline: the unlayered `.field` padding wins over Tailwind utilities.
            style={{ paddingLeft: '2.5rem', paddingRight: '2.75rem' }}
            placeholder="Buscar objetos"
            aria-label="Buscar objetos"
            aria-keyshortcuts="/"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && search) {
                event.preventDefault()
                clearSearch()
              }
            }}
          />
          {search && (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              title="Borrar búsqueda"
              className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center"
              onClick={() => {
                clearSearch()
                searchInput.current?.focus()
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
        <div role="group" aria-label="Orden de la galería" className="flex flex-wrap gap-2">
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
        <div role="group" aria-label="Filtrar por estilo" className="flex basis-full flex-wrap gap-2">
          <button type="button" className="chip min-h-11 px-4" aria-pressed={style === null} onClick={() => changeStyle(null)}>
            Todos
          </button>
          {STYLES.map((option) => (
            <button
              key={option}
              type="button"
              className="chip min-h-11 px-4"
              aria-pressed={style === option}
              onClick={() => changeStyle(option)}
            >
              {STYLE_LABELS[option]}
            </button>
          ))}
        </div>
      </div>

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

      {status === 'ready' && items.length === 0 && query && (
        <div className="panel mx-auto max-w-lg p-8 text-center" role="status" aria-live="polite">
          <p className="font-display text-2xl break-words">Sin resultados para «{query}»</p>
          <button type="button" className="btn btn-accent mt-5 min-h-11" onClick={clearSearch}>
            Borrar búsqueda
          </button>
        </div>
      )}

      {status === 'ready' && items.length === 0 && !query && style && (
        <div className="panel mx-auto max-w-lg p-8 text-center" role="status" aria-live="polite">
          <p className="font-display text-2xl">Aún no hay objetos con el estilo {STYLE_LABELS[style]}</p>
          <button type="button" className="btn btn-accent mt-5 min-h-11" onClick={() => changeStyle(null)}>
            Ver todos
          </button>
        </div>
      )}

      {status === 'ready' && items.length === 0 && !query && !style && (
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
