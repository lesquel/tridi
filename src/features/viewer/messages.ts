import type { Animation, Style } from '@/lib/types'

interface ViewerMessages {
  viewAs: string
  animate: string
  styleLabels: Record<Style, string>
  animationLabels: Record<Animation, string>
}

const es: ViewerMessages = {
  viewAs: 'Ver como',
  animate: 'Animar',
  styleLabels: {
    suave: 'Suave',
    lowpoly: 'Low poly',
    anime: 'Anime',
    bloques: 'Bloques',
    pixel: 'Pixel',
    arcilla: 'Arcilla',
  },
  animationLabels: {
    ninguna: 'Quieto',
    girar: 'Girar',
    flotar: 'Flotar',
    rebotar: 'Rebotar',
    saltar: 'Saltar',
    bailar: 'Bailar',
  },
}

const en: typeof es = {
  viewAs: 'View as',
  animate: 'Animate',
  styleLabels: {
    suave: 'Soft',
    lowpoly: 'Low poly',
    anime: 'Anime',
    bloques: 'Blocks',
    pixel: 'Pixel',
    arcilla: 'Clay',
  },
  animationLabels: {
    ninguna: 'Still',
    girar: 'Spin',
    flotar: 'Float',
    rebotar: 'Bounce',
    saltar: 'Jump',
    bailar: 'Dance',
  },
}

export const messages = { es, en }
