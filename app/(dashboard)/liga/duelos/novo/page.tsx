// app/(dashboard)/liga/duelos/novo/page.tsx
// Desafiar: só para quem está nos Duelos, com os esportes em que aceita duelo e o próprio gênero
// (a mista exige gênero e a busca do parceiro pede o oposto).
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { getMyGender } from '@/features/duelos/duelViewQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { getHeadToHead } from '@/features/duelos/rankingQueries'
import { isUuid } from '@/lib/duelos/ids'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { NewDuelForm } from '@/features/duelos/NewDuelForm'

export default async function NovoDueloPage({ searchParams }: { searchParams: { adversario?: string } }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const [profile, myGender] = await Promise.all([getMyDuelProfile(user.id), getMyGender(user.id)])
  if (!profile) redirect('/liga/duelos/entrar')

  // "Novo duelo" de um confronto: só pré-marca quem a pessoa JÁ enfrentou (mesma régua da página do
  // confronto). O servidor confere tudo de novo ao convidar; id inválido ou desconhecido = formulário em branco.
  let opponent: DuelPlayerCard | null = null
  const wanted = searchParams.adversario
  if (isUuid(wanted)) {
    const h2h = await getHeadToHead(user.id, wanted, 1).catch(() => null)
    if (h2h) {
      opponent = { id: h2h.opponent.id, name: h2h.opponent.name, avatarUrl: h2h.opponent.avatarUrl, city: null, sports: [], arenas: [], rank: null }
    }
  }

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader back />
      <div className="space-y-4 px-4 py-4">
        <h1 className="text-lg font-extrabold text-white">Novo duelo</h1>
        <NewDuelForm sports={profile.sports} myGender={myGender} initialOpponent={opponent} />
      </div>
    </div>
  )
}
