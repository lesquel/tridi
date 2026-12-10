// Copy of the contract in src/lib/types.ts. Edge Functions are bundled on
// their own, so the shapes are repeated here. Keep both files in step.

export const STYLES = ['suave', 'lowpoly', 'anime', 'bloques', 'pixel', 'arcilla'] as const
export type Style = (typeof STYLES)[number]

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule'] as const
export type Shape = (typeof SHAPES)[number]

export type Vec3 = [number, number, number]

export interface Part {
  shape: Shape
  pos: Vec3
  size: Vec3
  rot: Vec3
  color: string
  glow?: number
}

export interface SceneSettings {
  background: string
  ground: string | null
  ambient: number
  light: { color: string; intensity: number; dir: Vec3 }
}

export const MAX_PROMPT = 200
/** Longest accepted reference image, as data URL characters. */
export const MAX_IMAGE_CHARS = 400_000
/** Stored prompt when the visitor sends only a picture. */
export const IMAGE_ONLY_PROMPT = 'Objeto de la imagen'
export const MAX_PARTS = 80
export const MIN_PARTS = 3
export const HOURLY_LIMIT = 20
