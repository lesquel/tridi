import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { Animation, ModelData, ViewerApi } from '@/lib/types'
import { buildModel, type BuiltModel } from './buildModel'

const FOV = 35
const SNAPSHOT_SIZE = 512
/** Three-quarter view: front-right, slightly above. */
const VIEW_DIR = new THREE.Vector3(0.75, 0.5, 1).normalize()
// three.js lights are physically based (Lambert divides by PI); these factors
// bring the 0..2-ish numbers of SceneSettings back to an intuitive brightness.
const SUN_GAIN = 2.6
const AMBIENT_GAIN = 2.0
const TAU = Math.PI * 2

/** Smooth 0..1 ramp. */
function ease(t: number): number {
  const c = Math.min(Math.max(t, 0), 1)
  return c * c * (3 - 2 * c)
}

/** Camera distance at which a sphere of `radius` fits a view of `aspect`. */
function fitDistance(radius: number, aspect: number): number {
  const vFov = (FOV * Math.PI) / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect)
  return (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.08
}

/**
 * Owns one WebGL renderer and everything drawn with it. Framework-free so the
 * React component stays a thin lifecycle wrapper.
 */
export class ViewerStage {
  private readonly container: HTMLElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  private readonly controls: OrbitControls
  private readonly resizeObserver: ResizeObserver
  private readonly intersectionObserver: IntersectionObserver
  private readonly reducedMotion: MediaQueryList

  private built: BuiltModel | null = null
  /** Lights, ground and other per-model objects that are not parts. */
  private rig: THREE.Group | null = null
  private rigDisposables: { dispose(): void }[] = []
  private center = new THREE.Vector3()
  private radius = 1

  /**
   * Wraps the parts and their decor. Motion presets move only this group, so
   * its identity transform is the rest pose and the ground and lights stay put.
   */
  private readonly actor = new THREE.Group()
  private animation: Animation = 'ninguna'
  private animationStart = 0
  /** Lowest point of the model on its vertical axis: pivot for squash and sway. */
  private readonly pivot = new THREE.Vector3()
  private modelHeight = 1
  private readonly animOffset = new THREE.Vector3()
  private readonly animEuler = new THREE.Euler()
  private readonly animScale = new THREE.Vector3(1, 1, 1)
  private readonly animScratch = new THREE.Vector3()

  private frame = 0
  private onScreen = true
  private dragging = false
  private userZoomed = false
  private wantAutoRotate = true
  private disposed = false

  constructor(container: HTMLElement) {
    this.container = container
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

    const canvas = this.renderer.domElement
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    canvas.style.touchAction = 'none'
    container.appendChild(canvas)

    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.autoRotateSpeed = 1.6
    this.controls.maxPolarAngle = Math.PI * 0.52
    this.controls.addEventListener('start', this.onDragStart)
    this.controls.addEventListener('end', this.onDragEnd)
    canvas.addEventListener('wheel', this.onWheel, { passive: true })

    this.actor.name = 'actor'
    this.scene.add(this.actor)

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.reducedMotion.addEventListener('change', this.syncAutoRotate)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.onScreen = entries[entries.length - 1]?.isIntersecting ?? true
      this.syncLoop()
    })
    this.intersectionObserver.observe(container)
    document.addEventListener('visibilitychange', this.syncLoop)

    this.resize()
    this.syncAutoRotate()
    this.syncLoop()
  }

  /** Replaces the drawn model. Renders one frame before returning. */
  setModel(model: ModelData) {
    if (this.disposed) return
    this.clearModel()

    const built = buildModel(model)
    this.built = built
    this.actor.add(built.parts, built.decor)

    const size = built.box.getSize(new THREE.Vector3())
    built.box.getCenter(this.center)
    this.pivot.set(this.center.x, built.box.min.y, this.center.z)
    this.modelHeight = Math.max(size.y, 0.01)
    // The chosen preset stays selected, but it restarts from the rest pose.
    this.animationStart = performance.now()
    this.radius = Math.max(size.length() / 2, 0.01)
    const r = this.radius
    const settings = model.scene

    this.scene.background = new THREE.Color(settings.background)

    const rig = new THREE.Group()
    rig.name = 'rig'
    this.rig = rig

    const groundColor = settings.ground ?? settings.background
    const hemi = new THREE.HemisphereLight(
      0xffffff,
      new THREE.Color(groundColor).lerp(new THREE.Color(0x808080), 0.5),
      Math.max(0, settings.ambient) * AMBIENT_GAIN,
    )
    rig.add(hemi)

    const dir = new THREE.Vector3(...settings.light.dir)
    if (!Number.isFinite(dir.lengthSq()) || dir.lengthSq() < 1e-6) dir.set(0.5, 1, 0.6)
    dir.normalize()
    const sun = new THREE.DirectionalLight(
      settings.light.color,
      Math.max(0, settings.light.intensity) * SUN_GAIN,
    )
    sun.position.copy(this.center).addScaledVector(dir, r * 5)
    sun.target.position.copy(this.center)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const cam = sun.shadow.camera
    cam.left = cam.bottom = -r * 2.2
    cam.right = cam.top = r * 2.2
    cam.near = r * 0.1
    cam.far = r * 12
    cam.updateProjectionMatrix()
    sun.shadow.radius = model.style === 'suave' || model.style === 'arcilla' ? 6 : 3
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.02 * r
    rig.add(sun, sun.target)
    this.rigDisposables.push(sun, hemi)

    // Ground disc. It sits at y = 0, or just under the model if the model
    // dips below zero, so it never slices through the parts.
    const groundGeometry = new THREE.CircleGeometry(r * 2.4, 72)
    const groundMaterial =
      settings.ground !== null
        ? new THREE.MeshStandardMaterial({ color: settings.ground, roughness: 1, metalness: 0 })
        : new THREE.ShadowMaterial({ opacity: 0.28 })
    const ground = new THREE.Mesh(groundGeometry, groundMaterial)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(this.center.x, Math.min(0, built.box.min.y) - r * 0.002, this.center.z)
    ground.receiveShadow = true
    rig.add(ground)
    this.rigDisposables.push(groundGeometry, groundMaterial)

    // A small point light at each glowing part so glow lights its neighbours.
    for (const source of built.glowSources) {
      const point = new THREE.PointLight(source.color, source.glow * r * r * 0.5, r * 2.5, 2)
      point.position.copy(source.position)
      rig.add(point)
      this.rigDisposables.push(point)
    }

    this.scene.add(rig)

    this.userZoomed = false
    this.placeCamera(this.camera, this.camera.aspect)
    this.controls.target.copy(this.center)
    const dist = this.camera.position.distanceTo(this.center)
    this.controls.minDistance = r * 1.2
    this.controls.maxDistance = Math.max(dist * 2.2, r * 4)
    this.controls.update()
    this.render()
  }

  setAutoRotate(enabled: boolean) {
    this.wantAutoRotate = enabled
    this.syncAutoRotate()
  }

  /** Plays a motion preset in a loop. Does not touch the scene or the camera. */
  setAnimation(name: Animation) {
    if (this.disposed || name === this.animation) return
    this.animation = name
    this.animationStart = performance.now()
    this.resetActor()
    this.syncAutoRotate()
    this.render()
  }

  readonly api: ViewerApi = {
    snapshot: () => this.snapshot(),
    exportGLB: () => this.exportGLB(),
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.resizeObserver.disconnect()
    this.intersectionObserver.disconnect()
    document.removeEventListener('visibilitychange', this.syncLoop)
    this.reducedMotion.removeEventListener('change', this.syncAutoRotate)
    this.renderer.domElement.removeEventListener('wheel', this.onWheel)
    this.controls.removeEventListener('start', this.onDragStart)
    this.controls.removeEventListener('end', this.onDragEnd)
    this.controls.dispose()
    this.clearModel()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }

  // --- internals -----------------------------------------------------------

  private clearModel() {
    if (this.built) {
      this.actor.remove(this.built.parts, this.built.decor)
      this.built.dispose()
      this.built = null
    }
    if (this.rig) {
      this.scene.remove(this.rig)
      this.rig.clear()
      this.rig = null
    }
    for (const d of this.rigDisposables) d.dispose()
    this.rigDisposables = []
    this.resetActor()
  }

  /** Puts the model group back at its rest transform. */
  private resetActor() {
    this.actor.position.set(0, 0, 0)
    this.actor.rotation.set(0, 0, 0)
    this.actor.scale.set(1, 1, 1)
  }

  /** Poses the model group for the current preset at time `now` (ms). */
  private applyAnimation(now: number) {
    if (this.animation === 'ninguna' || !this.built) {
      this.resetActor()
      return
    }
    const t = Math.max(0, (now - this.animationStart) / 1000)
    const h = this.modelHeight
    const offset = this.animOffset.set(0, 0, 0)
    const euler = this.animEuler.set(0, 0, 0)
    const scale = this.animScale.set(1, 1, 1)

    switch (this.animation) {
      case 'girar':
        // One turn every 4 seconds.
        euler.y = ((t % 4) / 4) * TAU
        break
      case 'flotar': {
        const w = (t / 3.2) * TAU
        offset.y = h * 0.06 * (0.5 - 0.5 * Math.cos(w))
        euler.z = 0.045 * Math.sin(w * 0.5)
        euler.x = 0.03 * Math.sin(w * 0.75)
        break
      }
      case 'rebotar': {
        // Parabolic hop: 0 on the ground, 1 at the top.
        const p = (t % 0.9) / 0.9
        const air = 4 * p * (1 - p)
        const impact = Math.pow(1 - air, 4)
        const sy = 1 - 0.2 * impact + 0.07 * air
        const sxz = 1 / Math.sqrt(sy)
        offset.y = h * 0.28 * air
        scale.set(sxz, sy, sxz)
        break
      }
      case 'saltar': {
        // 1.6 s cycle: crouch, push off, flight, landing squash, rest.
        const c = t % 1.6
        let sy = 1
        if (c < 0.3) {
          sy = 1 - 0.2 * ease(c / 0.3)
        } else if (c < 0.4) {
          sy = 0.8 + 0.3 * ease((c - 0.3) / 0.1)
        } else if (c < 1.0) {
          const q = (c - 0.4) / 0.6
          offset.y = h * 0.35 * 4 * q * (1 - q)
          sy = 1.1 - 0.1 * ease(q * 2)
        } else if (c < 1.25) {
          sy = 1 - 0.14 * Math.sin(((c - 1.0) / 0.25) * Math.PI)
        }
        const sxz = 1 / Math.sqrt(sy)
        scale.set(sxz, sy, sxz)
        break
      }
      case 'bailar': {
        // Two beats per second: one full sway (left and right) every second.
        const w = t * TAU
        euler.z = 0.13 * Math.sin(w)
        euler.y = 0.16 * Math.sin(w + Math.PI / 3)
        const sy = 1 - 0.05 * (0.5 - 0.5 * Math.cos(w * 2))
        const sxz = 1 / Math.sqrt(sy)
        scale.set(sxz, sy, sxz)
        break
      }
    }

    // Rotate and scale around the base pivot: T(pivot + offset) * R * S * T(-pivot).
    const actor = this.actor
    actor.rotation.copy(euler)
    actor.scale.copy(scale)
    const moved = this.animScratch.copy(this.pivot).multiply(scale).applyQuaternion(actor.quaternion)
    actor.position.copy(this.pivot).add(offset).sub(moved)
  }

  /** Puts `camera` at the default fitted three-quarter view. */
  private placeCamera(camera: THREE.PerspectiveCamera, aspect: number) {
    const dist = fitDistance(this.radius, aspect)
    camera.aspect = aspect
    camera.near = Math.max(dist / 100, 0.001)
    camera.far = dist * 20
    camera.position.copy(this.center).addScaledVector(VIEW_DIR, dist)
    camera.lookAt(this.center)
    camera.updateProjectionMatrix()
  }

  private resize() {
    if (this.disposed) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (width === 0 || height === 0) return
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    // Keep the model framed while the visitor has not chosen a zoom level.
    if (this.built && !this.userZoomed) {
      const dist = fitDistance(this.radius, this.camera.aspect)
      const offset = this.camera.position.clone().sub(this.controls.target)
      if (offset.lengthSq() > 0) {
        this.camera.position.copy(this.controls.target).add(offset.setLength(dist))
        this.controls.maxDistance = Math.max(dist * 2.2, this.radius * 4)
      }
    }
    this.render()
  }

  private render() {
    if (this.disposed) return
    this.renderer.render(this.scene, this.camera)
  }

  private readonly tick = () => {
    this.frame = requestAnimationFrame(this.tick)
    this.controls.update()
    if (this.animation !== 'ninguna') this.applyAnimation(performance.now())
    this.render()
  }

  /** Runs the loop only while the canvas is on screen and the tab is visible. */
  private readonly syncLoop = () => {
    if (this.disposed) return
    const shouldRun = this.onScreen && !document.hidden
    if (shouldRun && this.frame === 0) {
      this.frame = requestAnimationFrame(this.tick)
    } else if (!shouldRun && this.frame !== 0) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
  }

  private readonly syncAutoRotate = () => {
    // A motion preset replaces the camera turn; the preset itself is an explicit
    // choice, so it plays even under prefers-reduced-motion.
    this.controls.autoRotate =
      this.wantAutoRotate &&
      !this.dragging &&
      !this.reducedMotion.matches &&
      this.animation === 'ninguna'
  }

  private readonly onDragStart = () => {
    this.dragging = true
    this.syncAutoRotate()
  }

  private readonly onDragEnd = () => {
    this.dragging = false
    this.syncAutoRotate()
  }

  private readonly onWheel = () => {
    this.userZoomed = true
  }

  /**
   * Renders one 512x512 frame from the default fitted camera. The drawing
   * buffer is copied to a 2D canvas and the live size is restored in the same
   * task, so the browser never paints the temporary frame and
   * `preserveDrawingBuffer` is not needed.
   */
  private snapshot(): Promise<Blob> {
    if (this.disposed) return Promise.reject(new Error('Viewer was disposed'))
    const renderer = this.renderer
    const size = renderer.getSize(new THREE.Vector2())
    const pixelRatio = renderer.getPixelRatio()

    const snapCamera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
    this.placeCamera(snapCamera, 1)

    const copy = document.createElement('canvas')
    copy.width = SNAPSHOT_SIZE
    copy.height = SNAPSHOT_SIZE
    const ctx = copy.getContext('2d')
    if (!ctx) return Promise.reject(new Error('2D canvas is not available'))

    try {
      // Capture the rest pose, not a frame of the running preset.
      this.resetActor()
      renderer.setPixelRatio(1)
      renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false)
      renderer.render(this.scene, snapCamera)
      ctx.drawImage(renderer.domElement, 0, 0, SNAPSHOT_SIZE, SNAPSHOT_SIZE)
    } finally {
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(size.x, size.y, false)
      this.applyAnimation(performance.now())
      this.render()
    }

    return new Promise<Blob>((resolve, reject) => {
      copy.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the snapshot'))),
        'image/png',
      )
    })
  }

  /** Exports the parts only: no ground, lights, outlines or edge lines. */
  private async exportGLB(): Promise<Blob> {
    if (!this.built) throw new Error('There is no model to export')
    // Export from the rest pose. The exporter reads world matrices on later
    // ticks too, so the pose is held until it finishes.
    const playing = this.animation
    this.animation = 'ninguna'
    this.resetActor()
    let result: ArrayBuffer | { [key: string]: unknown }
    try {
      result = await new GLTFExporter().parseAsync(this.built.parts, { binary: true })
    } finally {
      if (!this.disposed && this.animation === 'ninguna') {
        this.animation = playing
        this.syncAutoRotate()
      }
    }
    if (!(result instanceof ArrayBuffer)) throw new Error('GLB export did not return binary data')
    return new Blob([result], { type: 'model/gltf-binary' })
  }
}
