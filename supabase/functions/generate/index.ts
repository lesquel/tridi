// Edge Function `generate`: turns a visitor's text into a 3D model made of
// primitives, stores it in public.models and returns the inserted row.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import { buildSystemPrompt, buildUserPrompt } from './prompts.ts'
import { extractJson, pickProvider } from './providers.ts'
import { HOURLY_LIMIT, IMAGE_ONLY_PROMPT, MAX_IMAGE_CHARS, MAX_PROMPT, MIN_PARTS, STYLES } from './types.ts'
import type { Style } from './types.ts'
import { clean } from './validate.ts'

const LLM_TIMEOUT_MS = 110_000
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Whole-word blocklist, matched on lowercase text without accents.
const BLOCKED =
  /\b(pene|penes|verga|vergas|polla|pija|vagina|vulva|tetas?|pezon(es)?|culo|sexo|sexual|porno|pornografia|desnud[oa]s?|masturb\w*|orgasmo|semen|puta|putas|puto|putos|mierda|violacion|violar|nazi|hitler|esvastica|suicid\w*|decapit\w*|penis|dick|cock|pussy|boobs?|tits?|nude|naked|porn|sex|fuck\w*|shit|rape|swastika|cum)\b/

const ERRORS = {
  auth: 'Inicia sesión de nuevo recargando la página.',
  input: 'Escribe un texto de hasta 200 caracteres.',
  image: 'La imagen no es válida. Usa una foto JPG o PNG.',
  limit: 'Llegaste al límite de 20 modelos por hora.',
  incomplete: 'El modelo devolvió una figura incompleta. Intenta de nuevo.',
  generic: 'No se pudo generar el modelo. Intenta de nuevo.',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function fail(message: string, status: number): Response {
  return json({ error: message }, status)
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`${name} is not set`)
  return value
}

function isStyle(value: unknown): value is Style {
  return typeof value === 'string' && (STYLES as readonly string[]).includes(value)
}

async function handle(req: Request): Promise<Response> {
  const url = requireEnv('SUPABASE_URL')
  const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

  // 1. Who is asking.
  const authorization = req.headers.get('Authorization')
  if (!authorization) return fail(ERRORS.auth, 401)
  const asVisitor = createClient(url, requireEnv('SUPABASE_ANON_KEY'), {
    ...noSession,
    global: { headers: { Authorization: authorization } },
  })
  const { data: auth, error: authError } = await asVisitor.auth.getUser()
  const user = auth?.user
  if (authError || !user) return fail(ERRORS.auth, 401)

  // 2. Input.
  const body = await req.json().catch(() => null)
  // Control characters (NUL included) become spaces before the length check.
  const rawPrompt: string =
    typeof body?.prompt === 'string'
      ? body.prompt
          .replace(/[\u0000-\u001f\u007f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''
  const style: unknown = body?.style
  // Optional reference picture. It is sent to the LLM only: never stored, never logged.
  let image: string | undefined
  if (body?.image !== undefined && body?.image !== null) {
    if (typeof body.image !== 'string' || body.image.length > MAX_IMAGE_CHARS || !IMAGE_DATA_URL.test(body.image)) {
      return fail(ERRORS.image, 400)
    }
    image = body.image
  }
  if (rawPrompt.length > MAX_PROMPT || !isStyle(style)) return fail(ERRORS.input, 400)
  // A picture alone is enough; without one the text is required.
  if (!rawPrompt && !image) return fail(ERRORS.input, 400)
  // The gallery is public: refuse sexual, violent or hateful requests.
  const plain = rawPrompt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (BLOCKED.test(plain)) return fail('Ese texto no está permitido en la galería pública. Prueba con otra idea.', 400)
  const prompt = rawPrompt || IMAGE_ONLY_PROMPT

  // 3. Rate limit. The attempt is recorded before the LLM call and attempts
  // are counted, so parallel requests, failed generations and deleted models
  // all count against the limit.
  const admin = createClient(url, requireEnv('SUPABASE_SERVICE_ROLE_KEY'), noSession)
  const { error: attemptError } = await admin.from('generations').insert({ user_id: user.id })
  if (attemptError) throw new Error(`rate limit insert failed: ${attemptError.message}`)
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count, error: countError } = await admin
    .from('generations')
    .select('user_id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', since)
  if (countError) throw new Error(`rate limit query failed: ${countError.message}`)
  if ((count ?? 0) > HOURLY_LIMIT) return fail(ERRORS.limit, 429)

  // 4. LLM.
  const provider = pickProvider()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS)
  let text: string
  try {
    text = await provider.complete(
      buildSystemPrompt(style),
      buildUserPrompt(prompt, image !== undefined),
      controller.signal,
      image,
    )
  } catch (cause) {
    if (controller.signal.aborted) throw new Error(`${provider.name} timed out after ${LLM_TIMEOUT_MS} ms`)
    throw cause
  } finally {
    clearTimeout(timer)
  }

  // 5. Clean.
  const { parts, scene, description } = clean(extractJson(text), style)
  if (parts.length < MIN_PARTS) {
    console.error(`generate: ${provider.name} returned ${parts.length} valid parts`)
    return fail(ERRORS.incomplete, 502)
  }

  // 6. Store.
  const { data: model, error: insertError } = await admin
    .from('models')
    .insert({ user_id: user.id, prompt, style, parts, scene, description, part_count: parts.length })
    .select('*')
    .single()
  if (insertError) throw new Error(`insert failed: ${insertError.message}`)

  return json({ model })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fail(ERRORS.generic, 405)
  try {
    return await handle(req)
  } catch (cause) {
    console.error('generate failed:', cause instanceof Error ? cause.message : String(cause))
    return fail(ERRORS.generic, 502)
  }
})
