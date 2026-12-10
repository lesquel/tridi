import type { Metadata } from 'next'
import { Gallery } from '@/features/gallery/Gallery'

export const metadata: Metadata = {
  title: 'Galería',
  description: 'Objetos 3D creados por los visitantes, en vivo.',
}

export default function GalleryPage() {
  return <Gallery />
}
