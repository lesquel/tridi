'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import AnimationPicker from '@/features/viewer/AnimationPicker'
import StyleSwitcher from '@/features/viewer/StyleSwitcher'
import { generateModel, listMine, publishModel, saveThumb, type ModelCard } from '@/lib/api'
import { ensureUser, requestLogin } from '@/lib/supabase'
import {
  MAX_PROMPT,
  STYLES,
  STYLE_HINTS,
  STYLE_LABELS,
  type Animation,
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
const THUMB_RETRY_MS = 1500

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
    description: row.description ?? null,
    published: row.published ?? false,
    style: row.style,
    part_count: row.part_count,
    thumb_path: thumbPath,
    likes: row.likes,
    created_at: row.created_at,
  }
}

export default function Composer() {
  const formId = useId()
  const inputId = useId()
  const errorId = useId()

  const [prompt, setPrompt] = useState('')
  const [image, setImage] = useState<string | null>(null)
  // The photo only travels with the request while the Foto tab is open.
  const [mode, setMode] = useState<'texto' | 'foto'>('texto')
  const [animation, setAnimation] = useState<Animation>('ninguna')
  // Gallery state chosen here, tied to the model it was chosen for.
  const [shared, setShared] = useState<{ modelId: string; on: boolean } | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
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

  const inputRef = useRef<HTMLTextAreaElement>(null)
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
      // call for a fresh model saves the thumbnail, and that one is always drawn
      // with the model's own style, so it never shows a switched look.
      if (!result || publishedIds.current.has(result.id)) return
      publishedIds.current.add(result.id)
      const row = result
      // Taken once and reused by the retry, so a later look change or a
      // disposed viewer cannot alter the saved thumbnail.
      let png = snapshots.current.get(row.id) ?? null
      // Saving the thumbnail lists the model under "Tus objetos". Publishing is a separate choice.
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
            setError('No se pudo guardar la miniatura.')
          })
        }, THUMB_RETRY_MS)
      })
    },
    [result],
  )

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (working) return
    const text = prompt.trim()
    const photo = mode === 'foto' ? image : null
    if (!text && !photo) {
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
    const res = await generateModel(text, style, photo)
    setWorking(false)
    if (res.ok) {
      viewerApi.current = null
      setViewerReady(false)
      setAnimation('ninguna')
      setNotice(null)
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

  async function setPublished(next: boolean) {
    if (!result || publishing) return
    const modelId = result.id
    setPublishing(true)
    setNotice(null)
    try {
      const res = await publishModel(modelId, next)
      if (res.ok) {
        setShared({ modelId, on: res.data })
      } else if (res.needsAccount) {
        setNotice('Crea una cuenta para publicar en la galería.')
        requestLogin()
      } else {
        setNotice(res.error)
      }
    } catch {
      setNotice('No se pudo cambiar la publicación.')
    } finally {
      setPublishing(false)
    }
  }

  function createAnother() {
    viewerApi.current = null
    setViewerReady(false)
    setResult(null)
    setAnimation('ninguna')
    setNotice(null)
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
  const isPublished = result ? (shared && shared.modelId === result.id ? shared.on : result.published === true) : false
  const idle = !result || working
  const submitLabel = working ? 'Creando…' : 'Crear objeto'
  const revealing = !working && result !== null && revealId === result.id

  return (
    <div className="flex w-full min-w-0 flex-col lg:grid lg:h-[calc(100dvh-7rem)] lg:min-h-[35rem] lg:grid-cols-[340px_minmax(0,1fr)_200px] lg:overflow-hidden xl:grid-cols-[360px_minmax(0,1fr)_220px]">
      {/* Create panel */}
      <section
        aria-labelledby="home-title"
        className="order-2 flex min-h-0 min-w-0 flex-col border-ink max-lg:border-t-[3px] lg:order-none lg:border-r-[3px]"
      >
        <form id={formId} onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="studio-scroll flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 lg:overflow-y-auto">
            <div className="flex items-center gap-3">
              <span className="title bg-ink px-2 pb-0.5 pt-1.5 text-xl text-paper">Crear</span>
              <h1 id="home-title" className="title slam text-[1.75rem]">
                De idea a <span className="bg-tone px-1">objeto 3D</span>
              </h1>
            </div>

            <div role="group" aria-label="Punto de partida" className="grid grid-cols-2">
              <button type="button" className="seg" aria-pressed={mode === 'texto'} onClick={() => setMode('texto')}>
                Texto
              </button>
              <button type="button" className="seg -ml-[3px]" aria-pressed={mode === 'foto'} onClick={() => setMode('foto')}>
                Foto
              </button>
            </div>

            {mode === 'foto' && <ImageInput value={image} onChange={setImage} disabled={working} />}

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <label htmlFor={inputId} className="text-base font-bold">
                  {mode === 'foto' ? 'Detalle (opcional)' : 'Tu idea'}
                </label>
                <span className={`text-sm font-bold tabular-nums ${remaining <= 10 ? 'text-accent' : 'text-mute'}`}>
                  {prompt.length}/{MAX_PROMPT}
                </span>
              </div>
              <textarea
                ref={inputRef}
                id={inputId}
                rows={3}
                className="field block resize-none leading-snug"
                value={prompt}
                maxLength={MAX_PROMPT}
                placeholder={mode === 'foto' ? 'Hazlo más redondo y de color azul' : 'Un dragón bebé con alas pequeñas'}
                autoComplete="off"
                enterKeyHint="go"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(e) => {
                  setPrompt(e.target.value)
                  if (error) setError(null)
                }}
                onKeyDown={(e) => {
                  // Enter sends, Shift+Enter adds a line.
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                  e.preventDefault()
                  void submit()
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
              <div className="grid grid-cols-3 gap-2">
                {STYLES.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="style-tile"
                    aria-pressed={style === key}
                    onClick={() => setStyle(key)}
                  >
                    <span className="text-sm font-bold leading-tight">{STYLE_LABELS[key]}</span>
                    <span className="style-tile-hint">{STYLE_HINTS[key]}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="min-w-0">
              <p className="mb-1.5 text-sm font-bold">O prueba con una de estas</p>
              <div className="studio-scroll -mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
                {EXAMPLES.map((text) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => fillExample(text)}
                    className="tag min-h-11 shrink-0 whitespace-nowrap border-2 border-ink bg-paper px-3 text-sm font-medium hover:bg-tone"
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="hidden border-t-[3px] border-ink bg-paper p-3 pr-4 lg:block">
            <button type="submit" className="btn-accent w-full text-lg" disabled={working}>
              {submitLabel}
            </button>
          </div>
        </form>
      </section>

      {/* Viewport and toolbar */}
      <section aria-label="Escenario" className="order-1 flex min-h-0 min-w-0 flex-col gap-3 p-3 pb-4 pr-4 lg:order-none lg:p-4 lg:pr-5">
        <div
          ref={stageRef}
          className={`panel halftone relative mx-auto aspect-square w-full max-w-[34rem] scroll-mt-4 overflow-hidden [--dot-size:10px] [--dot:#dedede] lg:aspect-auto lg:min-h-0 lg:max-w-none lg:flex-1 ${
            revealing ? 'impact-shake' : ''
          }`}
        >
          <div className="absolute inset-2 overflow-hidden border-[3px] border-ink bg-paper sm:inset-3">
            <ModelViewer
              key={stageKey}
              model={viewModel}
              animation={animation}
              className="h-full w-full"
              autoRotate
              onReady={handleReady}
            />
          </div>

          {!working && (
            <div className="pointer-events-none absolute left-4 top-4 flex max-w-[min(75%,26rem)] flex-col items-start gap-1.5 sm:left-6 sm:top-6">
              <span className="line-clamp-2 -rotate-1 border-[3px] border-ink bg-tone px-2 py-0.5 text-sm font-bold">
                {result ? result.prompt : 'Robot de muestra'}
              </span>
              {result?.description && (
                <p className="line-clamp-2 border-2 border-ink bg-paper px-2 py-1 text-xs font-medium leading-snug">
                  {result.description}
                </p>
              )}
            </div>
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

        {/* Always rendered with the same controls, so the stage never jumps between states. */}
        <div className="mx-auto flex w-full max-w-[34rem] shrink-0 flex-col gap-2.5 border-[3px] border-ink bg-paper p-3 shadow-[4px_4px_0_var(--ink)] lg:max-w-none">
          <p className="sr-only" role="status" aria-live="polite">
            {working ? `${waitMessage}…` : result ? `Listo: ${result.prompt}` : ''}
          </p>

          <div inert={working} className={`flex flex-col gap-2.5 xl:flex-row xl:flex-wrap xl:gap-x-6 ${working ? 'opacity-40' : ''}`}>
            <StyleSwitcher value={viewStyle} onChange={(next) => setLook({ modelKey: stageKey, style: next })} />
            <AnimationPicker value={animation} onChange={setAnimation} />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t-2 border-dashed border-ink pt-2.5">
            <button type="button" className="btn tool" onClick={downloadGlb} disabled={idle || !viewerReady || downloading}>
              {downloading ? 'Preparando…' : 'Descargar .glb'}
            </button>
            {result && !working ? (
              <Link href={`/m/${result.id}`} className="btn-ghost tool">
                Ver página
              </Link>
            ) : (
              <span className="btn-ghost tool" aria-disabled="true">
                Ver página
              </span>
            )}
            {isPublished && !idle ? (
              <span className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-[3px] border-ink bg-tone px-3 text-sm font-bold">
                Publicado
                <Link href="/galeria" className="underline decoration-2 underline-offset-2 hover:text-accent">
                  Ver en la galería
                </Link>
                <button
                  type="button"
                  className="min-h-11 underline decoration-2 underline-offset-2 hover:text-accent disabled:text-mute"
                  onClick={() => setPublished(false)}
                  disabled={publishing}
                >
                  Quitar
                </button>
              </span>
            ) : (
              <button type="button" className="btn-ghost tool" onClick={() => setPublished(true)} disabled={idle || publishing}>
                {publishing ? 'Publicando…' : 'Publicar en la galería'}
              </button>
            )}
            <button type="button" className="btn-ghost tool" onClick={createAnother} disabled={idle}>
              Crear otro
            </button>
          </div>

          <p className="min-h-5 text-sm text-mute" aria-live="polite">
            {working ? (
              'Puedes dejar esta pestaña abierta; el objeto aparece aquí cuando esté listo.'
            ) : notice ? (
              <span className="border-l-[6px] border-accent pl-2 font-bold text-accent">{notice}</span>
            ) : result ? (
              'Arrastra para girarlo. Cambia el estilo o la animación sin volver a crearlo.'
            ) : (
              'Arrastra para girarlo. Tu objeto aparecerá aquí.'
            )}
          </p>
        </div>
      </section>

      <MyModels models={mine} />

      {/* Phones and tablets: the create button stays on screen while the page scrolls. */}
      <div className="sticky bottom-0 z-20 order-4 border-t-[3px] border-ink bg-paper p-3 pr-4 lg:hidden">
        <button type="submit" form={formId} className="btn-accent w-full text-lg" disabled={working}>
          {submitLabel}
        </button>
      </div>
    </div>
  )
}
