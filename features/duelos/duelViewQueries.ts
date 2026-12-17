// features/duelos/duelViewQueries.ts
// Leituras das telas dos Duelos para QUEM ESTÁ LOGADO: meus duelos abertos, um duelo (só para quem
// joga), o estado do meu aceite e o meu contexto de ranking (cidade e arenas listadas).
//
// NÃO é `'use server'` (mesmo motivo de `rankingQueries.ts`): tudo recebe `userId`, e uma action
// exportada deixaria o navegador pedir o de outra pessoa. As páginas passam o id de `getAuthUser()`.
// Roda por service role (as tabelas dos Duelos têm RLS sem policy). Dos outros jogadores só saem
// nome e foto, e só de quem divide o duelo com quem olha; quem saiu dos Duelos ou apagou a conta
// vira "Jogador removido". O token do convite nunca sai daqui: a tela recebe só `hasLink`.
//
// FALHA FECHADO: erro de leitura lança (a página cai no erro do Next), nunca vira duelo sem vaga.
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { requestCache } from '@/lib/utils/requestCache'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { isDuelSport, type DuelSport, type DuelStatus } from '@/lib/duelos/rules'
import { canViewDuel, mixedNeedGenders, type DuelInfo, type DuelSeatInfo } from '@/lib/duelos/duelView'
import type { Gender } from '@/types'
import { one, type Admin, type PageResult } from '@/features/duelos/standingsField'
import { REMOVED_PLAYER_NAME } from '@/features/duelos/rankingQueries'

const OPEN: DuelStatus[] = ['pending_seats', 'scheduled', 'awaiting_confirmation']

function fail(label: string, error: { message: string }): never {
  throw new Error(`[duelos/${label}] ${error.message}`)
}

interface DuelRow {
  id: string
  sport: string
  format: DuelInfo['format']
  ranked: boolean
  scoring_mode: DuelInfo['scoringMode']
  scoring_target: number
  when_where: string | null
  created_by: string | null
  status: DuelStatus
  expires_at: string | null
  created_at: string
}

interface SeatRow {
  id: string
  duel_id: string
  side: 'A' | 'B'
  seat: 1 | 2
  status: DuelSeatInfo['status']
  expires_at: string | null
  profile_id: string | null
  invited_at: string | null
  invite_token: string | null
}

interface ResultRow {
  duel_id: string
  submitted_by: string | null
  submitted_side: string | null
  score_a: number
  score_b: number
  status: NonNullable<DuelInfo['result']>['status']
  confirm_by: string
}

async function inChunks<T>(ids: string[], read: (batch: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, label: string): Promise<T[]> {
  const out: T[] = []
  for (const batch of chunk(ids, IN_CHUNK_SIZE)) {
    const { data, error } = await read(batch)
    if (error) fail(label, error)
    out.push(...(data ?? []))
  }
  return out
}

/** Monta os duelos da tela (vagas com nome público, placar, meus pontos) a partir dos ids. */
async function loadDuelInfos(admin: Admin, duelIds: string[], viewerId: string): Promise<DuelInfo[]> {
  if (duelIds.length === 0) return []
  const [duels, seats, results, points] = await Promise.all([
    inChunks<DuelRow>(
      duelIds,
      (b) =>
        admin
          .from('duels')
          .select('id, sport, format, ranked, scoring_mode, scoring_target, when_where, created_by, status, expires_at, created_at')
          .in('id', b),
      'view.duels',
    ),
    inChunks<SeatRow>(
      duelIds,
      (b) =>
        admin
          .from('duel_seats')
          .select('id, duel_id, side, seat, status, expires_at, profile_id, invited_at, invite_token')
          .in('duel_id', b),
      'view.seats',
    ),
    inChunks<ResultRow>(
      duelIds,
      (b) =>
        admin
          .from('duel_results')
          .select('duel_id, submitted_by, submitted_side, score_a, score_b, status, confirm_by')
          .in('duel_id', b),
      'view.results',
    ),
    inChunks<{ duel_id: string; points: number; capped: boolean }>(
      duelIds,
      (b) => admin.from('duel_points').select('duel_id, points, capped').eq('profile_id', viewerId).in('duel_id', b),
      'view.points',
    ),
  ])

  const people = Array.from(new Set(seats.map((s) => s.profile_id).filter((id): id is string => !!id)))
  const [profiles, duelProfiles] = await Promise.all([
    inChunks<{ id: string; full_name: string | null; avatar_url: string | null; deleted_at: string | null; gender: string | null }>(
      people,
      (b) => admin.from('profiles').select('id, full_name, avatar_url, deleted_at, gender').in('id', b),
      'view.profiles',
    ),
    inChunks<{ profile_id: string; left_at: string | null }>(
      people,
      (b) => admin.from('duel_profiles').select('profile_id, left_at').in('profile_id', b),
      'view.duel-profiles',
    ),
  ])
  const left = new Set(duelProfiles.filter((p) => p.left_at !== null).map((p) => p.profile_id))
  const present = new Set(duelProfiles.map((p) => p.profile_id))
  const person = new Map(profiles.map((p) => [p.id, p]))

  function publicName(id: string): { name: string; avatarUrl: string | null } {
    const p = person.get(id)
    const removed = id !== viewerId && (!p || p.deleted_at !== null || left.has(id) || !present.has(id))
    if (removed) return { name: REMOVED_PLAYER_NAME, avatarUrl: null }
    return { name: p?.full_name?.trim() || 'Jogador', avatarUrl: p?.avatar_url ?? null }
  }

  const seatsByDuel = new Map<string, DuelSeatInfo[]>()
  for (const s of seats) {
    const who = s.profile_id ? publicName(s.profile_id) : { name: null, avatarUrl: null }
    const list = seatsByDuel.get(s.duel_id) ?? []
    list.push({
      id: s.id,
      side: s.side,
      seat: s.seat,
      status: s.status,
      expiresAt: s.expires_at,
      profileId: s.profile_id,
      name: who.name,
      avatarUrl: who.avatarUrl,
      invitedAt: s.invited_at,
      hasLink: s.invite_token !== null,
    })
    seatsByDuel.set(s.duel_id, list)
  }
  // Mista: o gênero que cada vaga pede, só para a busca filtrar. O gênero em si não vai à tela.
  const mixedDuels = new Set(duels.filter((d) => d.format === 'mixed').map((d) => d.id))
  if (mixedDuels.size > 0) {
    const genders = new Map<string, Gender | null>(
      profiles.map((p) => [p.id, p.gender === 'M' || p.gender === 'F' ? p.gender : null]),
    )
    const now = new Date()
    for (const id of Array.from(mixedDuels)) {
      const list = seatsByDuel.get(id) ?? []
      const need = mixedNeedGenders(list, genders, now)
      for (const seat of list) seat.needGender = need.get(seat.id) ?? null
    }
  }
  const resultByDuel = new Map(results.map((r) => [r.duel_id, r]))
  const pointsByDuel = new Map(points.map((p) => [p.duel_id, p]))

  return duels
    .map((d): DuelInfo => {
      const r = resultByDuel.get(d.id)
      const p = pointsByDuel.get(d.id)
      return {
        id: d.id,
        sport: d.sport,
        format: d.format,
        ranked: d.ranked,
        scoringMode: d.scoring_mode,
        scoringTarget: d.scoring_target,
        whenWhere: d.when_where,
        createdBy: d.created_by,
        status: d.status,
        expiresAt: d.expires_at,
        createdAt: d.created_at,
        seats: (seatsByDuel.get(d.id) ?? []).sort((a, b) => a.side.localeCompare(b.side) || a.seat - b.seat),
        result: r
          ? {
              submittedBy: r.submitted_by,
              submittedSide: r.submitted_side === 'A' || r.submitted_side === 'B' ? r.submitted_side : null,
              scoreA: r.score_a,
              scoreB: r.score_b,
              status: r.status,
              confirmBy: r.confirm_by,
            }
          : null,
        myPoints: p ? { points: p.points, capped: p.capped } : null,
      }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * Meus duelos abertos (esperando jogadores, agendados ou com placar a confirmar), em que tenho vaga
 * convidada ou aceita. O criador sempre tem a vaga A1 aceita, então a mesma leitura cobre os meus.
 */
export async function getMyOpenDuels(userId: string): Promise<DuelInfo[]> {
  if (!userId) return []
  const admin = createAdminClient()
  type Row = { duel_id: string; duels: { status: string } | Array<{ status: string }> | null }
  const rows = await fetchAllPages<Row>(
    (from, to) =>
      admin
        .from('duel_seats')
        .select('duel_id, duels!inner(status)')
        .eq('profile_id', userId)
        .in('status', ['invited', 'accepted'])
        .in('duels.status', OPEN)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PageResult<Row>,
    { label: 'duelos/view.my-open' },
  )
  const ids = Array.from(new Set(rows.filter((r) => one(r.duels)).map((r) => r.duel_id)))
  return loadDuelInfos(admin, ids, userId)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Um duelo, só para quem o joga (criador ou vaga convidada/aceita). Qualquer outro caso: `null`. */
export async function getDuelForViewer(userId: string, duelId: string): Promise<DuelInfo | null> {
  if (!userId || typeof duelId !== 'string' || !UUID.test(duelId)) return null
  const [duel] = await loadDuelInfos(createAdminClient(), [duelId], userId)
  if (!duel || !canViewDuel(duel, userId)) return null
  return duel
}

export type DuelEntryState = 'active' | 'never' | 'left' | 'stale_terms'

/**
 * Em que pé está o aceite de quem olha: nunca entrou, saiu, aceitou uma versão antiga dos termos
 * ou está dentro. Separado de `getMyDuelProfile` (que só diz dentro/fora) porque a tela de entrada
 * fala diferente com cada um. Devolve os esportes já escolhidos para pré-marcar; a data de
 * nascimento nunca sai.
 */
export const getDuelEntryState = requestCache(async function getDuelEntryState(
  userId: string,
): Promise<{ state: DuelEntryState; sports: DuelSport[] }> {
  const { data, error } = await createAdminClient()
    .from('duel_profiles')
    .select('sports, terms_version, left_at')
    .eq('profile_id', userId)
    .maybeSingle()
  if (error) fail('view.entry-state', error)
  const row = data as { sports: string[] | null; terms_version: string; left_at: string | null } | null
  if (!row) return { state: 'never', sports: [] }
  const sports = (row.sports ?? []).filter(isDuelSport)
  if (row.left_at) return { state: 'left', sports }
  if (row.terms_version !== DUEL_TERMS_VERSION) return { state: 'stale_terms', sports }
  return { state: 'active', sports }
})

/** Cidade do perfil e arenas listadas com vínculo ativo de quem olha (recortes do ranking). */
export async function getMyRankingContext(
  userId: string,
): Promise<{ city: string | null; arenas: { id: string; name: string }[] }> {
  const admin = createAdminClient()
  type Row = { organization_id: string; organizations: { name: string | null } | Array<{ name: string | null }> | null }
  const [{ data: profile, error }, { data: memberships, error: mError }] = await Promise.all([
    admin.from('profiles').select('city').eq('id', userId).maybeSingle(),
    // vínculos de uma pessoa: teto natural, leitura direta
    admin
      .from('memberships')
      .select('organization_id, organizations!inner(name)')
      .eq('user_id', userId)
      .is('archived_at', null)
      .eq('organizations.is_listed', true)
      .eq('organizations.status', 'active'),
  ])
  if (error) fail('view.city', error)
  if (mError) fail('view.arenas', mError)
  const seen = new Map<string, string>()
  for (const m of (memberships ?? []) as Row[]) {
    const name = one(m.organizations)?.name
    if (name && !seen.has(m.organization_id)) seen.set(m.organization_id, name)
  }
  return {
    city: ((profile as { city: string | null } | null)?.city ?? '').trim() || null,
    arenas: Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  }
}

/**
 * O gênero de quem olha (a tela de Desafiar precisa dele na mista: sem gênero não cria, e a busca
 * do parceiro pede o oposto). `null` = em branco. Só o da própria pessoa.
 */
export async function getMyGender(userId: string): Promise<Gender | null> {
  if (!userId) return null
  const admin = createAdminClient()
  const { data, error } = await admin.from('profiles').select('gender').eq('id', userId).maybeSingle()
  if (error) fail('view.gender', error)
  const g = (data as { gender: string | null } | null)?.gender
  return g === 'M' || g === 'F' ? g : null
}
