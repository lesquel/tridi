import type { Metadata } from 'next'
import Composer from '@/features/compose/Composer'

export const metadata: Metadata = {
  title: 'Crear',
}

export default function CreatePage() {
  return <Composer />
}
