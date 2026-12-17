// app/(dashboard)/liga/duelos/entrar/page.tsx
// Aceite para entrar nos Duelos. Fala diferente com quem nunca entrou, com quem saiu e com quem
// aceitou uma versão antiga dos termos (`getDuelEntryState`); quem já está dentro vai para a home.
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { getDuelEntryState } from '@/features/duelos/duelViewQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { EnterDuelosForm } from '@/features/duelos/EnterDuelosForm'

export default async function EntrarDuelosPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const entry = await getDuelEntryState(user.id)
  if (entry.state === 'active') redirect('/liga/duelos')

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader />
      <div className="px-4 py-4">
        <EnterDuelosForm state={entry.state} initialSports={entry.sports} />
      </div>
    </div>
  )
}
