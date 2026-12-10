import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

/** Browser Supabase client (singleton). */
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: true, autoRefreshToken: true } },
    )
  }
  return client
}

let pending: Promise<string> | null = null

/**
 * Returns the current user id, signing in anonymously the first time.
 * Every visitor gets their own account without a form.
 */
export function ensureUser(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const sb = supabase()
      const { data } = await sb.auth.getSession()
      if (data.session) return data.session.user.id
      const { data: created, error } = await sb.auth.signInAnonymously()
      if (error || !created.user) {
        pending = null
        throw new Error('No se pudo iniciar la sesión. Recarga la página.')
      }
      return created.user.id
    })()
  }
  return pending
}

export const THUMBS_BUCKET = 'thumbs'

/** Public URL of a thumbnail stored in the thumbs bucket. */
export function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return supabase().storage.from(THUMBS_BUCKET).getPublicUrl(path).data.publicUrl
}

/** True while the visitor has no account (anonymous session or none). */
export async function isAnonymous(): Promise<boolean> {
  const { data } = await supabase().auth.getSession()
  return !data.session || data.session.user.is_anonymous === true
}

/** Asks the header's account button to open the sign-in dialog. */
export function requestLogin(): void {
  window.dispatchEvent(new CustomEvent('tridi:login'))
}
