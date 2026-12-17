// features/duelos/maintenance.ts
// A manutenção diária dos Duelos (cron `duelos-manutencao`, spec §7 "Temporada"): expira vaga,
// duelo e placar vencidos, avisa 24h antes de vencer e fecha a temporada que terminou.
//
// QUEM MUDA O ESTADO É O BANCO, não este arquivo. Cada passo é uma RPC de
// `supabase/migrations/20261215120500_duelos_maintenance.sql` que trava o duelo antes de mexer nas
// vagas e no placar (a mesma ordem de quem aceita e de quem confirma) e relê a condição depois do
// lock: o PostgREST não trava linha, e um `update` daqui correria contra a pessoa confirmando o
// placar no último segundo. Aqui ficam só os lotes, o orçamento de tempo e os avisos.
//
// IDEMPOTENTE: cada RPC devolve só o que ACABOU de mudar, e a segunda chamada não acha nada. Os
// avisos saem dessas linhas, depois do commit da RPC, então rodar de novo nunca repete aviso. O
// lado ruim, aceito: aviso que falha não é refeito (o estado já mudou e não volta a aparecer), e
// fica registrado no Sentry.
import * as Sentry from '@sentry/nextjs'
import type { createAdminClient } from '@/lib/supabase/server'
import { fetchAllPages, chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { mapWithConcurrency } from '@/lib/utils/concurrency'
import { brtToday } from '@/lib/utils/gridSchedule'
import { notifyDuel, type DuelNoticeInput } from '@/features/duelos/notify'

type AdminClient = ReturnType<typeof createAdminClient>

export interface DuelosMaintenanceResult {
  /** Vagas que viraram `expired` (as vencidas e as que acompanharam o duelo expirado). */
  expiredSeats: number
  /** Duelos que viraram `expired`: os sem vaga viva e os de placar vencido. */
  expiredDuels: number
  /** Placares `pending` que venceram sem confirmação (o duelo deles está em `expiredDuels`). */
  expiredResults: number
  /** Itens avisados de que vencem em 24h (placar ou convite). */
  reminded: number
  seasonsClosed: number
  /** O orçamento acabou antes do fim: o resto fica para a próxima passada. */
  truncated: boolean
}

export interface DuelosMaintenanceOptions {
  /** Instante (ms epoch) a partir do qual nenhuma RPC nova é chamada. */
  deadline?: number
  /** Relógio do orçamento, injetável no teste. */
  clock?: () => number
  /** Duelos por chamada de RPC. */
  batchSize?: number
}

const DEFAULT_BATCH = 200
const NOTIFY_CONCURRENCY = 8
/** Destinatários por aviso de fim de temporada (uma escrita em `notifications` por lote). */
const SEASON_NOTICE_CHUNK = 100

interface SeatRow { duel_id: string; created_by: string | null; seats_expired: number; duel_expired: boolean }
interface ResultRow { duel_id: string; player_ids: string[] | null }
interface ExpiringRow { kind: 'result' | 'seat'; item_id: string; duel_id: string; recipients: string[] | null }
interface SeasonRow { season_id: string; starts_on: string; ends_on: string }

export async function runDuelosMaintenance(
  admin: AdminClient,
  now: Date,
  options: DuelosMaintenanceOptions = {},
): Promise<DuelosMaintenanceResult> {
  const clock = options.clock ?? (() => Date.now())
  const deadline = options.deadline ?? Infinity
  const limit = Math.max(1, options.batchSize ?? DEFAULT_BATCH)
  const pNow = now.toISOString()

  const out: DuelosMaintenanceResult = {
    expiredSeats: 0,
    expiredDuels: 0,
    expiredResults: 0,
    reminded: 0,
    seasonsClosed: 0,
    truncated: false,
  }
  const errors: Error[] = []

  const outOfTime = () => {
    if (clock() >= deadline) out.truncated = true
    return out.truncated
  }

  /** Aviso depois do commit, best-effort: falha vai para o Sentry e não para a passada. */
  async function send(notices: DuelNoticeInput[]) {
    await mapWithConcurrency(
      notices,
      (n) =>
        notifyDuel(admin, n).catch((e) => {
          Sentry.captureException(e, { tags: { cron: 'duelos-manutencao', notice: n.kind } })
        }),
      { concurrency: NOTIFY_CONCURRENCY },
    )
  }

  /**
   * Chama a RPC em lotes até ela devolver vazio (não "menos que o lote": um duelo mudado por outra
   * pessoa entre a busca e o lock é pulado e encurta o lote sem que o trabalho tenha acabado).
   */
  async function drain<T>(fn: string, onBatch: (rows: T[]) => Promise<void>) {
    try {
      for (;;) {
        if (outOfTime()) return
        const { data, error } = await admin.rpc(fn as never, { p_now: pNow, p_limit: limit } as never)
        if (error) throw new Error(`${fn}: ${error.message}`)
        const rows = (data ?? []) as T[]
        if (rows.length === 0) return
        await onBatch(rows)
      }
    } catch (e) {
      // uma etapa quebrada não segura as outras; a passada termina em erro no fim
      errors.push(e instanceof Error ? e : new Error(String(e)))
    }
  }

  // 1. vagas e duelos que ninguém completou
  await drain<SeatRow>('duel_expire_stale_seats', async (rows) => {
    const notices: DuelNoticeInput[] = []
    for (const r of rows) {
      out.expiredSeats += Number(r.seats_expired) || 0
      if (r.duel_expired) {
        out.expiredDuels++
        if (r.created_by) {
          notices.push({ userIds: [r.created_by], kind: 'expired', duelId: r.duel_id, params: { reason: 'seats' } })
        }
      }
    }
    await send(notices)
  })

  // 2. placares sem confirmação no prazo: o duelo expira e não pontua
  await drain<ResultRow>('duel_expire_stale_results', async (rows) => {
    out.expiredResults += rows.length
    out.expiredDuels += rows.length
    await send(
      rows
        .filter((r) => (r.player_ids ?? []).length > 0)
        .map((r) => ({
          userIds: r.player_ids ?? [],
          kind: 'expired' as const,
          duelId: r.duel_id,
          params: { reason: 'result' },
        })),
    )
  })

  // 3. o que vence nas próximas 24h, uma vez só (a RPC marca `reminded_at`)
  await drain<ExpiringRow>('duel_mark_expiring', async (rows) => {
    out.reminded += rows.length
    await send(
      rows
        .filter((r) => (r.recipients ?? []).length > 0)
        .map((r) => ({ userIds: r.recipients ?? [], kind: 'expiring' as const, duelId: r.duel_id })),
    )
  })

  // 4. temporada que terminou (o dia é o de Brasília: 23h BRT de 31/03 ainda é 31/03)
  if (!outOfTime()) {
    try {
      const { data, error } = await admin.rpc('duel_close_seasons' as never, { p_today: brtToday(now) } as never)
      if (error) throw new Error(`duel_close_seasons: ${error.message}`)
      const closed = (data ?? []) as SeasonRow[]
      out.seasonsClosed = closed.length
      for (const season of closed) {
        try {
          await noticeSeasonClosed(admin, season.season_id, send)
        } catch (e) {
          // a temporada já fechou; o aviso perdido vai para o Sentry
          Sentry.captureException(e, { tags: { cron: 'duelos-manutencao', notice: 'season_closed' } })
        }
      }
    } catch (e) {
      errors.push(e instanceof Error ? e : new Error(String(e)))
    }
  }

  if (errors.length > 0) {
    throw new Error(`duelos-manutencao: ${errors.map((e) => e.message).join('; ')}`)
  }
  return out
}

/**
 * Avisa quem pontuou na temporada (tem linha no cache dela), uma vez por pessoa, deixando de fora
 * quem saiu dos Duelos.
 */
async function noticeSeasonClosed(
  admin: AdminClient,
  seasonId: string,
  send: (notices: DuelNoticeInput[]) => Promise<void>,
) {
  const rows = await fetchAllPages<{ profile_id: string }>(
    (from, to) =>
      admin
        .from('duel_standings')
        .select('profile_id')
        .eq('season_id', seasonId)
        .order('profile_id')
        .order('sport')
        .order('format')
        .range(from, to),
    { label: 'duelos/maintenance.season-players' },
  )
  const ids = Array.from(new Set(rows.map((r) => r.profile_id)))

  const active: string[] = []
  for (const part of chunk(ids, IN_CHUNK_SIZE)) {
    const { data, error } = await admin
      .from('duel_profiles')
      .select('profile_id')
      .in('profile_id', part)
      .is('left_at', null)
    if (error) throw new Error(`duelos/maintenance.season-active: ${error.message}`)
    for (const r of (data ?? []) as Array<{ profile_id: string }>) active.push(r.profile_id)
  }

  await send(
    chunk(active, SEASON_NOTICE_CHUNK).map((userIds) => ({ userIds, kind: 'season_closed' as const, duelId: null })),
  )
}
