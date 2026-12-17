// app/(dashboard)/liga/duelos/novo/page.tsx
// Desafiar: só para quem está nos Duelos, com os esportes em que aceita duelo.
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { NewDuelForm } from '@/features/duelos/NewDuelForm'

export default async function NovoDueloPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const profile = await getMyDuelProfile(user.id)
  if (!profile) redirect('/liga/duelos/entrar')

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader back />
      <div className="space-y-4 px-4 py-4">
        <h1 className="text-lg font-extrabold text-white">Novo duelo</h1>
        <NewDuelForm sports={profile.sports} />
      </div>
    </div>
  )
}
