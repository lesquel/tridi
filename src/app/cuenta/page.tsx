import type { Metadata } from 'next'
import { Account } from '@/features/account/Account'

export const metadata: Metadata = {
  title: 'Mi cuenta',
  description: 'Tu perfil, tu seguridad y tus objetos 3D.',
}

export default function AccountPage() {
  return <Account />
}
