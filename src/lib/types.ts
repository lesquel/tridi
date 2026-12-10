// Shared contract for every feature. Do not change shapes without updating
// the Edge Function validator in supabase/functions/generate.

export const STYLES = ['suave', 'lowpoly', 'anime', 'bloques', 'pixel', 'arcilla'] as const
export type Style = (typeof STYLES)[number]

export const STYLE_LABELS: Record<Style, string> = {
  suave: 'Suave',
  lowpoly: 'Low poly',
  anime: 'Anime',
  bloques: 'Bloques',
  pixel: 'Pixel',
  arcilla: 'Arcilla',
}

export const STYLE_HINTS: Record<Style, string> = {
  suave: 'Formas redondeadas y colores pastel',
  lowpoly: 'Caras planas y pocas aristas',
  anime: 'Sombreado plano con contorno negro',
  bloques: 'Solo cajas, como un juguete armable',
  pixel: 'Cubos pequeños sobre una grilla',
  arcilla: 'Una sola pieza fundida, modelada a mano',
}

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule'] as const
export type Shape = (typeof SHAPES)[number]

export type Vec3 = [number, number, number]

/**
 * One primitive. Every shape is a unit primitive (fits a 1x1x1 cube, centered
 * at its own origin) scaled by `size`, rotated by `rot` (Euler XYZ, degrees)
 * and moved to `pos`. Y is up. Cylinder, cone and capsule stand along Y.
 * The torus lies flat on the XZ plane (its hole points up).
 */
export interface Part {
  shape: Shape
  pos: Vec3
  size: Vec3
  rot: Vec3
  color: string // '#rrggbb'
  glow?: number // 0..3 emissive strength, 0 or absent = none
}

export interface SceneSettings {
  background: string // '#rrggbb'
  ground: string | null // '#rrggbb' or null for no ground disc
  ambient: number // 0..2
  light: { color: string; intensity: number; dir: Vec3 }
}

/** What the viewer needs to draw a model. */
export interface ModelData {
  style: Style
  parts: Part[]
  scene: SceneSettings
}

/** Row of public.models. */
export interface ModelRow extends ModelData {
  id: string
  user_id: string
  prompt: string
  part_count: number
  /** One sentence written by the LLM; null on older models. */
  description: string | null
  /** True once an account holder shares the model in the gallery. */
  published: boolean
  thumb_path: string | null
  likes: number
  created_at: string
}

/** Motion presets the viewer can play on any model. */
export const ANIMATIONS = ['ninguna', 'girar', 'flotar', 'rebotar', 'saltar', 'bailar'] as const
export type Animation = (typeof ANIMATIONS)[number]

export const ANIMATION_LABELS: Record<Animation, string> = {
  ninguna: 'Quieto',
  girar: 'Girar',
  flotar: 'Flotar',
  rebotar: 'Rebotar',
  saltar: 'Saltar',
  bailar: 'Bailar',
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

/** Handle the viewer gives back once the scene is drawn. */
export interface ViewerApi {
  /** PNG of the current view, 512x512. */
  snapshot(): Promise<Blob>
  /** Binary glTF of the model, ready to download. */
  exportGLB(): Promise<Blob>
}

export const MAX_PROMPT = 200
export const MAX_PARTS = 80
