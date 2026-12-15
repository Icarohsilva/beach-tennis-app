// features/duelos/searchQueries.ts
// Busca de adversários (spec §7 "Busca", §9 "Segurança e privacidade"). Roda por service role:
// `duel_profiles`, `duel_blocks` e `duel_standings` têm RLS ligada e nenhuma policy, e o dado de
// OUTRA pessoa só sai por aqui, no formato de `DuelPlayerCard` (nome, foto, cidade, esportes,
// arenas listadas, posição). Telefone, e-mail e data de nascimento NUNCA entram num `select` deste
// arquivo, e `searchQueries.test.ts` confere o texto de cada select pedido.
//
// Este arquivo NÃO é `'use server'`: `searchDuelPlayers` recebe `viewerId`, e uma server action
// exportada seria chamável do navegador com o id de qualquer pessoa (a busca então "enxergaria"
// como outra conta, sem os bloqueios dela). Quem expõe a busca ao navegador cria a action num
// arquivo `'use server'` à parte e passa o `viewerId` que veio de `getAuthUser()`, nunca da entrada.
//
// O que decide quem aparece (todos juntos):
//  - `duel_profiles.left_at is null` e o aceite da versão corrente (`terms_version`): sem ele "o perfil
//    não é achável" (spec §9), a mesma régua de `getMyDuelProfile`;
//  - `sports` contém o esporte do duelo;
//  - a identidade não foi apagada (`profiles.deleted_at is null`: o nome já está anonimizado);
//  - não é a própria pessoa e não há bloqueio em NENHUM sentido (`duel_blocks`);
//  - não tem vínculo de dependente em academia nenhuma (ativo ou arquivado, como em `enterDuelos`).
//    Dependente não entra em `duel_profiles` (a action recusa), então esta é a trava de defesa. O
//    "cadastro sem login" também não: não consegue chamar `enterDuelos`, então nunca tem perfil.
//  - com `needGender`, `profiles.gender` igual ao pedido (quem não tem gênero fica de fora).
//
// Custo: o filtro de nome roda no banco (embed `profiles!inner` com `ilike`), a lista de achados é
// lida inteira por `fetchAllPages` (o PostgREST corta em 1.000 linhas, e o teto de 20 só vale DEPOIS
// da ordem por relevância, que é do app) e a checagem de dependentes anda em lotes de
// `IN_CHUNK_SIZE` na ordem final, parando quando junta 20. Só os 20 escolhidos recebem arenas e
// posição.
//
// FALHA: o que decide quem aparece (bloqueios, achados, dependentes) FALHA FECHADO: lança, e a
// busca não devolve lista sem o filtro. Arenas e posição são enfeite do cartão: se a leitura cair, o
// cartão sai sem elas e o erro vai para o Sentry.
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_LIMITS, isDuelSport, type DuelFormat, type DuelSport } from '@/lib/duelos/rules'
import { quarterBounds } from '@/lib/duelos/season'
import {
  excludeBlocked,
  normalizeSearchTerm,
  sortByRelevance,
  type DuelBlock,
  type DuelPlayerCard,
} from '@/lib/duelos/search'
import type { Gender } from '@/types'

type Admin = ReturnType<typeof createAdminClient>
type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/** O embed to-one do PostgREST vem como objeto; aceita lista de um por segurança. */
function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null
  return v ?? null
}

function logFailure(scope: string, error: unknown, extra?: Record<string, unknown>) {
  const err = error instanceof Error ? error : new Error(String((error as { message?: string })?.message ?? error))
  console.error(`[duelos/search.${scope}]`, err.message, extra)
  Sentry.captureException(err, { tags: { feature: 'duelos', scope: `search.${scope}` }, extra })
}

// ---------------------------------------------------------------------------
// Leituras
// ---------------------------------------------------------------------------

/** Bloqueios que envolvem a pessoa, nos dois sentidos: os que ela fez e os que fizeram contra ela. */
async function readBlocks(admin: Admin, viewerId: string): Promise<DuelBlock[]> {
  const [made, received] = await Promise.all([
    fetchAllPages<DuelBlock>(
      (from, to) =>
        admin
          .from('duel_blocks')
          .select('blocker_id, blocked_id')
          .eq('blocker_id', viewerId)
          .order('blocked_id', { ascending: true })
          .range(from, to) as unknown as PageResult<DuelBlock>,
      { label: 'duelos/search.blocks-made' },
    ),
    fetchAllPages<DuelBlock>(
      (from, to) =>
        admin
          .from('duel_blocks')
          .select('blocker_id, blocked_id')
          .eq('blocked_id', viewerId)
          .order('blocker_id', { ascending: true })
          .range(from, to) as unknown as PageResult<DuelBlock>,
      { label: 'duelos/search.blocks-received' },
    ),
  ])
  return [...made, ...received]
}

interface CandidateRow {
  profile_id: string
  sports: string[] | null
  profiles:
    | { full_name: string | null; avatar_url: string | null; city: string | null }
    | Array<{ full_name: string | null; avatar_url: string | null; city: string | null }>
    | null
}

/**
 * Quem casa com o nome, o esporte e o aceite. O nome e o gênero são filtrados NO BANCO pelo embed
 * `profiles!inner` (o `!inner` derruba a linha de `duel_profiles` sem par que passe no filtro).
 * `pattern` é o termo já escapado de `normalizeSearchTerm` dentro de `%...%`.
 */
async function readCandidates(
  admin: Admin,
  args: { viewerId: string; sport: DuelSport; pattern: string; needGender?: Gender },
): Promise<DuelPlayerCard[]> {
  const rows = await fetchAllPages<CandidateRow>(
    (from, to) => {
      let q = admin
        .from('duel_profiles')
        .select('profile_id, sports, profiles!inner(full_name, avatar_url, city)')
        .is('left_at', null)
        .eq('terms_version', DUEL_TERMS_VERSION)
        .contains('sports', [args.sport])
        .neq('profile_id', args.viewerId)
        .is('profiles.deleted_at', null)
        .ilike('profiles.full_name', args.pattern)
      if (args.needGender) q = q.eq('profiles.gender', args.needGender)
      // Ordem estável entre as páginas (a relevância é aplicada depois, no app).
      return q.order('profile_id', { ascending: true }).range(from, to) as unknown as PageResult<CandidateRow>
    },
    { label: 'duelos/search.candidates' },
  )

  const cards: DuelPlayerCard[] = []
  for (const r of rows) {
    const p = one(r.profiles)
    if (!p || !p.full_name) continue
    cards.push({
      id: r.profile_id,
      name: p.full_name,
      avatarUrl: p.avatar_url ?? null,
      city: p.city ?? null,
      sports: (r.sports ?? []).filter(isDuelSport),
      arenas: [],
      rank: null,
    })
  }
  return cards
}

/** Quem, entre `ids`, tem vínculo de dependente em qualquer academia (ativo ou arquivado). */
async function readDependentIds(admin: Admin, ids: string[]): Promise<Set<string>> {
  const rows = await fetchAllPages<{ user_id: string }>(
    (from, to) =>
      admin
        .from('memberships')
        .select('user_id')
        .eq('is_dependent', true)
        .in('user_id', ids)
        .order('id', { ascending: true })
        .range(from, to) as unknown as PageResult<{ user_id: string }>,
    { label: 'duelos/search.dependents' },
  )
  return new Set(rows.map((r) => r.user_id))
}

/**
 * Nomes das arenas de cada pessoa: vínculo ativo (`archived_at is null`) em arena ativa e
 * `is_listed`, a mesma régua do Explorar (`status = 'active'` e `is_listed`). Arena não listada ou
 * suspensa nunca sai (a promessa do aceite é "só as listadas no Explorar"). Sem repetição e em ordem
 * alfabética. Chamada só com os escolhidos (no máximo `searchMaxResults`), então vai numa consulta.
 */
async function readArenas(admin: Admin, ids: string[]): Promise<Map<string, string[]>> {
  type Row = { user_id: string; organizations: { name: string | null } | Array<{ name: string | null }> | null }
  const rows = await fetchAllPages<Row>(
    (from, to) =>
      admin
        .from('memberships')
        .select('user_id, organizations!inner(name)')
        .in('user_id', ids)
        .is('archived_at', null)
        .eq('organizations.is_listed', true)
        .eq('organizations.status', 'active')
        .order('id', { ascending: true })
        .range(from, to) as unknown as PageResult<Row>,
    { label: 'duelos/search.arenas' },
  )
  const names = new Map<string, Set<string>>()
  for (const r of rows) {
    const name = one(r.organizations)?.name
    if (!name) continue
    const set = names.get(r.user_id) ?? new Set<string>()
    set.add(name)
    names.set(r.user_id, set)
  }
  return new Map(
    Array.from(names, ([id, set]) => [id, Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))]),
  )
}

/**
 * Posição e pontos de cada pessoa na temporada CORRENTE (o trimestre de hoje em BRT, o mesmo que a
 * RPC de confirmação grava) para o esporte e o formato do duelo. Barato: uma leitura da temporada,
 * uma das linhas dos escolhidos e um `count` por valor DISTINTO de pontos (nunca `select` + `length`).
 *
 * `position` = 1 + quantas linhas do cache (`duel_standings`) daquele esporte e formato têm MAIS
 * pontos. Duas ressalvas conhecidas: empate divide a posição, e a conta é sobre o cache, então quem
 * saiu dos Duelos e ainda tem linha ocupa posição até a tela de ranking e esta conta passarem a
 * compartilhar o mesmo recorte (ver `rankingQueries.ts`, Task 12).
 */
async function readRanks(
  admin: Admin,
  ids: string[],
  sport: DuelSport,
  format: DuelFormat,
): Promise<Map<string, { position: number | null; points: number }>> {
  const ranks = new Map<string, { position: number | null; points: number }>()

  const { data: season, error: seasonError } = await admin
    .from('duel_seasons')
    .select('id')
    .eq('starts_on', quarterBounds(new Date()).startsOn)
    .maybeSingle()
  if (seasonError) throw new Error(`[duelos/search.season] ${seasonError.message}`)
  if (!season) return ranks // trimestre ainda sem temporada: nada pontuou

  const seasonId = (season as { id: string }).id
  const { data: rows, error } = await admin
    .from('duel_standings')
    .select('profile_id, points')
    .eq('season_id', seasonId)
    .eq('sport', sport)
    .eq('format', format)
    .in('profile_id', ids)
  if (error) throw new Error(`[duelos/search.standings] ${error.message}`)
  const mine = (rows ?? []) as Array<{ profile_id: string; points: number }>
  if (mine.length === 0) return ranks

  const distinct = Array.from(new Set(mine.map((r) => r.points)))
  const ahead = new Map<number, number>()
  await Promise.all(
    distinct.map(async (points) => {
      const { count, error: countError } = await admin
        .from('duel_standings')
        .select('profile_id', { count: 'exact', head: true })
        .eq('season_id', seasonId)
        .eq('sport', sport)
        .eq('format', format)
        .gt('points', points)
      if (countError || count === null) {
        throw new Error(`[duelos/search.position] ${countError?.message ?? 'contagem vazia'}`)
      }
      ahead.set(points, count)
    }),
  )
  for (const r of mine) ranks.set(r.profile_id, { position: (ahead.get(r.points) ?? 0) + 1, points: r.points })
  return ranks
}

/** Enfeite do cartão: se a leitura cair, devolve o valor vazio e registra, sem derrubar a busca. */
async function orFallback<T>(scope: string, fallback: T, read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (e) {
    logFailure(scope, e)
    return fallback
  }
}

// ---------------------------------------------------------------------------
// searchDuelPlayers
// ---------------------------------------------------------------------------

/**
 * Procura adversários pelo nome. Devolve no máximo `DUEL_LIMITS.searchMaxResults` cartões, ordenados
 * por relevância (nome que começa com o termo primeiro). Sem navegar a lista (anti-raspagem): termo
 * abaixo de `searchMinChars` devolve `[]` sem consultar o banco.
 *
 * `viewerId` vem do chamador, que o leu de `getAuthUser()`; nunca de entrada do navegador. Lança se
 * uma leitura que decide quem aparece falhar (ver o cabeçalho do arquivo).
 */
export async function searchDuelPlayers(input: {
  viewerId: string
  sport: DuelSport
  format: DuelFormat
  term: string
  needGender?: Gender
}): Promise<DuelPlayerCard[]> {
  const { viewerId, sport, format, needGender } = input
  const term = normalizeSearchTerm(input.term)
  if (!term) return []
  if (typeof viewerId !== 'string' || viewerId === '') return []
  if (!isDuelSport(sport)) return []
  if (needGender !== undefined && needGender !== 'M' && needGender !== 'F') return []

  const admin = createAdminClient()

  const [blocks, candidates] = await Promise.all([
    readBlocks(admin, viewerId),
    readCandidates(admin, { viewerId, sport, pattern: `%${term}%`, needGender }),
  ])

  // Ordem final ANTES da checagem de dependentes: ela anda por lotes até juntar o teto, e quase
  // todo mundo passa, então em geral é uma consulta só.
  const ordered = sortByRelevance(excludeBlocked(candidates, blocks, viewerId), term)

  const picked: DuelPlayerCard[] = []
  for (const batch of chunk(ordered, IN_CHUNK_SIZE)) {
    const dependents = await readDependentIds(admin, batch.map((c) => c.id))
    for (const card of batch) {
      if (dependents.has(card.id)) continue
      picked.push(card)
      if (picked.length >= DUEL_LIMITS.searchMaxResults) break
    }
    if (picked.length >= DUEL_LIMITS.searchMaxResults) break
  }
  if (picked.length === 0) return []

  const pickedIds = picked.map((c) => c.id)
  const [arenas, ranks] = await Promise.all([
    orFallback('arenas', new Map<string, string[]>(), () => readArenas(admin, pickedIds)),
    orFallback('rank', new Map<string, { position: number | null; points: number }>(), () =>
      readRanks(admin, pickedIds, sport, format),
    ),
  ])

  return picked.map((c) => ({ ...c, arenas: arenas.get(c.id) ?? [], rank: ranks.get(c.id) ?? null }))
}
