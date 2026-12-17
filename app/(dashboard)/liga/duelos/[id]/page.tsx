// app/(dashboard)/liga/duelos/[id]/page.tsx
// Detalhe do duelo. Só quem joga vê (criador ou vaga convidada/aceita, `canViewDuel`): para
// qualquer outra pessoa o duelo não existe (404), nem o fato de existir vaza.
export const dynamic = 'force-dynamic'

import { notFound, redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { getDuelForViewer } from '@/features/duelos/duelViewQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { DuelDetail } from '@/features/duelos/DuelDetail'

export default async function DueloPage({ params }: { params: { id: string } }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const duel = await getDuelForViewer(user.id, params.id)
  if (!duel) notFound()

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader back />
      <div className="px-4 py-4">
        <DuelDetail duel={duel} viewerId={user.id} nowIso={new Date().toISOString()} />
      </div>
    </div>
  )
}
