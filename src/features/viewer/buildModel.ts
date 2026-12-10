import * as THREE from 'three'
import type { ModelData, Part, Shape, Style } from '@/lib/types'
import { buildClay } from './clay'

/** Scene objects built from one ModelData. Call `dispose` before dropping it. */
export interface BuiltModel {
  /** Parts only. This is what gets exported to GLB. */
  parts: THREE.Group
  /** Outline shells and edge lines; drawn, never exported. */
  decor: THREE.Group
  /** World-space bounding box of the parts. */
  box: THREE.Box3
  /** Glowing parts chosen to carry a point light (at most MAX_GLOW_LIGHTS). */
  glowSources: { position: THREE.Vector3; color: THREE.Color; glow: number }[]
  dispose(): void
}

const MAX_GLOW_LIGHTS = 4
const OUTLINE_SCALE = 1.04
const DEG = Math.PI / 180

interface Detail {
  radial: number
  sphereW: number
  sphereH: number
  capSegments: number
  torusTube: number
  torusRing: number
}

const DETAIL: Record<Style, Detail> = {
  suave: { radial: 48, sphereW: 48, sphereH: 32, capSegments: 12, torusTube: 24, torusRing: 64 },
  lowpoly: { radial: 7, sphereW: 8, sphereH: 6, capSegments: 2, torusTube: 5, torusRing: 9 },
  anime: { radial: 32, sphereW: 32, sphereH: 24, capSegments: 8, torusTube: 16, torusRing: 48 },
  bloques: { radial: 24, sphereW: 24, sphereH: 16, capSegments: 6, torusTube: 12, torusRing: 32 },
  pixel: { radial: 12, sphereW: 12, sphereH: 8, capSegments: 3, torusTube: 6, torusRing: 12 },
  // Clay is meshed by clay.ts and never reads this entry.
  arcilla: { radial: 48, sphereW: 48, sphereH: 32, capSegments: 12, torusTube: 24, torusRing: 64 },
}

/** Unit primitive: fits a 1x1x1 cube centered on its own origin, Y up. */
function createGeometry(shape: Shape, d: Detail): THREE.BufferGeometry {
  switch (shape) {
    case 'box':
      return new THREE.BoxGeometry(1, 1, 1)
    case 'sphere':
      return new THREE.SphereGeometry(0.5, d.sphereW, d.sphereH)
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, d.radial)
    case 'cone':
      return new THREE.ConeGeometry(0.5, 1, d.radial)
    case 'capsule': {
      // A capsule with radius 0.5 and total height 1 would be a sphere, so the
      // capsule is built with radius 0.25 and total height 1 (0.5 straight
      // section + two 0.25 caps) and then stretched 2x on X and Z. That way a
      // size of 1 on x/z still means a diameter of 1, like every other shape.
      const g = new THREE.CapsuleGeometry(0.25, 0.5, d.capSegments, d.radial)
      g.scale(2, 1, 2)
      g.computeVertexNormals()
      return g
    }
    case 'torus': {
      // Outer diameter 1: ring radius 0.35 + tube radius 0.15. Rotated so it
      // lies flat on the XZ plane with the hole pointing up.
      const g = new THREE.TorusGeometry(0.35, 0.15, d.torusTube, d.torusRing)
      g.rotateX(Math.PI / 2)
      return g
    }
  }
}

function createGradientMap(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createMaterial(
  style: Style,
  color: string,
  glow: number,
  gradientMap: THREE.Texture | null,
): THREE.Material {
  const emissive = glow > 0 ? color : '#000000'
  const emissiveIntensity = glow > 0 ? glow : 0
  if (style === 'anime') {
    return new THREE.MeshToonMaterial({ color, emissive, emissiveIntensity, gradientMap })
  }
  const base = { color, emissive, emissiveIntensity, metalness: 0 }
  switch (style) {
    case 'lowpoly':
      return new THREE.MeshStandardMaterial({ ...base, roughness: 0.8, flatShading: true })
    case 'bloques':
      // polygonOffset keeps the edge lines from z-fighting with the faces.
      return new THREE.MeshStandardMaterial({
        ...base,
        roughness: 0.35,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    case 'pixel':
      return new THREE.MeshStandardMaterial({
        ...base,
        roughness: 0.9,
        flatShading: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    default:
      return new THREE.MeshStandardMaterial({ ...base, roughness: 0.55 })
  }
}

function finite(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}

function applyTransform(obj: THREE.Object3D, part: Part, scale = 1) {
  const s = (v: unknown) => Math.max(Math.abs(finite(v, 1)), 0.001) * scale
  obj.scale.set(s(part.size?.[0]), s(part.size?.[1]), s(part.size?.[2]))
  obj.rotation.set(
    finite(part.rot?.[0], 0) * DEG,
    finite(part.rot?.[1], 0) * DEG,
    finite(part.rot?.[2], 0) * DEG,
    'XYZ',
  )
  obj.position.set(finite(part.pos?.[0], 0), finite(part.pos?.[1], 0), finite(part.pos?.[2], 0))
}

/** Clay: every part fused into one smooth mesh with per-vertex colors. */
function buildClayModel(model: ModelData): BuiltModel {
  const parts = new THREE.Group()
  parts.name = 'model'
  const decor = new THREE.Group()
  decor.name = 'decor'
  const disposables: { dispose(): void }[] = []

  const source = (model.parts ?? []).filter((part) => part && part.shape in SHAPE_SET)
  if (source.length > 0) {
    const clay = buildClay(source)
    if (clay.indices.length > 0) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(clay.positions, 3))
      geometry.setAttribute('normal', new THREE.BufferAttribute(clay.normals, 3))
      geometry.setAttribute('color', new THREE.BufferAttribute(clay.colors, 3))
      geometry.setIndex(new THREE.BufferAttribute(clay.indices, 1))
      geometry.computeBoundingBox()
      geometry.computeBoundingSphere()
      const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0,
      })
      disposables.push(geometry, material)

      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = 'clay'
      mesh.castShadow = true
      mesh.receiveShadow = true
      parts.add(mesh)
    }
  }

  parts.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(parts)
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5))

  return {
    parts,
    decor,
    box,
    // Glow is ignored in clay.
    glowSources: [],
    dispose() {
      parts.clear()
      decor.clear()
      for (const d of disposables) d.dispose()
    },
  }
}

export function buildModel(model: ModelData): BuiltModel {
  if (model.style === 'arcilla') return buildClayModel(model)
  const style = model.style
  const detail = DETAIL[style] ?? DETAIL.suave
  const disposables: { dispose(): void }[] = []

  const geometries = new Map<Shape, THREE.BufferGeometry>()
  const edgeGeometries = new Map<Shape, THREE.EdgesGeometry>()
  const materials = new Map<string, THREE.Material>()

  const gradientMap = style === 'anime' ? createGradientMap() : null
  if (gradientMap) disposables.push(gradientMap)

  const outlineMaterial =
    style === 'anime'
      ? new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide })
      : null
  if (outlineMaterial) disposables.push(outlineMaterial)

  const edgeMaterial =
    style === 'bloques'
      ? new THREE.LineBasicMaterial({ color: 0x141414, transparent: true, opacity: 0.6 })
      : style === 'pixel'
        ? new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16 })
        : null
  if (edgeMaterial) disposables.push(edgeMaterial)
  // Higher threshold for pixel so its coarse round shapes do not turn into wireframes.
  const edgeThreshold = style === 'pixel' ? 35 : 25

  const getGeometry = (shape: Shape) => {
    let g = geometries.get(shape)
    if (!g) {
      g = createGeometry(shape, detail)
      geometries.set(shape, g)
      disposables.push(g)
    }
    return g
  }
  const getEdges = (shape: Shape) => {
    let g = edgeGeometries.get(shape)
    if (!g) {
      g = new THREE.EdgesGeometry(getGeometry(shape), edgeThreshold)
      edgeGeometries.set(shape, g)
      disposables.push(g)
    }
    return g
  }
  const getMaterial = (color: string, glow: number) => {
    const key = `${color}|${glow}`
    let m = materials.get(key)
    if (!m) {
      m = createMaterial(style, color, glow, gradientMap)
      materials.set(key, m)
      disposables.push(m)
    }
    return m
  }

  const parts = new THREE.Group()
  parts.name = 'model'
  const decor = new THREE.Group()
  decor.name = 'decor'
  const glowing: { part: Part; weight: number }[] = []

  model.parts.forEach((part, i) => {
    if (!part || !(part.shape in SHAPE_SET)) return
    const color = typeof part.color === 'string' ? part.color : '#cccccc'
    const glow = Math.max(0, finite(part.glow, 0))
    const geometry = getGeometry(part.shape)

    const mesh = new THREE.Mesh(geometry, getMaterial(color, glow))
    mesh.name = `${part.shape}_${i}`
    applyTransform(mesh, part)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parts.add(mesh)

    if (outlineMaterial) {
      const outline = new THREE.Mesh(geometry, outlineMaterial)
      applyTransform(outline, part, OUTLINE_SCALE)
      decor.add(outline)
    }
    if (edgeMaterial) {
      const lines = new THREE.LineSegments(getEdges(part.shape), edgeMaterial)
      applyTransform(lines, part)
      decor.add(lines)
    }
    if (glow > 0) {
      glowing.push({ part, weight: glow * mesh.scale.x * mesh.scale.y * mesh.scale.z })
    }
  })

  parts.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(parts)
  if (box.isEmpty()) box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5))

  const glowSources = glowing
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_GLOW_LIGHTS)
    .map(({ part }) => ({
      position: new THREE.Vector3(
        finite(part.pos?.[0], 0),
        finite(part.pos?.[1], 0),
        finite(part.pos?.[2], 0),
      ),
      color: new THREE.Color(part.color),
      glow: finite(part.glow, 0),
    }))

  return {
    parts,
    decor,
    box,
    glowSources,
    dispose() {
      parts.clear()
      decor.clear()
      for (const d of disposables) d.dispose()
    },
  }
}

const SHAPE_SET: Record<Shape, true> = {
  box: true,
  sphere: true,
  cylinder: true,
  cone: true,
  torus: true,
  capsule: true,
}
