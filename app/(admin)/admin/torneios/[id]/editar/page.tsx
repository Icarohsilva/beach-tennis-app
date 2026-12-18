// app/(admin)/admin/torneios/[id]/editar/page.tsx
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { resolveTournamentContent } from '@/lib/torneios/content'
import { sortPrizes, type PrizeRow } from '@/lib/torneios/prizes'
import { TournamentContentForm } from './TournamentContentForm'
import { TournamentPrizesCard } from './TournamentPrizesCard'
import { TournamentPairGendersCard } from './TournamentPairGendersCard'
import { TournamentShirtsCard } from './TournamentShirtsCard'
import { TournamentLevelCard } from './TournamentLevelCard'
import { parseLevelLock } from '@/lib/niveis/levelLock'
import { TournamentCourtsCard } from './TournamentCourtsCard'
import { listSpaces } from '@/features/espacos/queries'
import { TournamentDrawRulesCard } from './TournamentDrawRulesCard'
import type { StudentLevel } from '@/types'
import type { PairGenders } from '@/types'

interface PageProps { params: { id: string } }

export default async function EditarTorneioPage({ params }: PageProps) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  if (!orgId) notFound()

  const { data: tournament } = await adminClient
    .from('tournaments')
    .select('id, name, date, description, rules, venue, start_time, registration_deadline, event_id, allowed_pair_genders, participant_type, shirt_sizes_enabled, shirt_names_enabled, level, level_lock, status, sport, format, draw_no_male_pairs, draw_same_type, court_numbers, end_time')
    .eq('id', params.id)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!tournament) notFound()

  const { count: entryCount } = await adminClient
    .from('tournament_entries')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', params.id)

  const { count: matchCount } = await adminClient
    .from('tournament_matches')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', params.id)

  const { data: event } = tournament.event_id
    ? await adminClient
        .from('tournament_events')
        .select('name, slug, description, rules, venue')
        .eq('id', tournament.event_id as string)
        .maybeSingle()
    : { data: null }

  const resolved = resolveTournamentContent({
    tournament: {
      description: tournament.description as string | null,
      rules: tournament.rules as string | null,
      venue: tournament.venue as string | null,
    },
    event: event
      ? {
          name: event.name as string,
          slug: event.slug as string,
          description: event.description as string | null,
          rules: event.rules as string | null,
          venue: event.venue as string | null,
        }
      : null,
  })

  const { data: prizesRaw } = await adminClient
    .from('tournament_prizes')
    .select('id, kind, position, description, value_cents, delivered_at')
    .eq('tournament_id', params.id)
    .order('position', { ascending: true })
  const prizes = sortPrizes((prizesRaw ?? []) as PrizeRow[])

  const spaces = await listSpaces(adminClient, orgId, { includeInactive: true })

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <Link
        href={`/admin/torneios/${params.id}`}
        className="flex items-center gap-1 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft size={16} />
        Voltar ao torneio
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-white">Configurar torneio</h1>
        <p className="text-slate-400 mt-1 text-sm">{tournament.name as string}</p>
      </div>

      <TournamentContentForm
        key={`c-${tournament.start_time}-${tournament.end_time}-${((tournament.court_numbers as number[] | null) ?? []).join(',')}`}
        hasCourts={((tournament.court_numbers as number[] | null) ?? []).length > 0}
        tournamentId={params.id}
        tournamentDate={tournament.date as string}
        own={{
          description: tournament.description as string | null,
          rules: tournament.rules as string | null,
          venue: tournament.venue as string | null,
          start_time: tournament.start_time as string | null,
          registration_deadline: tournament.registration_deadline as string | null,
        }}
        resolved={resolved}
      />

      <TournamentCourtsCard
        key={`q-${tournament.start_time}-${tournament.end_time}-${((tournament.court_numbers as number[] | null) ?? []).join(',')}`}
        tournamentId={params.id}
        tournamentDate={tournament.date as string}
        spaces={spaces}
        initialCourts={(tournament.court_numbers as number[] | null) ?? []}
        initialStart={((tournament.start_time as string | null) ?? '').slice(0, 5)}
        initialEnd={((tournament.end_time as string | null) ?? '').slice(0, 5)}
      />

      <TournamentPairGendersCard
        tournamentId={params.id}
        allowedPairGenders={(tournament.allowed_pair_genders as PairGenders[] | null) ?? []}
        participantType={tournament.participant_type as 'individual' | 'dupla_fixa' | 'dupla_revezando'}
        hasEntries={(entryCount ?? 0) > 0}
      />

      {((tournament.format as string | null) ?? 'americano') === 'americano' && (
        <TournamentDrawRulesCard
          tournamentId={params.id}
          initialRule={
            tournament.draw_no_male_pairs ? 'no_male_pairs' : tournament.draw_same_type ? 'same_type' : 'free'
          }
          hasMatches={(matchCount ?? 0) > 0}
        />
      )}

      <TournamentLevelCard
        tournamentId={params.id}
        initialLevel={(tournament.level as StudentLevel | null) ?? 'iniciante'}
        initialLock={parseLevelLock(tournament.level_lock)}
        lockEditable={tournament.status === 'draft' || tournament.status === 'open'}
        sport={(tournament.sport as string | null) ?? null}
      />

      <TournamentShirtsCard
        tournamentId={params.id}
        initialSizes={Boolean(tournament.shirt_sizes_enabled)}
        initialNames={Boolean(tournament.shirt_names_enabled)}
      />

      <TournamentPrizesCard tournamentId={params.id} initialPrizes={prizes} />
    </div>
  )
}
