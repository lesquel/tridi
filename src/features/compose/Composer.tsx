'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import StyleSwitcher from '@/features/viewer/StyleSwitcher'
import { generateModel, listMine, saveThumb, type ModelCard } from '@/lib/api'
import { ensureUser } from '@/lib/supabase'
import {
  MAX_PROMPT,
  STYLES,
  STYLE_HINTS,
  STYLE_LABELS,
  type ModelRow,
  type Style,
  type ViewerApi,
} from '@/lib/types'
import { DEMO_MODEL } from './demoModel'
import ImageInput from './ImageInput'
import MyModels from './MyModels'
import WaitingStage from './WaitingStage'

const ModelViewer = dynamic(() => import('@/features/viewer/ModelViewer'), {
  ssr: false,
  loading: () => <StageLoading />,
})

const EXAMPLES = [
  'Un robot jardinero',
  'Una lámpara de escritorio encendida',
  'Un gato astronauta',
  'Un faro en una roca',
  'Una taza de café humeante',
]

const WAIT_MESSAGES = ['Pensando la silueta', 'Eligiendo colores', 'Colocando las piezas', 'Ajustando la luz']
const MESSAGE_SECONDS = 5
const COUNTER_FROM = MAX_PROMPT - 40
const PUBLISH_RETRY_MS = 1500

// Twelve-point burst behind the "¡Listo!" mark.
const BURST_POINTS = Array.from({ length: 24 }, (_, i) => {
  const radius = i % 2 === 0 ? 48 : 34
  const angle = (Math.PI * i) / 12
  return `${(50 + radius * Math.sin(angle)).toFixed(1)},${(50 - radius * Math.cos(angle)).toFixed(1)}`
}).join(' ')

function StageLoading() {
  return (
    <div className="halftone flex h-full w-full items-center justify-center [--dot-size:10px] [--dot:#d9d9d9]">
      <span className="bg-paper px-2 font-bold">Preparando el visor…</span>
    </div>
  )
}

/** File-safe name built from the prompt, without accents. */
function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || 'objeto'
}

function toCard(row: ModelRow, thumbPath: string): ModelCard {
  return {
    id: row.id,
    user_id: row.user_id,
    prompt: row.prompt,
    style: row.style,
    part_count: row.part_count,
    thumb_path: thumbPath,
    likes: row.likes,
    created_at: row.created_at,
  }
}

export default function Composer() {
  const inputId = useId()
  const hintId = useId()
  const errorId = useId()

  const [prompt, setPrompt] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [style, setStyle] = useState<Style>('suave')
  const [working, setWorking] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<ModelRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mine, setMine] = useState<ModelCard[]>([])
  const [viewerReady, setViewerReady] = useState(false)
  const [downloading, setDownloading] = useState(false)
  // Look picked on the stage, tied to the model it was picked for. A different
  // model falls back to its own style without needing a reset effect.
  const [look, setLook] = useState<{ modelKey: string; style: Style } | null>(null)
  // Model whose arrival is being celebrated. Set once per new model, cleared when the burst ends.
  const [revealId, setRevealId] = useState<string | null>(null)

  const stageModel = result ?? DEMO_MODEL
  const stageKey = result?.id ?? 'demo'
  const viewStyle = look && look.modelKey === stageKey ? look.style : stageModel.style
  const viewModel = useMemo(() => ({ ...stageModel, style: viewStyle }), [stageModel, viewStyle])

  const inputRef = useRef<HTMLInputElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewerApi = useRef<ViewerApi | null>(null)
  const publishedIds = useRef(new Set<string>())
  // Thumbnails whose save failed, kept so a later attempt reuses the same image.
  const snapshots = useRef(new Map<string, Blob>())

  // Create the anonymous session early and load the visitor's own models.
  useEffect(() => {
    let alive = true
    ensureUser()
      .then(() => listMine())
      .then((res) => {
        if (alive && res.ok) setMine(res.data)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!working) return
    const startedAt = Date.now()
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 500)
    return () => clearInterval(timer)
  }, [working])

  const handleReady = useCallback(
    (api: ViewerApi) => {
      viewerApi.current = api
      setViewerReady(true)
      // The viewer calls this again after every look change. Only the first
      // call for a fresh model publishes, and that one is always drawn with the
      // model's own style, so the gallery thumbnail never shows a switched look.
      if (!result || publishedIds.current.has(result.id)) return
      publishedIds.current.add(result.id)
      const row = result
      // Taken once and reused by the retry, so a later look change or a
      // disposed viewer cannot alter the published thumbnail.
      let png = snapshots.current.get(row.id) ?? null
      // Saving the thumbnail is what publishes the model to the gallery.
      const attempt = async (): Promise<boolean> => {
        try {
          if (!png) {
            png = await api.snapshot()
            snapshots.current.set(row.id, png)
          }
          const saved = await saveThumb(row.id, png)
          if (!saved.ok) return false
          snapshots.current.delete(row.id)
          setMine((list) => [toCard(row, saved.data), ...list.filter((item) => item.id !== row.id)])
          return true
        } catch {
          return false
        }
      }
      void attempt().then((ok) => {
        if (ok) return
        publishedIds.current.delete(row.id)
        setTimeout(() => {
          // Another call may have taken over while this one was waiting.
          if (publishedIds.current.has(row.id)) return
          publishedIds.current.add(row.id)
          void attempt().then((retried) => {
            if (retried) return
            publishedIds.current.delete(row.id)
            setError('No se pudo publicar en la galería.')
          })
        }, PUBLISH_RETRY_MS)
      })
    },
    [result],
  )

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (working) return
    const text = prompt.trim()
    if (!text && !image) {
      setError('Escribe una idea o añade una foto para empezar.')
      inputRef.current?.focus()
      return
    }
    setError(null)
    setElapsed(0)
    setWorking(true)
    // On phones the stage sits below the composer; bring the waiting state into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      stageRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    const res = await generateModel(text, style, image)
    setWorking(false)
    if (res.ok) {
      viewerApi.current = null
      setViewerReady(false)
      setResult(res.data)
      setRevealId(res.data.id)
    } else {
      setError(res.error)
      inputRef.current?.focus()
    }
  }

  async function downloadGlb() {
    if (!viewerApi.current || !result || downloading) return
    setDownloading(true)
    try {
      const blob = await viewerApi.current.exportGLB()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${slugify(result.prompt)}.glb`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('No se pudo preparar la descarga. Intenta de nuevo.')
    } finally {
      setDownloading(false)
    }
  }

  function createAnother() {
    viewerApi.current = null
    setViewerReady(false)
    setResult(null)
    setPrompt('')
    setImage(null)
    setError(null)
    inputRef.current?.focus()
  }

  function fillExample(text: string) {
    setPrompt(text)
    setError(null)
    inputRef.current?.focus()
  }

  const remaining = MAX_PROMPT - prompt.length
  const waitMessage = WAIT_MESSAGES[Math.floor(elapsed / MESSAGE_SECONDS) % WAIT_MESSAGES.length]
  const revealing = !working && result !== null && revealId === result.id

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-5 lg:py-6">
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
        {/* Composer */}
        <section aria-labelledby="home-title" className="relative isolate min-w-0">
          <div className="tone-corner pointer-events-none absolute -top-3 right-0 -z-10 h-40 w-48" aria-hidden />
          <h1 id="home-title" className="title text-[clamp(2.75rem,9vw,4.75rem)]">
            <span className="slam">Escribe una idea.</span>{' '}
            <span className="slam slam-2 inline-block -rotate-2 bg-ink px-2 pt-1 text-paper">
              Sale un <span className="text-tone">objeto 3D</span>.
            </span>
          </h1>
          <p className="settle mt-3 max-w-[46ch] text-base font-medium sm:text-lg">
            Una frase basta. En menos de un minuto tienes una pieza que puedes girar, descargar y compartir.
          </p>

          <form onSubmit={submit} className="settle mt-5 flex flex-col gap-4" noValidate>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <label htmlFor={inputId} className="text-base font-bold">
                  Tu idea
                </label>
                <span
                  className={`text-sm font-bold tabular-nums ${remaining <= 10 ? 'text-accent' : 'text-mute'} ${
                    prompt.length >= COUNTER_FROM ? '' : 'invisible'
                  }`}
                  aria-hidden={prompt.length < COUNTER_FROM}
                >
                  {prompt.length}/{MAX_PROMPT}
                </span>
              </div>
              <input
                ref={inputRef}
                id={inputId}
                type="text"
                className="field"
                value={prompt}
                maxLength={MAX_PROMPT}
                placeholder="Un dragón bebé con alas pequeñas"
                autoComplete="off"
                enterKeyHint="go"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => {
                  setPrompt(e.target.value)
                  if (error) setError(null)
                }}
              />
              <div className="mt-2 min-h-6" aria-live="polite">
                {error && (
                  <p id={errorId} className="inline-block border-l-[6px] border-accent pl-2 text-sm font-bold text-accent">
                    {error}
                  </p>
                )}
              </div>
            </div>

            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-base font-bold">Estilo</legend>
              <div className="flex flex-wrap gap-2">
                {STYLES.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="chip"
                    aria-pressed={style === key}
                    aria-describedby={style === key ? hintId : undefined}
                    onClick={() => setStyle(key)}
                  >
                    {STYLE_LABELS[key]}
                  </button>
                ))}
              </div>
              <p id={hintId} className="mt-2 text-sm text-mute">
                {STYLE_HINTS[style]}
              </p>
            </fieldset>

            <ImageInput value={image} onChange={setImage} disabled={working} />

            <div>
              <p className="mb-1.5 text-sm font-bold">O prueba con una de estas</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => fillExample(text)}
                    className="tag min-h-11 border-2 border-ink bg-paper px-3 text-sm font-medium hover:bg-tone"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>

            <button type="submit" className="btn-accent w-full text-lg sm:w-auto sm:self-start sm:px-8" disabled={working}>
              {working ? 'Creando…' : 'Crear objeto'}
            </button>
          </form>
        </section>

        {/* Stage */}
        <section aria-label="Escenario" className="min-w-0 lg:justify-self-end lg:w-full">
          <div className="settle settle-2 mx-auto w-full max-w-[34rem] lg:max-w-[min(100%,calc(100dvh-17rem))] lg:min-w-[20rem]">
            <div
              ref={stageRef}
              className={`panel relative aspect-square w-full scroll-mt-4 overflow-hidden lg:rotate-[0.6deg] ${
                revealing ? 'impact-shake' : ''
              }`}
            >
              <ModelViewer
                key={stageKey}
                model={viewModel}
                className="h-full w-full"
                autoRotate
                onReady={handleReady}
              />

              {!result && !working && (
                <span className="pointer-events-none absolute left-3 top-3 -rotate-2 border-[3px] border-ink bg-tone px-2 py-0.5 text-sm font-bold">
                  Robot de muestra
                </span>
              )}

              {working && <WaitingStage elapsed={elapsed} message={waitMessage} />}

              {revealing && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
                  <div className="flash-wipe absolute inset-0 bg-paper" />
                  <div className="listo-burst relative h-44 w-44 sm:h-52 sm:w-52" onAnimationEnd={() => setRevealId(null)}>
                    <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible">
                      <polygon points={BURST_POINTS} fill="var(--ink)" transform="translate(3 3)" />
                      <polygon points={BURST_POINTS} fill="var(--tone)" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
                    </svg>
                    <span className="title absolute inset-0 flex items-center justify-center pt-1 text-4xl sm:text-5xl">
                      ¡Listo!
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Kept in the layout while working so the page does not jump. */}
            <StyleSwitcher
              value={viewStyle}
              onChange={(next) => setLook({ modelKey: stageKey, style: next })}
              className={`mt-4 ${working ? 'invisible' : ''}`}
            />

            {/* Fixed-height area so the page does not jump between states. */}
            <div className="mt-4 min-h-[8.5rem] sm:min-h-[6.5rem]">
              <p className="sr-only" role="status" aria-live="polite">
                {working ? `${waitMessage}…` : result ? `Listo: ${result.prompt}` : ''}
              </p>
              {result && !working ? (
                <>
                  <p className="line-clamp-2 text-base font-bold">
                    <span className="mr-1 text-accent" aria-hidden>
                      ▶
                    </span>
                    {result.prompt}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <button type="button" className="btn" onClick={downloadGlb} disabled={!viewerReady || downloading}>
                      {downloading ? 'Preparando…' : 'Descargar .glb'}
                    </button>
                    <Link href={`/m/${result.id}`} className="btn-ghost">
                      Ver página del modelo
                    </Link>
                    <button type="button" className="btn-ghost" onClick={createAnother}>
                      Crear otro
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-mute">
                  {working
                    ? 'Puedes dejar esta pestaña abierta; el objeto aparece aquí cuando esté listo.'
                    : 'Arrastra para girarlo. Tu objeto aparecerá aquí.'}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      <MyModels models={mine} />
    </div>
  )
}
