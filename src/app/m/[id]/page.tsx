import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ModelDetail } from '@/features/gallery/ModelDetail'

export const metadata: Metadata = {
  title: 'Objeto 3D',
  description: 'Un objeto 3D creado a partir de un texto.',
}

// The client component reads the id with useParams.
export default function ModelPage() {
  return (
    <Suspense fallback={null}>
      <ModelDetail />
    </Suspense>
  )
}
