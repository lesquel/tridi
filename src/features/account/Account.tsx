'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import Link from 'next/link'
import type { User } from '@supabase/supabase-js'
import { deleteModel, listMine, publishModel, type ModelCard } from '@/lib/api'
import { requestLogin, supabase, thumbUrl } from '@/lib/supabase'

const NAME_MAX = 40
const MIN_PASSWORD = 6
const GENERIC_ERROR = 'No se pudo completar. Intenta de nuevo.'

const ALERT_CLASS = 'border-[3px] border-accent px-3 py-2 text-sm font-bold text-accent'

const DATE_FORMAT = new Intl.DateTimeFormat('es-EC', {
  dateStyle: 'long',
  timeZone: 'America/Guayaquil',
})

function providersOf(user: User): string[] {
  const fromIdentities = (user.identities ?? []).map((identity) => identity.provider)
  const fromMeta = Array.isArray(user.app_metadata?.providers) ? (user.app_metadata.providers as string[]) : []
  const main = typeof user.app_metadata?.provider === 'string' ? [user.app_metadata.provider] : []
  return [...new Set([...fromIdentities, ...fromMeta, ...main])]
}

function methodLabel(providers: string[]): string {
  const labels: string[] = []
  if (providers.includes('email')) labels.push('Correo y contraseña')
  if (providers.includes('github')) labels.push('GitHub')
  if (providers.includes('google')) labels.push('Google')
  return labels.length > 0 ? labels.join(' y ') : 'Correo y contraseña'
}

export function Account() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    const sb = supabase()
    sb.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setUser(data.session?.user ?? null)
        setReady(true)
      })
      .catch(() => {
        if (active) setReady(true)
      })
    // Keep this callback synchronous: awaiting auth calls inside it can deadlock auth-js.
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setUser(session?.user ?? null)
      setReady(true)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const signedIn = !!user && user.is_anonymous !== true

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:py-10">
      <h1 className="title text-5xl sm:text-6xl">Mi cuenta</h1>

      {!ready ? (
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Cargando tu cuenta">
          <div className="panel h-48 animate-pulse bg-tone" />
          <div className="panel h-40 animate-pulse bg-tone" />
          <div className="panel h-64 animate-pulse bg-tone" />
        </div>
      ) : !signedIn || !user ? (
        <section className="panel flex flex-col items-start gap-4 p-4 sm:p-6">
          <h2 className="title text-3xl">Aún no tienes cuenta</h2>
          <p className="max-w-prose">
            Aún no tienes cuenta. Créala para publicar en la galería, votar y conservar tus objetos en cualquier
            dispositivo.
          </p>
          <button type="button" className="btn-accent" onClick={requestLogin}>
            Crear cuenta o entrar
          </button>
        </section>
      ) : (
        <>
          <ProfilePanel user={user} onUser={setUser} />
          <SecurityPanel hasPassword={providersOf(user).includes('email')} />
          <MyObjectsPanel key={user.id} />
        </>
      )}
    </main>
  )
}

function ProfilePanel({ user, onUser }: { user: User; onUser: (user: User) => void }) {
  const stored = typeof user.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : ''
  const [name, setName] = useState(stored)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameId = useId()

  const email = user.email || (user.user_metadata?.email as string | undefined) || 'Sin correo'
  const since = user.created_at ? DATE_FORMAT.format(new Date(user.created_at)) : '—'

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setSaved(false)
    setError(null)
    try {
      const display_name = name.trim().slice(0, NAME_MAX)
      const { data, error: failure } = await supabase().auth.updateUser({ data: { display_name } })
      if (failure) {
        setError('No se pudo guardar el nombre. Intenta de nuevo.')
        return
      }
      if (data.user) onUser(data.user)
      setName(display_name)
      setSaved(true)
    } catch {
      setError(GENERIC_ERROR)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="title text-3xl">Perfil</h2>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-mute">Correo</dt>
          <dd className="break-all font-bold">{email}</dd>
        </div>
        <div>
          <dt className="text-sm text-mute">Método de acceso</dt>
          <dd className="font-bold">{methodLabel(providersOf(user))}</dd>
        </div>
        <div>
          <dt className="text-sm text-mute">Miembro desde</dt>
          <dd className="font-bold">{since}</dd>
        </div>
      </dl>

      <form className="flex flex-col gap-2 border-t-[3px] border-ink pt-4" onSubmit={onSubmit}>
        <label htmlFor={nameId} className="text-sm font-bold">
          Nombre visible
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id={nameId}
            name="display_name"
            type="text"
            autoComplete="nickname"
            maxLength={NAME_MAX}
            className="field min-h-11 w-full sm:max-w-sm"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setSaved(false)
            }}
          />
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
        <p className="text-sm text-mute">Máximo {NAME_MAX} caracteres.</p>
        {saved && (
          <p role="status" className="text-sm font-bold">
            Nombre guardado
          </p>
        )}
        {error && (
          <p role="alert" className={ALERT_CLASS}>
            {error}
          </p>
        )}
      </form>
    </section>
  )
}

function SecurityPanel({ hasPassword }: { hasPassword: boolean }) {
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ids = useId()

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setDone(false)
    if (first.length < MIN_PASSWORD) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`)
      return
    }
    if (first !== second) {
      setError('Las contraseñas no coinciden')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { error: failure } = await supabase().auth.updateUser({ password: first })
      if (failure) {
        setError(
          failure.code === 'same_password'
            ? 'La contraseña nueva debe ser distinta de la actual.'
            : failure.code === 'weak_password'
              ? `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`
              : 'No se pudo cambiar la contraseña. Intenta de nuevo.',
        )
        return
      }
      setFirst('')
      setSecond('')
      setDone(true)
    } catch {
      setError(GENERIC_ERROR)
    } finally {
      setBusy(false)
    }
  }

  async function onSignOut() {
    if (leaving) return
    setLeaving(true)
    try {
      await supabase().auth.signOut()
    } finally {
      // Full reload so a fresh anonymous session starts cleanly.
      window.location.assign('/')
    }
  }

  return (
    <section className="panel flex flex-col gap-4 p-4 sm:p-6">
      <h2 className="title text-3xl">Seguridad</h2>

      {hasPassword && (
        <form className="flex flex-col gap-3" onSubmit={onSubmit} noValidate>
          <h3 className="font-bold">Cambiar contraseña</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={`${ids}-first`} className="text-sm font-bold">
                Contraseña nueva
              </label>
              <input
                id={`${ids}-first`}
                name="new-password"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                required
                className="field min-h-11 w-full"
                value={first}
                onChange={(e) => setFirst(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={`${ids}-second`} className="text-sm font-bold">
                Repite la contraseña nueva
              </label>
              <input
                id={`${ids}-second`}
                name="new-password-repeat"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                required
                className="field min-h-11 w-full"
                value={second}
                onChange={(e) => setSecond(e.target.value)}
              />
            </div>
          </div>
          <p className="text-sm text-mute">Mínimo {MIN_PASSWORD} caracteres.</p>
          {done && (
            <p role="status" className="text-sm font-bold">
              Contraseña actualizada
            </p>
          )}
          {error && (
            <p role="alert" className={ALERT_CLASS}>
              {error}
            </p>
          )}
          <div>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Guardando…' : 'Cambiar contraseña'}
            </button>
          </div>
        </form>
      )}

      <div className={hasPassword ? 'border-t-[3px] border-ink pt-4' : undefined}>
        <button type="button" className="btn-ghost" disabled={leaving} onClick={onSignOut}>
          {leaving ? 'Saliendo…' : 'Cerrar sesión'}
        </button>
      </div>
    </section>
  )
}

function MyObjectsPanel() {
  const [items, setItems] = useState<ModelCard[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null)

  useEffect(() => {
    let active = true
    listMine()
      .then((result) => {
        if (!active) return
        if (result.ok) {
          setItems(result.data)
          setLoadError(null)
        } else {
          setLoadError(result.error)
        }
      })
      .catch(() => {
        if (active) setLoadError('No se pudieron cargar tus objetos.')
      })
    return () => {
      active = false
    }
  }, [attempt])

  function retry() {
    setLoadError(null)
    setItems(null)
    setAttempt((n) => n + 1)
  }

  async function onTogglePublish(item: ModelCard) {
    if (busyId) return
    setBusyId(item.id)
    setActionError(null)
    try {
      const result = await publishModel(item.id, !item.published)
      if (result.ok) {
        setItems((list) => list?.map((m) => (m.id === item.id ? { ...m, published: result.data } : m)) ?? list)
      } else {
        setActionError({ id: item.id, message: result.error })
      }
    } catch {
      setActionError({ id: item.id, message: GENERIC_ERROR })
    } finally {
      setBusyId(null)
    }
  }

  async function onDelete(item: ModelCard) {
    if (busyId) return
    setBusyId(item.id)
    setActionError(null)
    try {
      const result = await deleteModel(item.id)
      if (result.ok) {
        setItems((list) => list?.filter((m) => m.id !== item.id) ?? list)
        setConfirmId(null)
      } else {
        setActionError({ id: item.id, message: result.error })
      }
    } catch {
      setActionError({ id: item.id, message: GENERIC_ERROR })
    } finally {
      setBusyId(null)
    }
  }

  const total = items?.length ?? 0
  const publishedCount = items?.filter((m) => m.published).length ?? 0

  return (
    <section className="panel flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="title text-3xl">Mis objetos</h2>
        {items && items.length > 0 && (
          <p className="font-bold">
            {total} {total === 1 ? 'objeto' : 'objetos'}, {publishedCount}{' '}
            {publishedCount === 1 ? 'publicado' : 'publicados'}
          </p>
        )}
      </div>

      {loadError ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className={ALERT_CLASS}>
            {loadError}
          </p>
          <button type="button" className="btn-ghost" onClick={retry}>
            Reintentar
          </button>
        </div>
      ) : !items ? (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3" aria-busy="true" aria-label="Cargando tus objetos">
          {[0, 1, 2].map((n) => (
            <li key={n} className="aspect-square animate-pulse border-[3px] border-ink bg-tone" />
          ))}
        </ul>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p>Todavía no has creado ningún objeto.</p>
          <Link href="/" className="btn-accent">
            Crear mi primer objeto
          </Link>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {items.map((item) => {
            const src = thumbUrl(item.thumb_path)
            const busy = busyId === item.id
            const confirming = confirmId === item.id
            return (
              <li key={item.id} className="flex flex-col border-[3px] border-ink bg-paper">
                <Link href={`/m/${item.id}`} className="group flex flex-col">
                  <div className="relative aspect-square border-b-[3px] border-ink bg-tone">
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
                    <span
                      className={`absolute left-2 top-2 border-[3px] border-ink px-2 py-0.5 text-sm font-bold ${
                        item.published ? 'bg-accent text-paper' : 'bg-paper text-ink'
                      }`}
                    >
                      {item.published ? 'Publicado' : 'Privado'}
                    </span>
                  </div>
                  <p className="line-clamp-2 px-3 pt-2 font-bold group-hover:underline">{item.prompt}</p>
                </Link>

                <div className="mt-auto flex flex-col gap-2 p-3">
                  {confirming ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-sm font-bold">¿Borrar este objeto? No se puede deshacer.</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="btn-accent" disabled={busy} onClick={() => onDelete(item)}>
                          {busy ? 'Borrando…' : 'Sí, borrar'}
                        </button>
                        <button type="button" className="btn-ghost" disabled={busy} onClick={() => setConfirmId(null)}>
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={busyId !== null}
                        onClick={() => onTogglePublish(item)}
                      >
                        {busy ? 'Un momento…' : item.published ? 'Quitar' : 'Publicar'}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        disabled={busyId !== null}
                        onClick={() => {
                          setActionError(null)
                          setConfirmId(item.id)
                        }}
                      >
                        Borrar
                      </button>
                    </div>
                  )}
                  {actionError?.id === item.id && (
                    <p role="alert" className={ALERT_CLASS}>
                      {actionError.message}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
