// app/(dashboard)/liga/duelos/page.tsx
// Home dos Duelos: minha temporada, Desafiar, "precisa de você" e o ranking filtrável. Quem ainda
// não está nos Duelos (nunca entrou, saiu ou tem aceite de versão antiga) vai para o aceite.
// Filtros do ranking na URL (`?esporte=&recorte=`): a página continua Server Component.
export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { quarterBounds } from '@/lib/duelos/season'
import { pendingForViewer, rankingFilters } from '@/lib/duelos/duelView'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { getDuelStandings, getMyDuelSeason } from '@/features/duelos/rankingQueries'
import { getMyOpenDuels, getMyRankingContext } from '@/features/duelos/duelViewQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { DuelosHome } from '@/features/duelos/DuelosHome'

export default async function DuelosPage({
  searchParams,
}: {
  searchParams: { esporte?: string; recorte?: string }
}) {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const [profile, ctx, duels] = await Promise.all([
    getMyDuelProfile(user.id),
    getMyRankingContext(user.id),
    getMyOpenDuels(user.id),
  ])
  if (!profile) redirect('/liga/duelos/entrar')

  const filters = rankingFilters(searchParams, { sports: profile.sports, city: ctx.city, arenas: ctx.arenas })
  const [season, ranking] = await Promise.all([
    getMyDuelSeason(user.id, filters.sport, 'singles'),
    getDuelStandings({ sport: filters.sport, format: 'singles', scope: filters.scope }),
  ])

  const now = new Date()
  const { needsYou, others } = pendingForViewer(duels, user.id, now)

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader />
      <div className="px-4 py-4">
        <DuelosHome
          viewerId={user.id}
          nowIso={now.toISOString()}
          season={season}
          seasonBounds={quarterBounds(now)}
          needsYou={needsYou}
          others={others}
          ranking={ranking}
          filters={{ sport: filters.sport, scopeKey: filters.scopeKey, city: ctx.city, arenas: ctx.arenas }}
        />
      </div>
    </div>
  )
}
