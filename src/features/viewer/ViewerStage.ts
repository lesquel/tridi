import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { ModelData, ViewerApi } from '@/lib/types'
import { buildModel, type BuiltModel } from './buildModel'

const FOV = 35
const SNAPSHOT_SIZE = 512
/** Three-quarter view: front-right, slightly above. */
const VIEW_DIR = new THREE.Vector3(0.75, 0.5, 1).normalize()
// three.js lights are physically based (Lambert divides by PI); these factors
// bring the 0..2-ish numbers of SceneSettings back to an intuitive brightness.
const SUN_GAIN = 2.6
const AMBIENT_GAIN = 2.0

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
    this.scene.add(built.parts, built.decor)

    const size = built.box.getSize(new THREE.Vector3())
    built.box.getCenter(this.center)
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
      this.scene.remove(this.built.parts, this.built.decor)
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
    this.controls.autoRotate =
      this.wantAutoRotate && !this.dragging && !this.reducedMotion.matches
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
      renderer.setPixelRatio(1)
      renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false)
      renderer.render(this.scene, snapCamera)
      ctx.drawImage(renderer.domElement, 0, 0, SNAPSHOT_SIZE, SNAPSHOT_SIZE)
    } finally {
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(size.x, size.y, false)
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
    const result = await new GLTFExporter().parseAsync(this.built.parts, { binary: true })
    if (!(result instanceof ArrayBuffer)) throw new Error('GLB export did not return binary data')
    return new Blob([result], { type: 'model/gltf-binary' })
  }
}
