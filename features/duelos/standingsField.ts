// features/duelos/standingsField.ts
// Leitura compartilhada do "campo" do ranking: quem está na tabela de uma temporada × esporte ×
// formato. É usada por `rankingQueries.ts` (lista, minha posição, campeões) e por `searchQueries.ts`
// (posição no cartão da busca), de modo que a posição que a pessoa vê na busca é a mesma da tabela.
//
// Quem conta no campo: linha de `duel_standings` cuja pessoa tem perfil de Duelos ativo
// (`left_at is null`), com o aceite da versão corrente (`terms_version`) e identidade não apagada
// (`profiles.deleted_at is null`). Quem saiu some da tabela e NÃO ocupa posição (a linha do cache
// continua no banco, o histórico de temporada não é apagado). Telefone, e-mail, saúde e
// `birth_date` nunca entram em `select` daqui.
//
// FALHA FECHADO: qualquer erro de leitura lança. Tabela sem o filtro de quem saiu vazaria gente.
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { mapWithConcurrency } from '@/lib/utils/concurrency'
import { DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { isDuelSport, type DuelFormat, type DuelSport } from '@/lib/duelos/rules'
import { quarterBounds } from '@/lib/duelos/season'
import { rankStandings } from '@/lib/duelos/ranking'

export type Admin = ReturnType<typeof createAdminClient>
export type PageResult<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

/** O embed to-one do PostgREST vem como objeto; aceita lista de um por segurança. */
export function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null
  return v ?? null
}

export interface StandingRow {
  profile_id: string
  sport: string
  format: string
  points: number
  wins: number
  losses: number
}

/** Uma linha do campo: o cache mais o que o cartão mostra da pessoa. Só campos públicos. */
export interface FieldRow extends StandingRow {
  name: string
  avatarUrl: string | null
  city: string | null
  sports: string[]
}

/**
 * A temporada pedida, ou a CORRENTE (o trimestre de hoje em BRT, o mesmo que a RPC de confirmação
 * grava). `null` quando o trimestre ainda não tem temporada (ninguém pontuou).
 */
export async function resolveSeasonId(admin: Admin, seasonId?: string): Promise<string | null> {
  if (seasonId) return seasonId
  const { data, error } = await admin
    .from('duel_seasons')
    .select('id')
    .eq('starts_on', quarterBounds(new Date()).startsOn)
    .maybeSingle()
  if (error) throw new Error(`[duelos/ranking.season] ${error.message}`)
  return (data as { id: string } | null)?.id ?? null
}

/** Linhas do cache de uma temporada (todas, paginadas), opcionalmente de um esporte × formato. */
export async function readSeasonStandings(
  admin: Admin,
  seasonId: string,
  scope?: { sport: DuelSport; format: DuelFormat },
): Promise<StandingRow[]> {
  return fetchAllPages<StandingRow>(
    (from, to) => {
      let q = admin
        .from('duel_standings')
        .select('profile_id, sport, format, points, wins, losses')
        .eq('season_id', seasonId)
      if (scope) q = q.eq('sport', scope.sport).eq('format', scope.format)
      return q
        .order('profile_id', { ascending: true })
        .order('sport', { ascending: true })
        .order('format', { ascending: true })
        .range(from, to) as unknown as PageResult<StandingRow>
    },
    { label: 'duelos/ranking.standings' },
  )
}

interface ActiveRow {
  profile_id: string
  sports: string[] | null
  profiles:
    | { full_name: string | null; avatar_url: string | null; city: string | null }
    | Array<{ full_name: string | null; avatar_url: string | null; city: string | null }>
    | null
}

/** Quem, entre `ids`, tem vínculo de dependente em qualquer academia (ativo ou arquivado). Lança se a leitura falhar. */
export async function readDependentIds(admin: Admin, ids: string[]): Promise<Set<string>> {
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
 * Mantém só as linhas de quem está ativo nos Duelos hoje, juntando o que o cartão mostra.
 * Dependente (`is_dependent` em qualquer vínculo) NUNCA entra, mesmo que tenha perfil: é a mesma
 * trava de defesa da busca, para quem ganhou o vínculo depois de entrar. Os lotes rodam em
 * paralelo limitado (ordem preservada) e qualquer erro lança.
 */
export async function keepActivePlayers(admin: Admin, rows: StandingRow[]): Promise<FieldRow[]> {
  const ids = Array.from(new Set(rows.map((r) => r.profile_id)))
  const active = new Map<string, ActiveRow>()
  const { results } = await mapWithConcurrency(
    chunk(ids, IN_CHUNK_SIZE),
    async (batch) => {
      const [found, dependents] = await Promise.all([
        fetchAllPages<ActiveRow>(
          (from, to) =>
            admin
              .from('duel_profiles')
              .select('profile_id, sports, profiles!inner(full_name, avatar_url, city)')
              .in('profile_id', batch)
              .is('left_at', null)
              .eq('terms_version', DUEL_TERMS_VERSION)
              .is('profiles.deleted_at', null)
              .order('profile_id', { ascending: true })
              .range(from, to) as unknown as PageResult<ActiveRow>,
          { label: 'duelos/ranking.active' },
        ),
        readDependentIds(admin, batch),
      ])
      return found.filter((f) => !dependents.has(f.profile_id))
    },
    { concurrency: 4 },
  )
  for (const found of results) for (const f of found) active.set(f.profile_id, f)
  const out: FieldRow[] = []
  for (const r of rows) {
    const a = active.get(r.profile_id)
    const p = a ? one(a.profiles) : null
    if (!a || !p || !p.full_name) continue
    out.push({
      ...r,
      name: p.full_name,
      avatarUrl: p.avatar_url ?? null,
      city: p.city ?? null,
      sports: (a.sports ?? []).filter(isDuelSport),
    })
  }
  return out
}

/**
 * O ranking de um esporte × formato numa temporada, já ordenado e numerado por `rankStandings`.
 * Entrada ordenada por `profile_id` (a leitura já vem assim), então empate total sai em ordem
 * determinística.
 */
export async function readRankedField(
  admin: Admin,
  seasonId: string,
  sport: DuelSport,
  format: DuelFormat,
): Promise<Array<FieldRow & { position: number }>> {
  const rows = await readSeasonStandings(admin, seasonId, { sport, format })
  return rankStandings(await keepActivePlayers(admin, rows))
}
