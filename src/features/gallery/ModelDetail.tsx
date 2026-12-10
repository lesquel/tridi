'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import AnimationPicker from '@/features/viewer/AnimationPicker'
import StyleSwitcher from '@/features/viewer/StyleSwitcher'
import { deleteModel, getModel, publishModel, watchModels } from '@/lib/api'
import { useLang, useMessages, type Lang } from '@/lib/i18n'
import { ensureUser, requestLogin } from '@/lib/supabase'
import {
  type Animation,
  type ModelData,
  type ModelRow,
  type Style,
  type ViewerApi,
} from '@/lib/types'
import { LikeButton } from './LikeButton'
import { messages } from './messages'
import { useLikes } from './useLikes'

function ViewerLoading() {
  const t = useMessages(messages)
  return (
    <div className="halftone bg-tone flex h-full w-full items-center justify-center">
      <span className="bg-paper border-ink border-[3px] px-3 py-1 font-semibold">{t.loadingViewer}</span>
    </div>
  )
}

const ModelViewer = dynamic(() => import('@/features/viewer/ModelViewer'), {
  ssr: false,
  loading: () => <ViewerLoading />,
})

const dateFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
  })
const DATE_FORMATS: Record<Lang, Intl.DateTimeFormat> = {
  es: dateFormat(messages.es.dateLocale),
  en: dateFormat(messages.en.dateLocale),
}

function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return slug || 'modelo'
}

type State = { status: 'loading' } | { status: 'missing'; error: string } | { status: 'ready'; model: ModelRow }

export function ModelDetail() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [userId, setUserId] = useState<string | null>(null)
  const [viewerReady, setViewerReady] = useState(false)
  const [message, setMessage] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const viewer = useRef<ViewerApi | null>(null)
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { liked, errors, toggle } = useLikes()
  const lang = useLang()
  const t = useMessages(messages)
  // Latest dictionary for callbacks that must not re-run when the language changes.
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  // Look picked on the stage, tied to the model it was picked for. A different
  // model falls back to its own style without needing a reset effect.
  const [look, setLook] = useState<{ modelId: string; style: Style } | null>(null)
  // Same idea for the motion preset: it resets when the model id changes.
  const [motion, setMotion] = useState<{ modelId: string; animation: Animation } | null>(null)
  const [publishing, setPublishing] = useState(false)

  const loaded = state.status === 'ready' ? state.model : null
  const loadedId = loaded?.id
  const ownStyle = loaded?.style
  const parts = loaded?.parts
  const scene = loaded?.scene
  const viewStyle = look && look.modelId === loadedId ? look.style : ownStyle
  // Built from the stable pieces so a like update does not rebuild the scene.
  const viewModel = useMemo<ModelData | null>(
    () => (viewStyle && parts && scene ? { style: viewStyle, parts, scene } : null),
    [viewStyle, parts, scene],
  )

  useEffect(() => {
    let alive = true
    getModel(id)
      .then((res) => {
        if (!alive) return
        setState(res.ok ? { status: 'ready', model: res.data } : { status: 'missing', error: res.error })
      })
      .catch(() => {
        if (alive) setState({ status: 'missing', error: tRef.current.loadModelError })
      })
    ensureUser()
      .then((uid) => {
        if (alive) setUserId(uid)
      })
      .catch(() => {})
    // Keep the like count live and react if the model is deleted elsewhere.
    const unsubscribe = watchModels((row, event) => {
      if (row.id !== id) return
      if (event === 'DELETE') {
        setState({ status: 'missing', error: tRef.current.modelDeleted })
        return
      }
      setState((prev) => (prev.status === 'ready' ? { status: 'ready', model: { ...prev.model, likes: row.likes, published: row.published ?? prev.model.published } } : prev))
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [id])

  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current)
    },
    [],
  )

  const flash = (text: string) => {
    setMessage(text)
    if (messageTimer.current) clearTimeout(messageTimer.current)
    messageTimer.current = setTimeout(() => setMessage(''), 4000)
  }

  if (state.status === 'loading') {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div
          className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10"
          role="status"
          aria-live="polite"
          aria-label={t.loadingModel}
        >
          <div className="panel halftone bg-tone aspect-square w-full motion-safe:animate-pulse lg:aspect-[4/3]" />
          <div className="space-y-4">
            <div className="bg-tone h-10 w-full" />
            <div className="bg-tone h-10 w-2/3" />
            <div className="bg-tone h-5 w-1/2" />
            <div className="bg-tone h-11 w-40" />
          </div>
        </div>
      </main>
    )
  }

  if (state.status === 'missing') {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
        <div className="panel halftone mx-auto max-w-md p-8 text-center" role="status" aria-live="polite">
          <p className="title text-4xl">{state.error}</p>
          <div className="mt-6">
            <Link href="/galeria" className="btn btn-accent inline-flex min-h-11 items-center">
              {t.goToGallery}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const model = state.model
  const isOwner = userId !== null && userId === model.user_id

  const bumpLikes = (delta: number) =>
    setState((prev) =>
      prev.status === 'ready'
        ? { status: 'ready', model: { ...prev.model, likes: Math.max(0, prev.model.likes + delta) } }
        : prev,
    )

  const download = async () => {
    if (!viewer.current || downloading) return
    setDownloading(true)
    try {
      const blob = await viewer.current.exportGLB()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${slugify(model.prompt)}.glb`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      flash(t.downloadReady)
    } catch {
      flash(t.exportError)
    } finally {
      setDownloading(false)
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      flash(t.linkCopied)
    } catch {
      flash(t.copyError)
    }
  }

  const togglePublished = async () => {
    if (publishing) return
    setPublishing(true)
    const next = !model.published
    try {
      const res = await publishModel(model.id, next)
      if (res.ok) {
        setState((prev) =>
          prev.status === 'ready' ? { status: 'ready', model: { ...prev.model, published: res.data } } : prev,
        )
        flash(res.data ? t.published : t.unpublished)
      } else if (res.needsAccount) {
        flash(t.needAccountToPublish)
        requestLogin()
      } else {
        flash(res.error)
      }
    } catch {
      flash(t.publishError)
    } finally {
      setPublishing(false)
    }
  }

  const animation: Animation = motion && motion.modelId === model.id ? motion.animation : 'ninguna'

  const remove = async () => {
    setDeleting(true)
    let error = t.deleteError
    try {
      const res = await deleteModel(model.id)
      if (res.ok) {
        router.push('/galeria')
        return
      }
      error = res.error
    } catch {}
    setDeleting(false)
    setConfirming(false)
    flash(error)
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
        <div className="min-w-0">
          <div className="panel aspect-square w-full overflow-hidden lg:aspect-[4/3]">
            <ModelViewer
              model={viewModel ?? model}
              className="h-full w-full"
              autoRotate
              animation={animation}
              onReady={(api) => {
                viewer.current = api
                setViewerReady(true)
              }}
            />
          </div>
          <StyleSwitcher
            value={viewStyle ?? model.style}
            onChange={(next) => setLook({ modelId: model.id, style: next })}
            className="mt-4"
          />
          <AnimationPicker
            value={animation}
            onChange={(next) => setMotion({ modelId: model.id, animation: next })}
            className="mt-4"
          />
        </div>

        <div className="min-w-0">
          <h1 className="title break-words text-4xl sm:text-5xl">{model.prompt}</h1>
          {model.description && <p className="text-mute mt-3 max-w-prose break-words">{model.description}</p>}
          <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
            <div className="flex gap-2">
              <dt className="text-mute">{t.style}</dt>
              <dd className="font-semibold">{t.styleLabels[model.style] ?? model.style}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="sr-only">{t.size}</dt>
              <dd className="font-semibold">{t.pieces(model.part_count)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-mute">{t.createdOn}</dt>
              <dd>
                <time dateTime={model.created_at}>{DATE_FORMATS[lang].format(new Date(model.created_at))}</time>
              </dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <LikeButton
              liked={liked.has(model.id)}
              count={model.likes}
              onToggle={() => toggle(model.id, bumpLikes)}
            />
            <button type="button" className="btn min-h-11" onClick={download} disabled={!viewerReady || downloading}>
              {downloading ? t.exporting : t.download}
            </button>
            <button type="button" className="btn btn-ghost min-h-11" onClick={copyLink}>
              {t.copyLink}
            </button>
          </div>

          <p role="status" aria-live="polite" className="mt-3 min-h-6 text-sm font-semibold">
            {errors[model.id] ?? message}
          </p>

          {isOwner && (
            <div className="panel mt-2 flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="min-w-0 font-semibold">
                {model.published ? t.published : t.privateNote}
              </p>
              <button
                type="button"
                className={`btn min-h-11 ${model.published ? 'btn-ghost' : 'btn-accent'}`}
                onClick={togglePublished}
                disabled={publishing}
              >
                {publishing ? t.saving : model.published ? t.unpublish : t.publish}
              </button>
            </div>
          )}

          <div className="border-ink mt-4 flex flex-wrap items-center gap-3 border-t-[3px] pt-5">
            <Link href="/crear" className="btn btn-accent inline-flex min-h-11 items-center">
              {t.createMine}
            </Link>
            {isOwner && !confirming && (
              <button type="button" className="btn btn-ghost min-h-11" onClick={() => setConfirming(true)}>
                {t.delete}
              </button>
            )}
          </div>

          {isOwner && confirming && (
            <div className="panel mt-5 p-4">
              <p className="font-semibold">{t.confirmDelete}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <button type="button" className="btn btn-accent min-h-11" onClick={remove} disabled={deleting}>
                  {deleting ? t.deleting : t.deleteObject}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost min-h-11"
                  onClick={() => setConfirming(false)}
                  disabled={deleting}
                >
                  {t.keep}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
