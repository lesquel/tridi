import { MAX_PARTS, SHAPES } from './types.ts'
import type { Part, SceneSettings, Shape, Style, Vec3 } from './types.ts'

const DEFAULT_COLOR = '#cccccc'

const DEFAULT_SCENE: SceneSettings = {
  background: '#f4f1ea',
  ground: null,
  ambient: 0.9,
  light: { color: '#ffffff', intensity: 2, dir: [3, 5, 4] },
}

function round3(n: number): number {
  const r = Math.round(n * 1000) / 1000
  return r === 0 ? 0 : r // avoid -0
}

function clamp(n: number, min: number, max: number): number {
  return round3(Math.min(max, Math.max(min, n)))
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Three finite numbers clamped to [min, max], or null when the value is unusable. */
function vec3(v: unknown, min: number, max: number): Vec3 | null {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(finite)) return null
  return [clamp(v[0], min, max), clamp(v[1], min, max), clamp(v[2], min, max)]
}

/** Returns '#rrggbb' in lower case, or null when the value is not a hex color. */
function hex(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(s)) return s
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`
  return null
}

function cleanPart(raw: unknown, style: Style): Part | null {
  if (!isRecord(raw)) return null
  const boxOnly = style === 'bloques' || style === 'pixel'

  let shape: Shape
  if (boxOnly) {
    shape = 'box'
  } else if (typeof raw.shape === 'string' && (SHAPES as readonly string[]).includes(raw.shape)) {
    shape = raw.shape as Shape
  } else {
    return null
  }

  const pos = vec3(raw.pos, -3, 3)
  if (!pos) return null

  let size: Vec3 | null
  if (style === 'pixel') size = [0.1, 0.1, 0.1]
  // Clay parts thinner than 0.1 melt away when the renderer fuses them.
  else size = vec3(raw.size, style === 'arcilla' ? 0.1 : 0.01, 3)
  if (!size) return null

  let rot: Vec3 | null
  if (boxOnly || raw.rot === undefined || raw.rot === null) rot = [0, 0, 0]
  else rot = vec3(raw.rot, -360, 360)
  if (!rot) return null

  const part: Part = { shape, pos, size, rot, color: hex(raw.color) ?? DEFAULT_COLOR }

  if (style === 'arcilla') {
    // Clay never emits light, whatever the model answered.
    part.glow = 0
  } else if (raw.glow !== undefined && raw.glow !== null) {
    if (!finite(raw.glow)) return null
    const glow = clamp(raw.glow, 0, 3)
    if (glow > 0) part.glow = glow
  }
  return part
}

function cleanScene(raw: unknown): SceneSettings {
  const d = DEFAULT_SCENE
  const s = isRecord(raw) ? raw : {}
  const l = isRecord(s.light) ? s.light : {}

  let dir: Vec3 | null = vec3(l.dir, -10, 10)
  if (!dir || dir.every((n) => n === 0)) dir = [d.light.dir[0], d.light.dir[1], d.light.dir[2]]

  return {
    background: hex(s.background) ?? d.background,
    ground: hex(s.ground),
    ambient: finite(s.ambient) ? clamp(s.ambient, 0, 2) : d.ambient,
    light: {
      color: hex(l.color) ?? d.light.color,
      intensity: finite(l.intensity) ? clamp(l.intensity, 0, 4) : d.light.intensity,
      dir,
    },
  }
}

const MAX_DESCRIPTION = 200

/** Short gallery text written by the LLM, or null when it is missing or unusable. */
function cleanDescription(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DESCRIPTION)
    .trim()
  return text || null
}

/**
 * Turns whatever the LLM answered into data the viewer can draw safely.
 * Never throws: unusable parts are dropped and the scene falls back to defaults.
 */
export function clean(
  raw: unknown,
  style: Style,
): { parts: Part[]; scene: SceneSettings; description: string | null } {
  const root = isRecord(raw) ? raw : {}
  const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray(root.parts) ? root.parts : []

  const parts: Part[] = []
  for (const item of list) {
    const part = cleanPart(item, style)
    if (part) parts.push(part)
    if (parts.length >= MAX_PARTS) break
  }
  return { parts, scene: cleanScene(root.scene), description: cleanDescription(root.description) }
}
