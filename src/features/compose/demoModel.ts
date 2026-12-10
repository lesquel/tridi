import type { ModelData } from '@/lib/types'

const BODY = '#bfe3ff'
const TRIM = '#ffffff'
const JOINT = '#8fb8de'
const WARM = '#ffb3c1'

/** Hand-written little robot shown on the stage before the first request. */
export const DEMO_MODEL: ModelData = {
  style: 'suave',
  parts: [
    // Torso and head
    { shape: 'sphere', pos: [0, 0.9, 0], size: [1, 1.1, 0.9], rot: [0, 0, 0], color: BODY },
    { shape: 'torus', pos: [0, 1.42, 0], size: [0.5, 0.14, 0.5], rot: [0, 0, 0], color: JOINT },
    { shape: 'sphere', pos: [0, 1.82, 0], size: [0.95, 0.78, 0.85], rot: [0, 0, 0], color: TRIM },
    // Face
    { shape: 'sphere', pos: [-0.2, 1.86, 0.37], size: [0.17, 0.2, 0.1], rot: [0, 0, 0], color: '#2b2d42', glow: 0.4 },
    { shape: 'sphere', pos: [0.2, 1.86, 0.37], size: [0.17, 0.2, 0.1], rot: [0, 0, 0], color: '#2b2d42', glow: 0.4 },
    { shape: 'sphere', pos: [-0.33, 1.7, 0.33], size: [0.14, 0.08, 0.06], rot: [0, 0, 0], color: WARM },
    { shape: 'sphere', pos: [0.33, 1.7, 0.33], size: [0.14, 0.08, 0.06], rot: [0, 0, 0], color: WARM },
    // Ears and antenna
    { shape: 'cylinder', pos: [-0.5, 1.82, 0], size: [0.24, 0.12, 0.24], rot: [0, 0, 90], color: JOINT },
    { shape: 'cylinder', pos: [0.5, 1.82, 0], size: [0.24, 0.12, 0.24], rot: [0, 0, 90], color: JOINT },
    { shape: 'cylinder', pos: [0, 2.34, 0], size: [0.05, 0.32, 0.05], rot: [0, 0, 0], color: JOINT },
    { shape: 'sphere', pos: [0, 2.55, 0], size: [0.16, 0.16, 0.16], rot: [0, 0, 0], color: '#ff6b6b', glow: 1.6 },
    // Chest
    { shape: 'box', pos: [0, 0.95, 0.43], size: [0.42, 0.3, 0.06], rot: [0, 0, 0], color: TRIM },
    { shape: 'sphere', pos: [0, 0.95, 0.47], size: [0.12, 0.12, 0.06], rot: [0, 0, 0], color: '#ffd166', glow: 1.2 },
    // Arms
    { shape: 'capsule', pos: [-0.64, 0.92, 0], size: [0.22, 0.7, 0.22], rot: [0, 0, -22], color: BODY },
    { shape: 'capsule', pos: [0.66, 1.12, 0], size: [0.22, 0.7, 0.22], rot: [0, 0, 140], color: BODY },
    { shape: 'sphere', pos: [-0.79, 0.55, 0], size: [0.27, 0.27, 0.27], rot: [0, 0, 0], color: TRIM },
    { shape: 'sphere', pos: [0.92, 1.42, 0], size: [0.27, 0.27, 0.27], rot: [0, 0, 0], color: TRIM },
    // Legs
    { shape: 'cylinder', pos: [-0.25, 0.25, 0], size: [0.24, 0.4, 0.24], rot: [0, 0, 0], color: JOINT },
    { shape: 'cylinder', pos: [0.25, 0.25, 0], size: [0.24, 0.4, 0.24], rot: [0, 0, 0], color: JOINT },
    { shape: 'sphere', pos: [-0.25, 0.1, 0.07], size: [0.4, 0.2, 0.54], rot: [0, 0, 0], color: TRIM },
    { shape: 'sphere', pos: [0.25, 0.1, 0.07], size: [0.4, 0.2, 0.54], rot: [0, 0, 0], color: TRIM },
  ],
  scene: {
    background: '#fff6e5',
    ground: '#ffe2ad',
    ambient: 0.95,
    light: { color: '#ffffff', intensity: 1.25, dir: [3, 5, 4] },
  },
}
