import { ensureUser, isAnonymous, supabase, THUMBS_BUCKET } from './supabase'
import type { ModelRow, Result, Style } from './types'

const COLUMNS = 'id,user_id,prompt,description,published,style,parts,scene,part_count,thumb_path,likes,created_at'
const LIST_COLUMNS = 'id,user_id,prompt,description,published,style,part_count,thumb_path,likes,created_at'
export const PAGE_SIZE = 12

/** Model row without the heavy parts and scene columns, for lists. */
export type ModelCard = Omit<ModelRow, 'parts' | 'scene'>

const GENERATE_TIMEOUT_MS = 120_000
const TIMEOUT_MESSAGE = 'El modelo tardó más de 2 minutos. Intenta de nuevo.'

async function invokeGenerate(prompt: string, style: Style, image?: string | null): Promise<Result<ModelRow>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GENERATE_TIMEOUT_MS)
  try {
    const { data, error } = await supabase().functions.invoke('generate', {
      body: image ? { prompt, style, image } : { prompt, style },
      signal: controller.signal,
    })
    if (error) {
      // An aborted request comes back as an error, it does not throw.
      if (controller.signal.aborted) return { ok: false, error: TIMEOUT_MESSAGE }
      let message = 'No se pudo generar el modelo. Intenta de nuevo.'
      try {
        const body = await (error as { context?: Response }).context?.json()
        if (body?.error) message = body.error
      } catch {}
      return { ok: false, error: message }
    }
    if (!data?.model) return { ok: false, error: 'La respuesta llegó vacía. Intenta de nuevo.' }
    return { ok: true, data: data.model as ModelRow }
  } catch {
    return { ok: false, error: TIMEOUT_MESSAGE }
  } finally {
    clearTimeout(timer)
  }
}

/** Asks the Edge Function for a new model. Retries once on failure. */
export async function generateModel(
  prompt: string,
  style: Style,
  image?: string | null,
): Promise<Result<ModelRow>> {
  try {
    await ensureUser()
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
  const first = await invokeGenerate(prompt, style, image)
  if (first.ok || /límite|texto|tardó|sesión|imagen/i.test(first.error)) return first
  return invokeGenerate(prompt, style, image)
}

/** Uploads the thumbnail PNG and stores its path on the model row. */
export async function saveThumb(modelId: string, png: Blob): Promise<Result<string>> {
  const userId = await ensureUser()
  const path = `${userId}/${modelId}.png`
  const sb = supabase()
  const up = await sb.storage.from(THUMBS_BUCKET).upload(path, png, {
    contentType: 'image/png',
    upsert: true,
    cacheControl: '31536000',
  })
  if (up.error) return { ok: false, error: 'No se pudo guardar la miniatura.' }
  const { error } = await sb.from('models').update({ thumb_path: path }).eq('id', modelId)
  if (error) return { ok: false, error: 'No se pudo guardar la miniatura.' }
  return { ok: true, data: path }
}

export interface GalleryFilters {
  /** Free text matched against the prompt and the description. */
  q?: string
  style?: Style | null
}

/** Public gallery: published models only. `page` starts at 0. */
export async function listModels(
  page = 0,
  sort: 'new' | 'top' = 'new',
  filters: GalleryFilters = {},
): Promise<Result<ModelCard[]>> {
  const from = page * PAGE_SIZE
  let query = supabase().from('models').select(LIST_COLUMNS).eq('published', true)
  if (filters.style) query = query.eq('style', filters.style)
  const q = (filters.q ?? '').replace(/[%_,()\\*]/g, ' ').trim().slice(0, 60)
  if (q) query = query.or(`prompt.ilike.%${q}%,description.ilike.%${q}%`)
  const ordered =
    sort === 'top'
      ? query.order('likes', { ascending: false }).order('created_at', { ascending: false })
      : query.order('created_at', { ascending: false })
  const { data, error } = await ordered.range(from, from + PAGE_SIZE - 1)
  if (error) return { ok: false, error: 'No se pudo cargar la galería.' }
  return { ok: true, data: data as ModelCard[] }
}

/**
 * Shares a model in the public gallery, or takes it back. Only account
 * holders may publish: for an anonymous visitor this returns `needsAccount`.
 */
export async function publishModel(
  modelId: string,
  published: boolean,
): Promise<Result<boolean> & { needsAccount?: boolean }> {
  if (published && (await isAnonymous())) {
    return { ok: false, error: 'Crea una cuenta para publicar en la galería.', needsAccount: true }
  }
  const sb = supabase()
  let { error } = await sb.from('models').update({ published }).eq('id', modelId)
  if (error) {
    // The token may predate the account upgrade: refresh it and try once more.
    await sb.auth.refreshSession()
    error = (await sb.from('models').update({ published }).eq('id', modelId)).error
  }
  if (error) return { ok: false, error: 'No se pudo cambiar la publicación.' }
  return { ok: true, data: published }
}

/** Models made by the current visitor, newest first. */
export async function listMine(): Promise<Result<ModelCard[]>> {
  const userId = await ensureUser()
  const { data, error } = await supabase()
    .from('models')
    .select(LIST_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(24)
  if (error) return { ok: false, error: 'No se pudieron cargar tus modelos.' }
  return { ok: true, data: data as ModelCard[] }
}

export async function getModel(id: string): Promise<Result<ModelRow>> {
  const { data, error } = await supabase().from('models').select(COLUMNS).eq('id', id).maybeSingle()
  if (error) return { ok: false, error: 'No se pudo cargar el modelo.' }
  if (!data) return { ok: false, error: 'Este modelo no existe.' }
  return { ok: true, data: data as ModelRow }
}

export async function deleteModel(id: string): Promise<Result<null>> {
  const { error } = await supabase().from('models').delete().eq('id', id)
  if (error) return { ok: false, error: 'No se pudo borrar el modelo.' }
  return { ok: true, data: null }
}

/** Ids of the models the current visitor liked. */
export async function myLikes(): Promise<Set<string>> {
  const userId = await ensureUser()
  const { data } = await supabase().from('likes').select('model_id').eq('user_id', userId)
  return new Set((data ?? []).map((row) => row.model_id as string))
}

/**
 * Adds or removes the like. Voting needs an account: for an anonymous
 * visitor this returns `needsAccount`.
 */
export async function setLike(
  modelId: string,
  liked: boolean,
): Promise<Result<boolean> & { needsAccount?: boolean }> {
  if (await isAnonymous()) {
    return { ok: false, error: 'Crea una cuenta para votar.', needsAccount: true }
  }
  const userId = await ensureUser()
  const sb = supabase()
  const run = () =>
    liked
      ? sb.from('likes').upsert({ model_id: modelId, user_id: userId }, { ignoreDuplicates: true })
      : sb.from('likes').delete().eq('model_id', modelId).eq('user_id', userId)
  let { error } = await run()
  if (error) {
    await sb.auth.refreshSession()
    error = (await run()).error
  }
  if (error) return { ok: false, error: 'No se pudo guardar tu voto.' }
  return { ok: true, data: liked }
}

/**
 * Realtime feed of the models table. `onChange` receives every row that got a
 * thumbnail (new models) or changed its likes. Returns the unsubscribe function.
 */
export function watchModels(onChange: (row: ModelCard, event: 'UPDATE' | 'DELETE') => void): () => void {
  const sb = supabase()
  // The payload is the full row; drop the heavy columns so lists never hold them.
  const toCard = (row: Record<string, unknown>): ModelCard => {
    const card = { ...row }
    delete card.parts
    delete card.scene
    return card as unknown as ModelCard
  }
  // Unique topic per call: a fixed one can hand back a channel that is still
  // being removed, which leaves the new subscription dead.
  const channel = sb
    .channel(`models-feed-${crypto.randomUUID()}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'models' }, (payload) =>
      onChange(toCard(payload.new), 'UPDATE'),
    )
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'models' }, (payload) =>
      onChange(toCard(payload.old), 'DELETE'),
    )
    .subscribe()
  return () => {
    sb.removeChannel(channel)
  }
}
