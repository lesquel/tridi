'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import type { AuthError, Provider, User } from '@supabase/supabase-js'
import { ensureUser, supabase } from '@/lib/supabase'

type Mode = 'create' | 'signin'

const GITHUB_ENABLED = process.env.NEXT_PUBLIC_AUTH_GITHUB === '1'
const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_AUTH_GOOGLE === '1'

const GENERIC_ERROR = 'No se pudo completar. Intenta de nuevo.'
const MIN_PASSWORD = 6
const NAME_MAX = 14

/** Fixed width so the header does not shift when the session resolves. */
const TRIGGER_CLASS =
  'flex min-h-11 w-[4.75rem] items-center justify-center border-[3px] border-ink bg-paper px-1 text-base font-bold hover:bg-tone sm:w-36 sm:px-3'

function messageFor(error: AuthError, mode: Mode): string {
  const code = error.code ?? ''
  const text = error.message.toLowerCase()
  if (mode === 'create') {
    if (code === 'email_exists' || code === 'user_already_exists' || text.includes('already')) {
      return 'Ese correo ya tiene cuenta. Usa «Ya tengo cuenta».'
    }
    if (code === 'weak_password') return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`
    if (code === 'email_address_invalid' || code === 'validation_failed') return 'Revisa el correo.'
    return GENERIC_ERROR
  }
  if (code === 'invalid_credentials' || text.includes('invalid login')) {
    return 'Correo o contraseña incorrectos.'
  }
  return GENERIC_ERROR
}

function shortName(email: string): string {
  const name = email.split('@')[0] || email
  return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name
}

export default function AccountButton() {
  const [user, setUser] = useState<User | null>(null)
  const [mode, setMode] = useState<Mode>('create')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const ids = useId()

  useEffect(() => {
    let active = true
    const sb = supabase()
    sb.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user ?? null)
    })
    // Keep this callback synchronous: awaiting auth calls inside it can deadlock auth-js.
    // Back from a provider that is already linked to another account: the
    // link failed, so sign in to that existing account instead.
    const back = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`)
    if (back.get('error_code') === 'identity_already_exists') {
      window.history.replaceState(null, '', window.location.pathname)
      const provider = (sessionStorage.getItem('tridi-oauth') ?? 'github') as Provider
      void sb.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } })
    }
    const { data } = sb.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // A linked social identity may leave the top-level email empty.
  const displayEmail = user?.email || (user?.user_metadata?.email as string | undefined) || 'Mi cuenta'
  const signedIn = !!user && user.is_anonymous !== true
  const rawName = user?.user_metadata?.display_name
  const displayName = typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null

  // Other features ask for the sign-in dialog through requestLogin().
  useEffect(() => {
    if (signedIn) return
    const onLogin = () => {
      const dialog = dialogRef.current
      if (!dialog || dialog.open) return
      setError(null)
      dialog.showModal()
      emailRef.current?.focus()
    }
    window.addEventListener('tridi:login', onLogin)
    return () => window.removeEventListener('tridi:login', onLogin)
  }, [signedIn])

  function openDialog() {
    setError(null)
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
    emailRef.current?.focus()
  }

  function closeDialog() {
    dialogRef.current?.close()
  }

  function onDialogClose() {
    setError(null)
    setPassword('')
    setBusy(false)
  }

  function onDialogClick(e: MouseEvent<HTMLDialogElement>) {
    // The dialog has no padding, so a click on the element itself is the backdrop.
    if (e.target === e.currentTarget) closeDialog()
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    emailRef.current?.focus()
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const mail = email.trim()
    if (!mail || password.length < MIN_PASSWORD) {
      setError(`Escribe tu correo y una contraseña de al menos ${MIN_PASSWORD} caracteres.`)
      return
    }
    setBusy(true)
    setError(null)
    const sb = supabase()
    try {
      if (mode === 'create') {
        // Upgrade the anonymous user in place so existing objects keep their owner.
        await ensureUser()
        const { data, error: failure } = await sb.auth.updateUser({ email: mail, password })
        if (failure) {
          setError(messageFor(failure, 'create'))
          return
        }
        if (data.user) setUser(data.user)
        // The current token still carries is_anonymous; the database checks that claim.
        await sb.auth.refreshSession()
        closeDialog()
        return
      }

      const before = (await sb.auth.getSession()).data.session?.user.id ?? null
      const { data, error: failure } = await sb.auth.signInWithPassword({ email: mail, password })
      if (failure || !data.user) {
        setError(failure ? messageFor(failure, 'signin') : GENERIC_ERROR)
        return
      }
      closeDialog()
      // ensureUser() caches the user id, so a different user needs a full reload.
      if (data.user.id !== before) window.location.reload()
    } catch {
      setError(GENERIC_ERROR)
    } finally {
      setBusy(false)
    }
  }

  async function onSocial(provider: Provider) {
    if (busy) return
    setBusy(true)
    setError(null)
    const sb = supabase()
    const credentials = { provider, options: { redirectTo: window.location.origin } }
    try {
      const { data } = await sb.auth.getSession()
      sessionStorage.setItem('tridi-oauth', provider)
      if (data.session?.user.is_anonymous) {
        // Linking keeps the objects of the anonymous user; it redirects on success.
        const linked = await sb.auth.linkIdentity(credentials)
        if (!linked.error) return
      }
      const { error: failure } = await sb.auth.signInWithOAuth(credentials)
      if (failure) {
        setError(GENERIC_ERROR)
        setBusy(false)
      }
    } catch {
      setError(GENERIC_ERROR)
      setBusy(false)
    }
  }

  async function onSignOut() {
    setBusy(true)
    try {
      await supabase().auth.signOut()
    } finally {
      // Full reload so a fresh anonymous session starts cleanly.
      window.location.assign('/')
    }
  }

  const emailId = `${ids}-email`
  const passwordId = `${ids}-password`
  const titleId = `${ids}-title`
  const menuId = `${ids}-menu`

  return (
    <div ref={menuRef} className="relative shrink-0">
      {signedIn ? (
        <button
          type="button"
          className={TRIGGER_CLASS}
          aria-expanded={menuOpen}
          aria-controls={menuId}
          aria-label={`Cuenta de ${displayEmail}`}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="truncate">{shortName(displayName ?? displayEmail)}</span>
        </button>
      ) : (
        <button type="button" className={TRIGGER_CLASS} aria-haspopup="dialog" onClick={openDialog}>
          Entrar
        </button>
      )}

      {signedIn && menuOpen && (
        <div id={menuId} className="panel absolute right-0 top-full z-40 mt-2 w-64 max-w-[calc(100vw-2rem)] p-3">
          <p className="text-sm text-mute">Tu cuenta</p>
          <p className="mb-3 break-all font-bold">{displayEmail}</p>
          <a href="/cuenta" className="btn-ghost mb-2 w-full" onClick={() => setMenuOpen(false)}>
            Mi cuenta
          </a>
          <button type="button" className="btn-ghost w-full" disabled={busy} onClick={onSignOut}>
            {busy ? 'Saliendo…' : 'Salir'}
          </button>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={onDialogClose}
        onClick={onDialogClick}
        className="panel m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-y-auto p-0 text-ink backdrop:bg-ink/60"
      >
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="title text-3xl">
              Tu cuenta
            </h2>
            <button
              type="button"
              className="flex size-11 shrink-0 items-center justify-center border-[3px] border-ink text-xl font-bold hover:bg-tone"
              aria-label="Cerrar"
              onClick={closeDialog}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de acceso">
            <button type="button" className="chip" aria-pressed={mode === 'create'} onClick={() => switchMode('create')}>
              Crear cuenta
            </button>
            <button type="button" className="chip" aria-pressed={mode === 'signin'} onClick={() => switchMode('signin')}>
              Ya tengo cuenta
            </button>
          </div>

          <form className="flex flex-col gap-3" onSubmit={onSubmit} noValidate>
            <div className="flex flex-col gap-1">
              <label htmlFor={emailId} className="text-sm font-bold">
                Correo
              </label>
              <input
                ref={emailRef}
                id={emailId}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                className="field min-h-11 w-full"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={passwordId} className="text-sm font-bold">
                Contraseña
              </label>
              <input
                id={passwordId}
                name="password"
                type="password"
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                minLength={MIN_PASSWORD}
                required
                aria-describedby={mode === 'create' ? `${passwordId}-hint` : undefined}
                className="field min-h-11 w-full"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === 'create' && (
                <p id={`${passwordId}-hint`} className="text-sm text-mute">
                  Mínimo {MIN_PASSWORD} caracteres.
                </p>
              )}
            </div>

            {error && (
              <p role="alert" className="border-[3px] border-accent px-3 py-2 text-sm font-bold text-accent">
                {error}
              </p>
            )}

            <button type="submit" className="btn-accent w-full" disabled={busy}>
              {busy ? 'Un momento…' : mode === 'create' ? 'Crear cuenta' : 'Entrar'}
            </button>
          </form>

          {mode === 'create' && <p className="text-sm">Tus objetos creados hasta ahora se quedan en tu cuenta.</p>}

          {(GITHUB_ENABLED || GOOGLE_ENABLED) && (
            <div className="flex flex-col gap-3 border-t-[3px] border-ink pt-4">
              {GITHUB_ENABLED && (
                <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => onSocial('github')}>
                  Continuar con GitHub
                </button>
              )}
              {GOOGLE_ENABLED && (
                <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => onSocial('google')}>
                  Continuar con Google
                </button>
              )}
            </div>
          )}
        </div>
      </dialog>
    </div>
  )
}
