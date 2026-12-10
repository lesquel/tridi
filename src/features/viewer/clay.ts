import type { Part } from '@/lib/types'

/**
 * Clay meshing: every part becomes a signed distance field, the fields are
 * fused with a smooth minimum on a regular grid and the zero level is meshed
 * with surface nets. Pure typed-array code, no three.js.
 */
export interface ClayMesh {
  positions: Float32Array
  normals: Float32Array
  /** Linear RGB, one triple per vertex. */
  colors: Float32Array
  indices: Uint32Array
}

const DEFAULT_RESOLUTION = 72
const MAX_NODES = 450_000
/** Blend radius of the smooth minimum, in scene units. */
const BLEND = 0.06
const MIN_BLEND = 0.012
/** Marks grid nodes no part has written yet. */
const FAR = 1e9
const FAR_TEST = FAR / 2
const DEG = Math.PI / 180

const BOX = 0
const SPHERE = 1
const CYLINDER = 2
const CONE = 3
const CAPSULE = 4
const TORUS = 5

const SHAPE_CODE: Record<string, number> = {
  box: BOX,
  sphere: SPHERE,
  cylinder: CYLINDER,
  cone: CONE,
  capsule: CAPSULE,
  torus: TORUS,
}

interface Prepared {
  kind: number
  px: number
  py: number
  pz: number
  /** Inverse rotation (world to local), row-major. */
  i11: number
  i12: number
  i13: number
  i21: number
  i22: number
  i23: number
  i31: number
  i32: number
  i33: number
  hx: number
  hy: number
  hz: number
  /** Blend radius used when this part is fused into the field. */
  k: number
  r: number
  g: number
  b: number
  /** World-space bounding box, not padded yet. */
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

function finite(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function parseColor(color: unknown): [number, number, number] {
  const m = typeof color === 'string' ? /^#?([0-9a-f]{6})$/i.exec(color.trim()) : null
  const n = m ? parseInt(m[1], 16) : 0xcccccc
  return [
    srgbToLinear(((n >> 16) & 255) / 255),
    srgbToLinear(((n >> 8) & 255) / 255),
    srgbToLinear((n & 255) / 255),
  ]
}

function prepare(part: Part): Prepared | null {
  if (!part) return null
  const kind = SHAPE_CODE[part.shape]
  if (kind === undefined) return null

  const half = (v: unknown) => Math.max(Math.abs(finite(v, 1)), 0.001) / 2
  const hx = half(part.size?.[0])
  const hy = half(part.size?.[1])
  const hz = half(part.size?.[2])

  // Same matrix three.js builds for Euler order XYZ.
  const x = finite(part.rot?.[0], 0) * DEG
  const y = finite(part.rot?.[1], 0) * DEG
  const z = finite(part.rot?.[2], 0) * DEG
  const a = Math.cos(x)
  const b = Math.sin(x)
  const c = Math.cos(y)
  const d = Math.sin(y)
  const e = Math.cos(z)
  const f = Math.sin(z)
  const m11 = c * e
  const m12 = -c * f
  const m13 = d
  const m21 = a * f + b * e * d
  const m22 = a * e - b * f * d
  const m23 = -b * c
  const m31 = b * f - a * e * d
  const m32 = b * e + a * f * d
  const m33 = a * c

  // Shapes that use one mean radius can reach past the smaller of x and z.
  const round = kind !== BOX && kind !== SPHERE
  const bx = round ? Math.max(hx, hz) : hx
  const bz = round ? Math.max(hx, hz) : hz
  const ex = Math.abs(m11) * bx + Math.abs(m12) * hy + Math.abs(m13) * bz
  const ey = Math.abs(m21) * bx + Math.abs(m22) * hy + Math.abs(m23) * bz
  const ez = Math.abs(m31) * bx + Math.abs(m32) * hy + Math.abs(m33) * bz

  const px = finite(part.pos?.[0], 0)
  const py = finite(part.pos?.[1], 0)
  const pz = finite(part.pos?.[2], 0)
  const [r, g, bl] = parseColor(part.color)

  return {
    kind,
    px,
    py,
    pz,
    // The inverse of a rotation is its transpose.
    i11: m11,
    i12: m21,
    i13: m31,
    i21: m12,
    i22: m22,
    i23: m32,
    i31: m13,
    i32: m23,
    i33: m33,
    hx,
    hy,
    hz,
    // Small parts get a tighter blend so they are not swallowed whole.
    k: Math.max(MIN_BLEND, Math.min(BLEND, 0.6 * Math.min(hx, hy, hz))),
    r,
    g,
    b: bl,
    minX: px - ex,
    minY: py - ey,
    minZ: pz - ez,
    maxX: px + ex,
    maxY: py + ey,
    maxZ: pz + ez,
  }
}

/** Distance bound for an ellipse or ellipsoid (pass z = 0, rz = 1 for 2D). */
function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const ax = x / rx
  const ay = y / ry
  const az = z / rz
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az)
  const bx = ax / rx
  const by = ay / ry
  const bz = az / rz
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz)
  if (k1 < 1e-12) return -Math.min(rx, ry, rz)
  return (k0 * (k0 - 1)) / k1
}

/** Signed distance to a part, in its local frame with real dimensions. */
function distance(p: Prepared, x: number, y: number, z: number): number {
  const { hx, hy, hz } = p
  switch (p.kind) {
    case BOX: {
      const round = 0.08 * Math.min(hx, hy, hz)
      const qx = Math.abs(x) - (hx - round)
      const qy = Math.abs(y) - (hy - round)
      const qz = Math.abs(z) - (hz - round)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const oz = Math.max(qz, 0)
      return (
        Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - round
      )
    }
    case SPHERE:
      return ellipsoid(x, y, z, hx, hy, hz)
    case CYLINDER: {
      const r = (hx + hz) / 2
      const dx = Math.sqrt(x * x + z * z) - r
      const dy = Math.abs(y) - hy
      const ox = Math.max(dx, 0)
      const oy = Math.max(dy, 0)
      return Math.min(Math.max(dx, dy), 0) + Math.sqrt(ox * ox + oy * oy)
    }
    case CONE: {
      // Exact capped cone: radius r at y = -hy, apex at y = +hy.
      const r = (hx + hz) / 2
      const qx = Math.sqrt(x * x + z * z)
      const cax = qx - Math.min(qx, y < 0 ? r : 0)
      const cay = Math.abs(y) - hy
      const k2x = -r
      const k2y = 2 * hy
      let t = (-qx * k2x + (hy - y) * k2y) / (k2x * k2x + k2y * k2y)
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const cbx = qx + k2x * t
      const cby = y - hy + k2y * t
      const sign = cbx < 0 && cay < 0 ? -1 : 1
      return sign * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby))
    }
    case CAPSULE: {
      const r = (hx + hz) / 2
      // Wider than tall: no straight section is left, so it is an ellipsoid,
      // which is what the stretched unit capsule of the other styles tends to.
      if (r >= hy) return ellipsoid(x, y, z, hx, hy, hz)
      const a = hy - r
      const cy = y - (y < -a ? -a : y > a ? a : y)
      return Math.sqrt(x * x + cy * cy + z * z) - r
    }
    default: {
      // Torus: unit ring radius 0.35 and tube radius 0.15, i.e. 0.7 and 0.3 of
      // a half size. The tube is as thick as the mean x/z size in the ring
      // plane and as thick as the y size across it.
      const mean = (hx + hz) / 2
      const qx = Math.sqrt(x * x + z * z) - 0.7 * mean
      return ellipsoid(qx, y, 0, 0.3 * mean, 0.3 * hy, 1)
    }
  }
}

const EMPTY: ClayMesh = {
  positions: new Float32Array(0),
  normals: new Float32Array(0),
  colors: new Float32Array(0),
  indices: new Uint32Array(0),
}

// Cell corners are numbered dx + 2 * dy + 4 * dz.
const EDGE_A = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3]
const EDGE_B = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7]

export function buildClay(parts: Part[], resolution: number = DEFAULT_RESOLUTION): ClayMesh {
  const prepared: Prepared[] = []
  for (const part of parts ?? []) {
    const p = prepare(part)
    if (p) prepared.push(p)
  }
  if (prepared.length === 0) return EMPTY

  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const p of prepared) {
    minX = Math.min(minX, p.minX)
    minY = Math.min(minY, p.minY)
    minZ = Math.min(minZ, p.minZ)
    maxX = Math.max(maxX, p.maxX)
    maxY = Math.max(maxY, p.maxY)
    maxZ = Math.max(maxZ, p.maxZ)
  }

  // --- grid ----------------------------------------------------------------
  const res = Math.max(8, Math.min(256, Math.round(finite(resolution, DEFAULT_RESOLUTION))))
  const MARGIN = 3 // empty cells around the parts, on every side
  const sx = maxX - minX
  const sy = maxY - minY
  const sz = maxZ - minZ
  let cell = Math.max(sx, sy, sz, 1e-3) / res
  let nx = 0
  let ny = 0
  let nz = 0
  for (;;) {
    nx = Math.ceil(sx / cell) + 2 * MARGIN + 1
    ny = Math.ceil(sy / cell) + 2 * MARGIN + 1
    nz = Math.ceil(sz / cell) + 2 * MARGIN + 1
    if (nx * ny * nz <= MAX_NODES) break
    cell *= 1.04
  }
  const ox = minX - MARGIN * cell
  const oy = minY - MARGIN * cell
  const oz = minZ - MARGIN * cell
  const strideY = nx
  const strideZ = nx * ny
  const total = nx * ny * nz

  // --- field ---------------------------------------------------------------
  const dist = new Float32Array(total).fill(FAR)
  const colR = new Float32Array(total)
  const colG = new Float32Array(total)
  const colB = new Float32Array(total)

  for (const p of prepared) {
    const k = p.k
    // Normals read the field one node around the surface cells, so the part
    // writes a little further than its blend radius.
    const pad = k + 2.5 * cell
    const i0 = Math.max(0, Math.floor((p.minX - pad - ox) / cell))
    const j0 = Math.max(0, Math.floor((p.minY - pad - oy) / cell))
    const k0 = Math.max(0, Math.floor((p.minZ - pad - oz) / cell))
    const i1 = Math.min(nx - 1, Math.ceil((p.maxX + pad - ox) / cell))
    const j1 = Math.min(ny - 1, Math.ceil((p.maxY + pad - oy) / cell))
    const k1 = Math.min(nz - 1, Math.ceil((p.maxZ + pad - oz) / cell))

    for (let kz = k0; kz <= k1; kz++) {
      const dz = oz + kz * cell - p.pz
      for (let jy = j0; jy <= j1; jy++) {
        const dy = oy + jy * cell - p.py
        let idx = i0 + jy * strideY + kz * strideZ
        for (let ix = i0; ix <= i1; ix++, idx++) {
          const dx = ox + ix * cell - p.px
          const d2 = distance(
            p,
            p.i11 * dx + p.i12 * dy + p.i13 * dz,
            p.i21 * dx + p.i22 * dy + p.i23 * dz,
            p.i31 * dx + p.i32 * dy + p.i33 * dz,
          )
          const d1 = dist[idx]
          if (d1 >= FAR_TEST) {
            dist[idx] = d2
            colR[idx] = p.r
            colG[idx] = p.g
            colB[idx] = p.b
            continue
          }
          // Polynomial smooth minimum; h = 1 keeps the field, h = 0 takes the part.
          let h = 0.5 + (0.5 * (d2 - d1)) / k
          if (h >= 1) continue
          if (h < 0) h = 0
          dist[idx] = d2 + (d1 - d2) * h - k * h * (1 - h)
          colR[idx] = p.r + (colR[idx] - p.r) * h
          colG[idx] = p.g + (colG[idx] - p.g) * h
          colB[idx] = p.b + (colB[idx] - p.b) * h
        }
      }
    }
  }

  // --- surface nets: one vertex per cell the surface crosses ---------------
  const cellVertex = new Int32Array(total).fill(-1)
  const positions: number[] = []
  const normals: number[] = []
  const colors: number[] = []
  const corner = new Float32Array(8)
  const offsets = [
    0,
    1,
    strideY,
    strideY + 1,
    strideZ,
    strideZ + 1,
    strideZ + strideY,
    strideZ + strideY + 1,
  ]

  /** Central difference along one axis; one-sided next to unwritten nodes. */
  const slope = (idx: number, step: number, hasLo: boolean, hasHi: boolean): number => {
    const c = dist[idx]
    const lo = hasLo ? dist[idx - step] : FAR
    const hi = hasHi ? dist[idx + step] : FAR
    if (lo >= FAR_TEST) return hi >= FAR_TEST ? 0 : 2 * (hi - c)
    if (hi >= FAR_TEST) return 2 * (c - lo)
    return hi - lo
  }

  let vertexCount = 0
  for (let kz = 0; kz < nz - 1; kz++) {
    for (let jy = 0; jy < ny - 1; jy++) {
      let base = jy * strideY + kz * strideZ
      for (let ix = 0; ix < nx - 1; ix++, base++) {
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const v = dist[base + offsets[c]]
          corner[c] = v
          if (v < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue

        let fx = 0
        let fy = 0
        let fz = 0
        let cr = 0
        let cg = 0
        let cb = 0
        let crossings = 0
        for (let e = 0; e < 12; e++) {
          const a = EDGE_A[e]
          const b = EDGE_B[e]
          const da = corner[a]
          const db = corner[b]
          if (da < 0 === db < 0) continue
          const t = da / (da - db)
          fx += (a & 1) + ((b & 1) - (a & 1)) * t
          fy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t
          fz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t
          const ia = base + offsets[a]
          const ib = base + offsets[b]
          cr += colR[ia] + (colR[ib] - colR[ia]) * t
          cg += colG[ia] + (colG[ib] - colG[ia]) * t
          cb += colB[ia] + (colB[ib] - colB[ia]) * t
          crossings++
        }
        fx /= crossings
        fy /= crossings
        fz /= crossings

        // Gradient of the field: node gradients blended trilinearly.
        let gx = 0
        let gy = 0
        let gz = 0
        for (let c = 0; c < 8; c++) {
          const cx = c & 1
          const cy = (c >> 1) & 1
          const cz = (c >> 2) & 1
          const w = (cx ? fx : 1 - fx) * (cy ? fy : 1 - fy) * (cz ? fz : 1 - fz)
          if (w === 0) continue
          const idx = base + offsets[c]
          const gi = ix + cx
          const gj = jy + cy
          const gk = kz + cz
          gx += w * slope(idx, 1, gi > 0, gi < nx - 1)
          gy += w * slope(idx, strideY, gj > 0, gj < ny - 1)
          gz += w * slope(idx, strideZ, gk > 0, gk < nz - 1)
        }
        const len = Math.sqrt(gx * gx + gy * gy + gz * gz)
        if (len > 1e-12) normals.push(gx / len, gy / len, gz / len)
        else normals.push(0, 1, 0)

        positions.push(ox + (ix + fx) * cell, oy + (jy + fy) * cell, oz + (kz + fz) * cell)
        colors.push(cr / crossings, cg / crossings, cb / crossings)
        cellVertex[base] = vertexCount++
      }
    }
  }

  // --- one quad per grid edge the surface crosses --------------------------
  const indices: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    const va = cellVertex[a]
    const vb = cellVertex[b]
    const vc = cellVertex[c]
    const vd = cellVertex[d]
    if (va < 0 || vb < 0 || vc < 0 || vd < 0) return
    if (flip) indices.push(va, vc, vb, va, vd, vc)
    else indices.push(va, vb, vc, va, vc, vd)
  }

  for (let kz = 0; kz < nz - 1; kz++) {
    for (let jy = 0; jy < ny - 1; jy++) {
      let idx = jy * strideY + kz * strideZ
      for (let ix = 0; ix < nx - 1; ix++, idx++) {
        const inside = dist[idx] < 0
        // The four cells around each edge are listed counter-clockwise seen
        // from the positive end of the edge, so the quad faces that way when
        // the inside is at the lower end.
        if (jy > 0 && kz > 0 && inside !== dist[idx + 1] < 0) {
          quad(idx - strideY - strideZ, idx - strideZ, idx, idx - strideY, !inside)
        }
        if (kz > 0 && ix > 0 && inside !== dist[idx + strideY] < 0) {
          quad(idx - strideZ - 1, idx - 1, idx, idx - strideZ, !inside)
        }
        if (ix > 0 && jy > 0 && inside !== dist[idx + strideZ] < 0) {
          quad(idx - 1 - strideY, idx - strideY, idx, idx - 1, !inside)
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
  }
}
