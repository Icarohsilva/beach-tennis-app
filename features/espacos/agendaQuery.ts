// features/espacos/agendaQuery.ts
// Leitura da agenda de UM dia: as ocupações reais (`space_occupancies`) cuja hora de
// início cai naquela data em Brasília, já com os dados da origem (turma, day use,
// torneio). Sem 'use server': é leitura chamada por Server Component, não endpoint.
//
// Tudo em lote (`chunk` + `fetchAllPages`): nada de consulta por bloco.
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { rentalStatusLabel } from '@/lib/aluguel/messages'
import { resolveSession } from '@/lib/aulas/sessionOverride'
import { gridRange } from '@/lib/espacos/openingHours'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import {
  conflictingForcedIds, widenRange,
  type AgendaBlock, type BlockKind, type OccRange,
} from '@/lib/espacos/agendaLayout'
import { parsePeriod, periodInstants, utcRange } from './conflictQueries'
import { getSpaceNames, listSpaces, type AdminClient } from './queries'
import type { OccupancySource, Rental, Space } from '@/types'

const DAY_MS = 86_400_000
const FORCED_HORIZON_DAYS = 400
export const CONFLICT_LIST_MAX = 50

interface OccRow {
  id: string
  source_type: OccupancySource
  source_id: string
  period: string
  forced: boolean
  forced_reason: 'admin' | 'conflict' | null
  /** Hold de aluguel: depois deste instante a ocupação não vale mais. */
  expires_at: string | null
  spaces: { number: number } | { number: number }[] | null
}

interface SessionRow {
  id: string; class_id: string; status: 'scheduled' | 'completed' | 'cancelled'
  start_time: string | null; end_time: string | null; court: number | null; max_students: number | null
}
type RentalRow = Pick<Rental, 'id' | 'customer_name' | 'status' | 'payment_status' | 'payment_method' | 'receipt_uploaded_at'>
interface ClassRow {
  id: string; name: string; start_time: string; end_time: string; court: number
  max_students: number; teacher_id: string | null
}

const KIND_OF: Partial<Record<OccupancySource, BlockKind>> = {
  class_session: 'aula', dayuse_slot: 'dayuse', tournament: 'torneio', rental: 'aluguel',
}

/** Lê `.in(...)` em lotes, com paginação por lote (a lista cresce com a academia). */
async function readIn<T>(
  ids: string[], label: string,
  build: (chunkIds: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = []
  for (const part of chunk(Array.from(new Set(ids)), IN_CHUNK_SIZE)) {
    out.push(...await fetchAllPages<T>((a, b) => build(part, a, b), { label }))
  }
  return out
}

/**
 * Confirmados por sessão, pela MESMA regra de `expectedStudentIds` (sessionUtils): reserva
 * `confirmed` vence; matrícula fixa ativa conta, salvo quem avisou que não vem (reserva
 * cancelada) ou está na fila desta sessão. Aqui em lote — a original é por sessão (N+1).
 */
async function confirmedBySession(
  client: AdminClient, orgId: string, sessions: SessionRow[],
): Promise<Map<string, number>> {
  const sessionIds = sessions.map((s) => s.id)
  const classIds = Array.from(new Set(sessions.map((s) => s.class_id)))

  const [bookings, waits, enrolls] = await Promise.all([
    readIn<{ session_id: string; student_id: string; status: string }>(
      sessionIds, 'espacos/agenda/bookings',
      (ids, a, b) => client.from('session_bookings').select('session_id, student_id, status')
        .eq('organization_id', orgId).in('session_id', ids).in('status', ['confirmed', 'cancelled'])
        .order('session_id').order('student_id').range(a, b) as never,
    ),
    readIn<{ session_id: string; student_id: string }>(
      sessionIds, 'espacos/agenda/waitlists',
      (ids, a, b) => client.from('waitlists').select('session_id, student_id')
        .eq('organization_id', orgId).in('session_id', ids).in('status', ['waiting', 'offered'])
        .order('session_id').order('student_id').range(a, b) as never,
    ),
    readIn<{ class_id: string; student_id: string }>(
      classIds, 'espacos/agenda/enrollments',
      (ids, a, b) => client.from('enrollments').select('class_id, student_id')
        .eq('organization_id', orgId).eq('is_active', true).in('class_id', ids)
        .order('class_id').order('student_id').range(a, b) as never,
    ),
  ])

  const group = <R extends { student_id: string }>(rows: R[], key: (r: R) => string) => {
    const m = new Map<string, R[]>()
    for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r])
    return m
  }
  const bookingsBy = group(bookings, (r) => r.session_id)
  const waitsBy = group(waits, (r) => r.session_id)
  const enrollsBy = group(enrolls, (r) => r.class_id)

  const out = new Map<string, number>()
  for (const s of sessions) {
    const confirmed = new Set<string>()
    const optedOut = new Set<string>()
    for (const b of bookingsBy.get(s.id) ?? []) (b.status === 'confirmed' ? confirmed : optedOut).add(b.student_id)
    const waiting = new Set((waitsBy.get(s.id) ?? []).map((w) => w.student_id))
    const ids = new Set(confirmed)
    for (const e of enrollsBy.get(s.class_id) ?? []) {
      if (confirmed.has(e.student_id) || optedOut.has(e.student_id) || waiting.has(e.student_id)) continue
      ids.add(e.student_id)
    }
    out.set(s.id, ids.size)
  }
  return out
}

/** Vagas ocupadas por data de day use: confirmada, ou pendente dentro do prazo (`hold_until`). */
async function dayUseOccupied(
  client: AdminClient, orgId: string, slotIds: string[],
): Promise<Map<string, number>> {
  const nowIso = new Date().toISOString()
  const freshLimit = new Date(Date.now() - 30 * 60 * 1000).toISOString()
  const rows = await readIn<{ id: string; slot_id: string }>(
    slotIds, 'espacos/agenda/dayuse-bookings',
    (ids, a, b) => client.from('dayuse_bookings').select('id, slot_id')
      .eq('organization_id', orgId).in('slot_id', ids)
      .or(
        'status.eq.confirmed,'
        + `and(status.eq.pending_payment,hold_until.gt.${nowIso}),`
        + `and(status.eq.pending_payment,hold_until.is.null,booked_at.gt.${freshLimit})`,
      )
      .order('id').range(a, b) as never,
  )
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.slot_id, (m.get(r.slot_id) ?? 0) + 1)
  return m
}

/** Espaço sem cadastro (dado legado): coluna sintética, rótulo pelo fallback `Espaço N`. */
function syntheticSpace(orgId: string, number: number): Space {
  return {
    id: `legacy-${number}`, organization_id: orgId, number, kind: 'court',
    name: spaceLabel(new Map(), number), sports: [], covered: false, lighting: false,
    capacity_people: null, opening_hours: {}, photo_url: null, photo_360_url: null,
    sort_order: 1_000_000 + number, is_active: true, created_at: '',
    rental_enabled: false, rental_durations: [60, 90, 120], rental_step_minutes: 30, rental_payment_timing: 'on_booking',
  }
}

export async function getAgendaDay(
  client: AdminClient,
  orgId: string,
  date: string,
): Promise<{ spaces: Space[]; blocks: AgendaBlock[]; range: [string, string]; conflictsAhead: number }> {
  const [allSpaces, rows, conflictIds] = await Promise.all([
    listSpaces(client, orgId, { includeInactive: true }),
    fetchAllPages<OccRow>(
      (a, b) => client.from('space_occupancies')
        .select('id, source_type, source_id, period, forced, forced_reason, expires_at, spaces(number)')
        .eq('organization_id', orgId).overlaps('period', utcRange(date, date))
        .order('id').range(a, b),
      { label: 'espacos/agenda/occupancies' },
    ),
    forcedConflicts(client, orgId),
  ])
  const conflictsAhead = conflictIds.ids.length

  // O dia é o da hora de INÍCIO em Brasília: quem começou na véspera e atravessa a
  // meia-noite aparece no dia em que começou, não nos dois.
  const day: Array<{ row: OccRow; number: number; start: string; end: string }> = []
  for (const row of rows) {
    const sp = Array.isArray(row.spaces) ? row.spaces[0] : row.spaces
    const per = parsePeriod(row.period)
    if (!sp || !per || per.date !== date) continue
    // Hold de aluguel vencido e ainda não varrido: não ocupa mais (toda leitura filtra).
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) continue
    day.push({ row, number: sp.number, start: per.start, end: per.end })
  }

  const idsOf = (t: OccupancySource) => day.filter((d) => d.row.source_type === t).map((d) => d.row.source_id)

  const sessions = await readIn<SessionRow>(
    idsOf('class_session'), 'espacos/agenda/sessions',
    (ids, a, b) => client.from('class_sessions')
      .select('id, class_id, status, start_time, end_time, court, max_students')
      .eq('organization_id', orgId).in('id', ids).order('id').range(a, b) as never,
  )
  const classes = await readIn<ClassRow>(
    sessions.map((s) => s.class_id), 'espacos/agenda/classes',
    (ids, a, b) => client.from('classes')
      .select('id, name, start_time, end_time, court, max_students, teacher_id')
      .eq('organization_id', orgId).in('id', ids).order('id').range(a, b) as never,
  )
  const teachers = await readIn<{ id: string; full_name: string | null }>(
    classes.map((c) => c.teacher_id).filter((x): x is string => !!x), 'espacos/agenda/teachers',
    (ids, a, b) => client.from('profiles').select('id, full_name').in('id', ids).order('id').range(a, b) as never,
  )
  const slots = await readIn<{ id: string; capacity: number }>(
    idsOf('dayuse_slot'), 'espacos/agenda/slots',
    (ids, a, b) => client.from('dayuse_slots').select('id, capacity')
      .eq('organization_id', orgId).in('id', ids).order('id').range(a, b) as never,
  )
  const tournaments = await readIn<{ id: string; name: string }>(
    idsOf('tournament'), 'espacos/agenda/tournaments',
    (ids, a, b) => client.from('tournaments').select('id, name')
      .eq('organization_id', orgId).in('id', ids).order('id').range(a, b) as never,
  )
  const rentals = await readIn<RentalRow>(
    idsOf('rental'), 'espacos/agenda/rentals',
    (ids, a, b) => client.from('rentals')
      .select('id, customer_name, status, payment_status, payment_method, receipt_uploaded_at')
      .eq('organization_id', orgId).in('id', ids).order('id').range(a, b) as never,
  )
  const [confirmed, occupied] = await Promise.all([
    sessions.length > 0 ? confirmedBySession(client, orgId, sessions) : new Map<string, number>(),
    slots.length > 0 ? dayUseOccupied(client, orgId, slots.map((s) => s.id)) : new Map<string, number>(),
  ])

  const sessionById = new Map(sessions.map((s) => [s.id, s]))
  const classById = new Map(classes.map((c) => [c.id, c]))
  const teacherById = new Map(teachers.map((t) => [t.id, t.full_name]))
  const slotById = new Map(slots.map((s) => [s.id, s]))
  const tournamentById = new Map(tournaments.map((t) => [t.id, t.name]))
  const rentalById = new Map(rentals.map((r) => [r.id, r]))
  const nowMs = Date.now()

  const blocks: AgendaBlock[] = []
  for (const d of day) {
    const kind = KIND_OF[d.row.source_type]
    if (!kind) continue // evento/bloqueio entram depois
    const sourceId = d.row.source_id
    let title = ''
    let detail = ''
    let href = ''
    let draggable = false
    let expectedCount: number | undefined

    if (kind === 'aula') {
      const s = sessionById.get(sourceId)
      const c = s ? classById.get(s.class_id) : undefined
      title = c?.name ?? 'Aula'
      href = `/admin/grade/${sourceId}`
      if (s && c) {
        const r = resolveSession(s, c)
        const teacher = c.teacher_id ? teacherById.get(c.teacher_id) : null
        expectedCount = confirmed.get(s.id) ?? 0
        const count = `${expectedCount}/${r.maxStudents}`
        detail = teacher ? `${teacher} · ${count}` : count
        draggable = s.status === 'scheduled'
          && new Date(`${date}T${d.start}:00-03:00`).getTime() > nowMs
      }
    } else if (kind === 'dayuse') {
      const sl = slotById.get(sourceId)
      title = 'Day use'
      href = `/admin/grade/dayuse/${sourceId}`
      if (sl) detail = `${occupied.get(sl.id) ?? 0}/${sl.capacity}`
    } else if (kind === 'aluguel') {
      const r = rentalById.get(sourceId)
      title = r?.customer_name?.trim() || 'Aluguel'
      detail = r ? rentalStatusLabel(r) : ''
      href = `/admin/aluguel/${sourceId}`
    } else {
      title = tournamentById.get(sourceId) ?? 'Torneio'
      detail = 'Torneio'
      href = `/admin/torneios/${sourceId}`
    }

    blocks.push({
      id: d.row.id, spaceNumber: d.number, start: d.start, end: d.end, kind,
      source: d.row.source_type, sourceId, title, detail, href,
      forced: d.row.forced, forcedReason: d.row.forced_reason, draggable,
      ...(expectedCount !== undefined ? { expectedCount } : {}),
    })
  }

  // Colunas: espaços ativos + inativos que têm bloco no dia + sintéticos para número sem cadastro.
  const withBlocks = new Set(blocks.map((b) => b.spaceNumber))
  const spaces = allSpaces.filter((s) => s.is_active || withBlocks.has(s.number))
  const known = new Set(allSpaces.map((s) => s.number))
  for (const n of Array.from(withBlocks).filter((n) => !known.has(n)).sort((a, b) => a - b)) {
    spaces.push(syntheticSpace(orgId, n))
  }

  const dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay()
  const range = widenRange(gridRange(spaces, dayOfWeek), blocks)
  return { spaces, blocks, range, conflictsAhead }
}

interface ForcedRow {
  id: string; space_id: string; period: string; source_type: OccupancySource; source_id: string
  spaces: { number: number } | { number: number }[] | null
}

/** Forçadas futuras (qualquer motivo) que ainda se sobrepõem a OUTRA ocupação do mesmo espaço. */
async function forcedConflicts(
  client: AdminClient, orgId: string,
): Promise<{ ids: string[]; forced: ForcedRow[] }> {
  const nowMs = Date.now()
  const horizon = new Date(nowMs + FORCED_HORIZON_DAYS * DAY_MS).toISOString()
  const forced = await fetchAllPages<ForcedRow>(
    (a, b) => client.from('space_occupancies')
      .select('id, space_id, period, source_type, source_id, spaces(number)')
      .eq('organization_id', orgId).eq('forced', true)
      .overlaps('period', `[${new Date(nowMs).toISOString()},${horizon})`)
      .order('id').range(a, b),
    { label: 'espacos/agenda/forced' },
  )
  if (forced.length === 0) return { ids: [], forced }

  const parsed = forced.flatMap((f) => {
    const p = periodInstants(f.period)
    return p ? [{ ...f, ...p }] : []
  })
  if (parsed.length === 0) return { ids: [], forced }
  const lo = Math.min(...parsed.map((f) => f.startMs))
  const hi = Math.max(...parsed.map((f) => f.endMs))
  const window = `[${new Date(lo).toISOString()},${new Date(hi).toISOString()})`

  const all: OccRange[] = []
  for (const spaceIds of chunk(Array.from(new Set(parsed.map((f) => f.space_id))), IN_CHUNK_SIZE)) {
    const rows = await fetchAllPages<{ id: string; space_id: string; period: string; forced: boolean }>(
      (a, b) => client.from('space_occupancies').select('id, space_id, period, forced')
        .eq('organization_id', orgId).in('space_id', spaceIds).overlaps('period', window)
        .order('id').range(a, b),
      { label: 'espacos/agenda/forced-window' },
    )
    for (const r of rows) {
      const p = periodInstants(r.period)
      if (p) all.push({ id: r.id, spaceId: r.space_id, forced: r.forced, ...p })
    }
  }
  return { ids: conflictingForcedIds(all, nowMs), forced }
}

export interface ConflictAheadItem {
  id: string
  date: string // YYYY-MM-DD
  start: string
  end: string
  spaceLabel: string
  title: string
  href: string
}

/**
 * Os itens por trás de `conflictsAhead`: forçadas futuras que ainda se sobrepõem, em ordem
 * de data, até `CONFLICT_LIST_MAX`. Só a página que abre a lista paga por isto.
 */
export async function listConflictsAhead(client: AdminClient, orgId: string): Promise<ConflictAheadItem[]> {
  const { ids, forced } = await forcedConflicts(client, orgId)
  if (ids.length === 0) return []
  const byId = new Map(forced.map((f) => [f.id, f]))
  const rows = ids.slice(0, CONFLICT_LIST_MAX).flatMap((id) => {
    const f = byId.get(id)
    const per = f ? parsePeriod(f.period) : null
    return f && per ? [{ f, per }] : []
  })
  const idsOf = (t: OccupancySource) => rows.filter((r) => r.f.source_type === t).map((r) => r.f.source_id)

  const names = await getSpaceNames(client, orgId)
  const sessions = await readIn<{ id: string; class_id: string }>(
    idsOf('class_session'), 'espacos/agenda/conflict-sessions',
    (c, a, b) => client.from('class_sessions').select('id, class_id')
      .eq('organization_id', orgId).in('id', c).order('id').range(a, b) as never,
  )
  const classes = await readIn<{ id: string; name: string }>(
    sessions.map((s) => s.class_id), 'espacos/agenda/conflict-classes',
    (c, a, b) => client.from('classes').select('id, name')
      .eq('organization_id', orgId).in('id', c).order('id').range(a, b) as never,
  )
  const tournaments = await readIn<{ id: string; name: string }>(
    idsOf('tournament'), 'espacos/agenda/conflict-tournaments',
    (c, a, b) => client.from('tournaments').select('id, name')
      .eq('organization_id', orgId).in('id', c).order('id').range(a, b) as never,
  )
  const className = new Map(classes.map((c) => [c.id, c.name]))
  const sessionClass = new Map(sessions.map((s) => [s.id, s.class_id]))
  const tournamentName = new Map(tournaments.map((t) => [t.id, t.name]))

  return rows.map(({ f, per }) => {
    const sp = Array.isArray(f.spaces) ? f.spaces[0] : f.spaces
    let title = 'Ocupação'
    let href = '/admin/agenda'
    if (f.source_type === 'class_session') {
      title = className.get(sessionClass.get(f.source_id) ?? '') ?? 'Aula'
      href = `/admin/grade/${f.source_id}`
    } else if (f.source_type === 'dayuse_slot') {
      title = 'Day use'
      href = `/admin/grade/dayuse/${f.source_id}`
    } else if (f.source_type === 'tournament') {
      title = tournamentName.get(f.source_id) ?? 'Torneio'
      href = `/admin/torneios/${f.source_id}`
    } else if (f.source_type === 'rental') {
      title = 'Aluguel'
      href = `/admin/aluguel/${f.source_id}`
    }
    return {
      id: f.id, date: per.date, start: per.start, end: per.end,
      spaceLabel: sp ? spaceLabel(names, sp.number) : 'Espaço', title, href,
    }
  })
}
