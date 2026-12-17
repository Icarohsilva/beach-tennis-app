// features/duelos/rankingQueries.ts
// Ranking, temporada e retrospecto dos Duelos (spec §7 "Ranking" e "Temporada"). Roda por service
// role: as tabelas de duelo têm RLS sem policy. Só saem os campos públicos prometidos no aceite
// (nome, foto, cidade, esportes, arenas listadas, posição); telefone, e-mail, saúde e `birth_date`
// nunca entram num `select` daqui, e `rankingQueries.test.ts` confere o texto de cada select.
//
// NÃO é `'use server'` (mesmo motivo de `searchQueries.ts`): `getMyDuelSeason` e `getDuelHistory`
// recebem `userId`, e uma server action exportada deixaria o navegador pedir o de outra pessoa.
// Quem expõe isto cria a action à parte e passa o id de `getAuthUser()`.
//
// FALHA FECHADO: erro de leitura lança, nunca vira lista vazia ou campo sem o filtro de quem saiu.
// A exceção é o enfeite do cartão (arenas): se cair, o cartão sai sem elas e o erro vai ao Sentry.
//
// A ordem e a posição vêm de `rankStandings` (lib/duelos/ranking.ts) sobre o campo de
// `standingsField.ts`, o mesmo que o cartão da busca usa.
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { DUEL_SPORTS, isDuelSport, type DuelFormat, type DuelSport } from '@/lib/duelos/rules'
import { championEligible, pointsToNext, rankStandings } from '@/lib/duelos/ranking'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { readArenas } from '@/features/duelos/searchQueries'
import {
  keepActivePlayers,
  one,
  readRankedField,
  readSeasonStandings,
  resolveSeasonId,
  type Admin,
  type FieldRow,
  type PageResult,
} from '@/features/duelos/standingsField'

/** Nome mostrado de quem saiu dos Duelos ou teve a conta apagada (spec §7: sem nome nem foto). */
export const REMOVED_PLAYER_NAME = 'Jogador removido'

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 100

export type DuelRankScope = { kind: 'br' } | { kind: 'city'; city: string } | { kind: 'arena'; orgId: string }

function toCard(r: FieldRow & { position: number }, arenas: string[]): DuelPlayerCard {
  return {
    id: r.profile_id,
    name: r.name,
    avatarUrl: r.avatarUrl,
    city: r.city,
    sports: r.sports,
    arenas,
    rank: { position: r.position, points: r.points },
  }
}

/** Quem tem vínculo ativo na arena `orgId`, se ela for listada e ativa (a régua do Explorar). */
async function readArenaMemberIds(admin: Admin, orgId: string): Promise<Set<string>> {
  const rows = await fetchAllPages<{ user_id: string }>(
    (from, to) =>
      admin
        .from('memberships')
        .select('user_id, organizations!inner(id)')
        .eq('organization_id', orgId)
        .is('archived_at', null)
        .eq('organizations.is_listed', true)
        .eq('organizations.status', 'active')
        .order('id', { ascending: true })
        .range(from, to) as unknown as PageResult<{ user_id: string }>,
    { label: 'duelos/ranking.arena-members' },
  )
  return new Set(rows.map((r) => r.user_id))
}

/**
 * A tabela de um esporte × formato. `scope` recorta o campo: Brasil (todos), cidade (cidade igual,
 * sem diferenciar maiúscula) ou arena (vínculo ativo numa arena listada). A posição é DENTRO do
 * recorte: o 1º da arena é 1º na arena, mesmo que seja o 40º do Brasil. Sem `seasonId` usa a
 * temporada corrente. `limit` (padrão 50, teto 100) corta DEPOIS de ordenar.
 */
export async function getDuelStandings(input: {
  sport: DuelSport
  format: DuelFormat
  scope: DuelRankScope
  seasonId?: string
  limit?: number
}): Promise<DuelPlayerCard[]> {
  const { sport, format, scope } = input
  if (!isDuelSport(sport)) return []
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIMIT) || DEFAULT_LIMIT, 1), MAX_LIMIT)
  const admin = createAdminClient()

  const seasonId = await resolveSeasonId(admin, input.seasonId)
  if (!seasonId) return []

  const members = scope.kind === 'arena' ? await readArenaMemberIds(admin, scope.orgId) : null
  if (members && members.size === 0) return []

  const rows = await readSeasonStandings(admin, seasonId, { sport, format })
  const scoped = members ? rows.filter((r) => members.has(r.profile_id)) : rows
  let field = await keepActivePlayers(admin, scoped)
  if (scope.kind === 'city') {
    const city = scope.city.trim().toLocaleLowerCase('pt-BR')
    field = city === '' ? [] : field.filter((r) => (r.city ?? '').trim().toLocaleLowerCase('pt-BR') === city)
  }
  const top = rankStandings(field).slice(0, limit)
  if (top.length === 0) return []

  let arenas = new Map<string, string[]>()
  try {
    arenas = await readArenas(admin, top.map((r) => r.profile_id))
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e))
    console.error('[duelos/ranking.arenas]', err.message)
    Sentry.captureException(err, { tags: { feature: 'duelos', scope: 'ranking.arenas' } })
  }
  return top.map((r) => toCard(r, arenas.get(r.profile_id) ?? []))
}

/**
 * Minha temporada corrente num esporte × formato. `position` é entre TODOS do campo (Brasil), com
 * o `total` ao lado. Sem linha no cache (ou sem temporada, ou fora dos Duelos): `position: null`,
 * zeros e `pointsToNext: null`. `pointsToNext` = pontos para ultrapassar quem está logo acima
 * (`null` para o 1º).
 */
export async function getMyDuelSeason(
  userId: string,
  sport: DuelSport,
  format: DuelFormat,
): Promise<{
  position: number | null
  total: number
  points: number
  wins: number
  losses: number
  pointsToNext: number | null
}> {
  const empty = { position: null, total: 0, points: 0, wins: 0, losses: 0, pointsToNext: null }
  if (typeof userId !== 'string' || userId === '' || !isDuelSport(sport)) return empty
  const admin = createAdminClient()
  const seasonId = await resolveSeasonId(admin)
  if (!seasonId) return empty

  const field = await readRankedField(admin, seasonId, sport, format)
  const mine = field.find((r) => r.profile_id === userId)
  if (!mine) return { ...empty, total: field.length }
  return {
    position: mine.position,
    total: field.length,
    points: mine.points,
    wins: mine.wins,
    losses: mine.losses,
    pointsToNext: pointsToNext(field, (r) => r.profile_id === userId),
  }
}

interface SeatRow {
  duel_id: string
  side: 'A' | 'B'
  duels: { status: string; ranked: boolean } | Array<{ status: string; ranked: boolean }> | null
}
interface ResultRow {
  duel_id: string
  score_a: number
  score_b: number
}
interface OpponentSeat {
  duel_id: string
  side: 'A' | 'B'
  profile_id: string | null
}

/**
 * Retrospecto de sempre da pessoa: duelos CONFIRMADOS (`duels.status = 'finished'` com placar
 * `confirmed`); expirado, contestado e cancelado não contam.
 *
 * Decisão: `wins`/`losses` somam TODOS os confirmados, valendo ou amistoso (é o retrospecto, não o
 * ponto), e `ranked`/`friendly` são a divisão do mesmo total (`ranked + friendly = wins + losses`).
 * Quem quer só os valendo lê as linhas da temporada (`getMyDuelSeason`).
 *
 * `byOpponent` tem uma linha por ADVERSÁRIO (o lado oposto; em dupla, cada um dos dois). Parceiro
 * não é adversário e não aparece. Quem saiu dos Duelos, teve a conta apagada ou perdeu a vaga
 * (`profile_id` nulo) vira UMA linha agregada `Jogador removido` com `opponentId: null`. Ordenado
 * por mais confrontos, depois nome.
 */
export async function getDuelHistory(userId: string): Promise<{
  wins: number
  losses: number
  byOpponent: { opponentId: string | null; name: string; avatarUrl: string | null; wins: number; losses: number }[]
  ranked: number
  friendly: number
}> {
  const out = { wins: 0, losses: 0, byOpponent: [] as { opponentId: string | null; name: string; avatarUrl: string | null; wins: number; losses: number }[], ranked: 0, friendly: 0 }
  if (typeof userId !== 'string' || userId === '') return out
  const admin = createAdminClient()

  const seats = await fetchAllPages<SeatRow>(
    (from, to) =>
      admin
        .from('duel_seats')
        .select('duel_id, side, duels!inner(status, ranked)')
        .eq('profile_id', userId)
        .eq('status', 'accepted')
        .eq('duels.status', 'finished')
        .order('duel_id', { ascending: true })
        .range(from, to) as unknown as PageResult<SeatRow>,
    { label: 'duelos/history.seats' },
  )
  if (seats.length === 0) return out

  const duelIds = seats.map((s) => s.duel_id)
  const results = new Map<string, ResultRow>()
  const others: OpponentSeat[] = []
  const othersByDuel = new Map<string, OpponentSeat[]>()
  for (const batch of chunk(duelIds, IN_CHUNK_SIZE)) {
    const [res, opp] = await Promise.all([
      fetchAllPages<ResultRow>(
        (from, to) =>
          admin
            .from('duel_results')
            .select('duel_id, score_a, score_b')
            .in('duel_id', batch)
            .eq('status', 'confirmed')
            .order('duel_id', { ascending: true })
            .range(from, to) as unknown as PageResult<ResultRow>,
        { label: 'duelos/history.results' },
      ),
      fetchAllPages<OpponentSeat & { id: string }>(
        (from, to) =>
          admin
            .from('duel_seats')
            .select('id, duel_id, side, profile_id')
            .in('duel_id', batch)
            .eq('status', 'accepted')
            .order('id', { ascending: true })
            .range(from, to) as unknown as PageResult<OpponentSeat & { id: string }>,
        { label: 'duelos/history.opponents' },
      ),
    ])
    for (const r of res) results.set(r.duel_id, r)
    others.push(...opp)
  }
  for (const o of others) othersByDuel.set(o.duel_id, [...(othersByDuel.get(o.duel_id) ?? []), o])

  // Quem entre os adversários ainda está nos Duelos: leva o nome; o resto vira "removido".
  const opponentIdsRaw = new Set<string>()
  const mySide = new Map(seats.map((s) => [s.duel_id, s.side]))
  for (const o of others) {
    if (o.profile_id && o.side !== mySide.get(o.duel_id)) opponentIdsRaw.add(o.profile_id)
  }
  const names = new Map<string, string>()
  const avatars = new Map<string, string | null>()
  const idList = Array.from(opponentIdsRaw)
  if (idList.length > 0) {
    const asRows = idList.map((id) => ({ profile_id: id, sport: '', format: '', points: 0, wins: 0, losses: 0 }))
    for (const a of await keepActivePlayers(admin, asRows)) {
      names.set(a.profile_id, a.name)
      avatars.set(a.profile_id, a.avatarUrl)
    }
  }

  type Tally = { opponentId: string | null; name: string; avatarUrl: string | null; wins: number; losses: number }
  const tallies = new Map<string, Tally>()
  const REMOVED = 'removed'
  const tally = (key: string, make: () => Tally, won: boolean) => {
    const t = tallies.get(key) ?? make()
    if (won) t.wins += 1
    else t.losses += 1
    tallies.set(key, t)
  }

  for (const s of seats) {
    const result = results.get(s.duel_id)
    if (!result) continue // finished sem placar confirmado não deveria existir; não conta
    const duel = one(s.duels)
    const won = (s.side === 'A') === (result.score_a > result.score_b)
    if (won) out.wins += 1
    else out.losses += 1
    if (duel?.ranked) out.ranked += 1
    else out.friendly += 1
    // "Removido" conta UMA vez por duelo, mesmo que os dois adversários da dupla tenham saído.
    let removedCounted = false
    for (const o of othersByDuel.get(s.duel_id) ?? []) {
      if (o.side === s.side) continue
      if (o.profile_id && names.has(o.profile_id)) {
        tally(o.profile_id, () => ({ opponentId: o.profile_id, name: names.get(o.profile_id!)!, avatarUrl: avatars.get(o.profile_id!) ?? null, wins: 0, losses: 0 }), won)
      } else if (!removedCounted) {
        removedCounted = true
        tally(REMOVED, () => ({ opponentId: null, name: REMOVED_PLAYER_NAME, avatarUrl: null, wins: 0, losses: 0 }), won)
      }
    }
  }

  out.byOpponent = Array.from(tallies.values()).sort(
    (a, b) => b.wins + b.losses - (a.wins + a.losses) || a.name.localeCompare(b.name, 'pt-BR'),
  )
  return out
}

export interface HeadToHeadGame {
  duelId: string
  won: boolean
  /** Placar do ponto de vista de quem olha: meus games/pontos e os dele. */
  mine: number
  theirs: number
  ranked: boolean
  sport: string
  format: string
  /** Quando o placar foi confirmado (ou, sem isso, quando o duelo foi criado). */
  playedAt: string | null
}

export interface HeadToHead {
  opponent: { id: string; name: string; avatarUrl: string | null }
  wins: number
  losses: number
  games: HeadToHeadGame[]
}

interface H2hSeat {
  duel_id: string
  side: 'A' | 'B'
  duels: { ranked: boolean; sport: string; format: string; created_at: string | null } | { ranked: boolean; sport: string; format: string; created_at: string | null }[] | null
}

/**
 * Confronto direto: os duelos CONFIRMADOS entre `userId` e `opponentId` (lados opostos; parceiro
 * não é adversário), do mais novo ao mais antigo, cortados em `limit`, e o placar do par (que conta
 * TODOS, não só os `limit` mostrados). Valendo ou amistoso, como o retrospecto.
 *
 * `null` quando o adversário não está mais nos Duelos (mesma régua do ranking: quem saiu some, nem
 * o nome sai) ou quando não existe confronto confirmado: a página vira 404 e o id na URL não
 * confirma que a pessoa existe. Falha de leitura lança (fecha no erro).
 */
export async function getHeadToHead(userId: string, opponentId: string, limit = 20): Promise<HeadToHead | null> {
  if (typeof userId !== 'string' || userId === '' || typeof opponentId !== 'string' || opponentId === '' || userId === opponentId) return null
  const admin = createAdminClient()

  const mine = await fetchAllPages<H2hSeat>(
    (from, to) =>
      admin
        .from('duel_seats')
        .select('duel_id, side, duels!inner(status, ranked, sport, format, created_at)')
        .eq('profile_id', userId)
        .eq('status', 'accepted')
        .eq('duels.status', 'finished')
        .order('duel_id', { ascending: true })
        .range(from, to) as unknown as PageResult<H2hSeat>,
    { label: 'duelos/h2h.mine' },
  )
  if (mine.length === 0) return null

  const mySide = new Map(mine.map((s) => [s.duel_id, s.side]))
  const against: string[] = []
  for (const batch of chunk(mine.map((s) => s.duel_id), IN_CHUNK_SIZE)) {
    const theirs = await fetchAllPages<{ id: string; duel_id: string; side: 'A' | 'B' }>(
      (from, to) =>
        admin
          .from('duel_seats')
          .select('id, duel_id, side')
          .in('duel_id', batch)
          .eq('profile_id', opponentId)
          .eq('status', 'accepted')
          .order('id', { ascending: true })
          .range(from, to) as unknown as PageResult<{ id: string; duel_id: string; side: 'A' | 'B' }>,
      { label: 'duelos/h2h.theirs' },
    )
    for (const t of theirs) if (t.side !== mySide.get(t.duel_id)) against.push(t.duel_id)
  }
  if (against.length === 0) return null

  const active = await keepActivePlayers(admin, [{ profile_id: opponentId, sport: '', format: '', points: 0, wins: 0, losses: 0 }])
  const player = active[0]
  if (!player) return null

  const results = new Map<string, ResultRow & { resolved_at: string | null }>()
  for (const batch of chunk(against, IN_CHUNK_SIZE)) {
    const rows = await fetchAllPages<ResultRow & { resolved_at: string | null }>(
      (from, to) =>
        admin
          .from('duel_results')
          .select('duel_id, score_a, score_b, resolved_at')
          .in('duel_id', batch)
          .eq('status', 'confirmed')
          .order('duel_id', { ascending: true })
          .range(from, to) as unknown as PageResult<ResultRow & { resolved_at: string | null }>,
      { label: 'duelos/h2h.results' },
    )
    for (const r of rows) results.set(r.duel_id, r)
  }

  const seatByDuel = new Map(mine.map((s) => [s.duel_id, s]))
  const games: HeadToHeadGame[] = []
  for (const duelId of Array.from(new Set(against))) {
    const result = results.get(duelId)
    const seat = seatByDuel.get(duelId)
    if (!result || !seat) continue
    const duel = one(seat.duels)
    const iAmA = seat.side === 'A'
    const mineScore = iAmA ? result.score_a : result.score_b
    const theirScore = iAmA ? result.score_b : result.score_a
    games.push({
      duelId,
      won: mineScore > theirScore,
      mine: mineScore,
      theirs: theirScore,
      ranked: !!duel?.ranked,
      sport: duel?.sport ?? '',
      format: duel?.format ?? '',
      playedAt: result.resolved_at ?? duel?.created_at ?? null,
    })
  }
  if (games.length === 0) return null
  games.sort((a, b) => (b.playedAt ?? '').localeCompare(a.playedAt ?? '') || b.duelId.localeCompare(a.duelId))
  const wins = games.filter((g) => g.won).length
  return {
    opponent: { id: player.profile_id, name: player.name, avatarUrl: player.avatarUrl },
    wins,
    losses: games.length - wins,
    games: games.slice(0, Math.max(1, limit)),
  }
}

/**
 * Campeão de cada esporte × formato de uma temporada (a leitura é por `seasonId`, então serve ao
 * histórico). Só concorre quem está ativo nos Duelos hoje e tem ao menos `championMinDuels` duelos
 * valendo confirmados NA temporada (`wins + losses` do cache). O campeão é o primeiro da ordem de
 * `rankStandings` ENTRE OS ELEGÍVEIS: um líder com 3 duelos não trava o título de quem tem 6.
 * Empate total nos três critérios resolve pelo menor `profile_id` (determinístico). Esporte ×
 * formato sem elegível não aparece.
 */
export async function getSeasonChampions(
  seasonId: string,
): Promise<{ sport: DuelSport; format: DuelFormat; player: DuelPlayerCard }[]> {
  if (typeof seasonId !== 'string' || seasonId === '') return []
  const admin = createAdminClient()
  const all = await readSeasonStandings(admin, seasonId)
  const eligible = all.filter((r) => isDuelSport(r.sport) && championEligible(r.wins + r.losses))
  if (eligible.length === 0) return []
  const field = await keepActivePlayers(admin, eligible) // já vem ordenado por profile_id

  const groups = new Map<string, FieldRow[]>()
  for (const r of field) {
    const key = `${r.sport}|${r.format}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const winners: Array<{ sport: DuelSport; format: DuelFormat; row: FieldRow & { position: number } }> = []
  for (const [key, rows] of Array.from(groups.entries())) {
    const [sport, format] = key.split('|') as [DuelSport, DuelFormat]
    const first = rankStandings(rows)[0]
    if (first) winners.push({ sport, format, row: first })
  }
  winners.sort(
    (a, b) =>
      DUEL_SPORTS.indexOf(a.sport) - DUEL_SPORTS.indexOf(b.sport) || a.format.localeCompare(b.format),
  )
  if (winners.length === 0) return []

  let arenas = new Map<string, string[]>()
  try {
    arenas = await readArenas(admin, Array.from(new Set(winners.map((w) => w.row.profile_id))))
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e))
    console.error('[duelos/ranking.arenas]', err.message)
    Sentry.captureException(err, { tags: { feature: 'duelos', scope: 'ranking.arenas' } })
  }
  return winners.map((w) => ({ sport: w.sport, format: w.format, player: toCard(w.row, arenas.get(w.row.profile_id) ?? []) }))
}
