// app/(dashboard)/liga/duelos/confrontos/page.tsx
// Meus confrontos: vitórias x derrotas contra cada pessoa. Cada um vê só o próprio histórico (a
// identidade vem da sessão, nunca da URL).
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { getDuelHistory } from '@/features/duelos/rankingQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { HeadToHeadList } from '@/features/duelos/HeadToHeadList'
import { scoreLine } from '@/lib/duelos/headToHead'

export default async function ConfrontosPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')
  const profile = await getMyDuelProfile(user.id)
  if (!profile) redirect('/liga/duelos/entrar')

  const history = await getDuelHistory(user.id)
  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader back />
      <div className="space-y-4 px-4 py-4">
        <div>
          <h1 className="text-lg font-extrabold text-white">Meus confrontos</h1>
          {history.wins + history.losses > 0 && (
            <p className="text-xs text-slate-400">Geral: {scoreLine(history.wins, history.losses)}, contando amistosos.</p>
          )}
        </div>
        <HeadToHeadList opponents={history.byOpponent} />
      </div>
    </div>
  )
}
