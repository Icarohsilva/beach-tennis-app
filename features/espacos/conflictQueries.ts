// features/espacos/conflictQueries.ts
// "Esse horário já está ocupado?" para quem cria ou edita turma e day use.
// Sem 'use server': são funções chamadas por actions já autorizadas (o cliente admin
// ignora RLS), não endpoints.
//
// Dois tipos de ocupante são comparados com o candidato:
//  - as OCUPAÇÕES reais (`space_occupancies`: aula, day use e torneio já gerados, com a
//    quadra e o horário efetivos da instância, forçadas inclusive — elas ocupam o espaço);
//  - os MOLDES ativos (turma, recorrência de day use) projetados à frente, porque a
//    grade só gera a semana seguinte e uma turma nova não pode ignorar o que ainda
//    não virou sessão. Projeção que já tem instância na data é descartada: a instância
//    real (que pode ter quadra/horário trocados, estar cancelada ou ter sido removida
//    de propósito) manda, senão a mesma aula apareceria duas vezes ou um dia cancelado
//    viraria conflito falso.
import { chunk, fetchAllPages, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { getHolidayMap } from '@/features/aulas/holidayQueries'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import {
  findConflicts,
  projectTemplates,
  type WallInterval,
  type WeeklyTemplate,
} from '@/lib/espacos/intervals'
import { getSpaceNames, type AdminClient } from './queries'
import type { OccupancySource } from '@/types'

export const CONFLICT_HORIZON_DAYS = 90
const MAX_CONFLICTS = 20

/** sourceId de molde que ainda não existe: não casa com nenhuma ocupação. */
export const NEW_SOURCE_ID = '00000000-0000-0000-0000-000000000000'

export const CONFLICT_NEEDS_OWNER =
  'Esse horário já está ocupado. Peça ao dono da arena para confirmar o encaixe.'

export const RENTAL_CONFLICT_MESSAGE =
  'Esse horário tem um aluguel de quadra, e ele não pode ser encaixado por cima. '
  + 'Cancele o aluguel antes em Aluguéis (o cancelamento devolve o pagamento e avisa quem reservou) e depois salve de novo.'

export interface ConflictSummary {
  date: string
  start: string
  end: string
  spaceLabel: string
  label: string
  /** O ocupante é um aluguel: encaixe por cima não é permitido (ver `conflictOutcome`). */
  rental?: boolean
}

// ---------------------------------------------------------------------------
// Puro
// ---------------------------------------------------------------------------

/**
 * Decide o que a action devolve. `null` = pode gravar.
 * `allowConflicts` de quem não é dono é erro mesmo sem conflito: nunca é ignorado
 * em silêncio. Professor que bate em conflito recebe o mesmo erro, sem lista.
 *
 * **Aluguel não se força.** Encaixar aula, day use ou torneio por cima de um aluguel
 * deixaria o locatário com horário pago que a arena já ocupou, sem aviso nem estorno.
 * Com qualquer aluguel entre os conflitos o dono recebe erro (com ou sem `allowConflicts`):
 * cancelar o aluguel em /admin/aluguel é o caminho, porque lá o pagamento volta e a
 * pessoa é avisada. Conflito com aula e day use segue podendo ser confirmado.
 */
export function conflictOutcome(
  conflicts: ConflictSummary[],
  allowConflicts: boolean | undefined,
  isOwner: boolean,
): { error: string } | { conflicts: ConflictSummary[] } | null {
  if (allowConflicts && !isOwner) return { error: CONFLICT_NEEDS_OWNER }
  if (conflicts.length === 0) return null
  if (!isOwner) return { error: CONFLICT_NEEDS_OWNER }
  const rental = conflicts.find((c) => c.rental)
  if (rental) {
    const [y, m, d] = rental.date.split('-')
    return {
      error: `${RENTAL_CONFLICT_MESSAGE} (Aluguel em ${d}/${m}/${y}, ${rental.start}–${rental.end}, ${rental.spaceLabel}.)`,
    }
  }
  return allowConflicts ? null : { conflicts }
}

export function instanceKey(source: OccupancySource, sourceId: string, date: string): string {
  return `${source}:${sourceId}:${date}`
}

/** Tira das projeções as datas em que o molde já tem instância (qualquer status). */
export function dropInstantiated(projected: WallInterval[], instances: Set<string>): WallInterval[] {
  return projected.filter((p) => !instances.has(instanceKey(p.source, p.sourceId, p.date)))
}

const BRT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** Timestamp do Postgres ('2026-12-15 23:00:00+00') -> ms; NaN se inválido. */
function instantMs(iso: string): number {
  let s = iso.trim().replace(' ', 'T')
  if (/[+-]\d\d$/.test(s)) s += ':00'
  return new Date(s).getTime()
}

function brtWall(iso: string): { date: string; time: string } | null {
  // Postgres: '2026-12-15 23:00:00+00'. Normaliza para ISO válido.
  let s = iso.trim().replace(' ', 'T')
  if (/[+-]\d\d$/.test(s)) s += ':00'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return null
  const p = Object.fromEntries(BRT.formatToParts(d).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

/** `["a","b")` do tstzrange -> data e horas de parede em BRT. */
export function parsePeriod(period: string): { date: string; start: string; end: string } | null {
  const m = period.match(/^[\[(]"?([^",]+)"?,\s*"?([^")\]]+)"?[)\]]$/)
  if (!m) return null
  const a = brtWall(m[1])
  const b = brtWall(m[2])
  if (!a || !b) return null
  return { date: a.date, start: a.time, end: b.date === a.date ? b.time : '24:00' }
}

/** `["a","b")` do tstzrange -> instantes em ms (para comparar sobreposição sem fuso). */
export function periodInstants(period: string): { startMs: number; endMs: number } | null {
  const m = period.match(/^[\[(]"?([^",]+)"?,\s*"?([^")\]]+)"?[)\]]$/)
  if (!m) return null
  const ms = (iso: string) => {
    let s = iso.trim().replace(' ', 'T')
    if (/[+-]\d\d$/.test(s)) s += ':00'
    return new Date(s).getTime()
  }
  const startMs = ms(m[1])
  const endMs = ms(m[2])
  return Number.isNaN(startMs) || Number.isNaN(endMs) ? null : { startMs, endMs }
}

/** Pares candidato×existente -> linhas do aviso: a hora e o rótulo são do OCUPANTE que já está lá. */
export function summarize(
  pairs: Array<{ existing: WallInterval }>,
  names: Map<number, string>,
): ConflictSummary[] {
  const all = pairs
    .map(({ existing: e }): ConflictSummary => ({
      date: e.date, start: e.start, end: e.end,
      spaceLabel: spaceLabel(names, e.spaceNumber), label: e.label,
      ...(e.source === 'rental' ? { rental: true } : {}),
    }))
    .sort((x, y) => x.date.localeCompare(y.date) || x.start.localeCompare(y.start))
  if (all.length <= MAX_CONFLICTS) return all
  // O corte nunca esconde um aluguel: `conflictOutcome` decide pelo que está na lista.
  const rentals = all.filter((c) => c.rental).slice(0, MAX_CONFLICTS)
  const others = all.filter((c) => !c.rental).slice(0, MAX_CONFLICTS - rentals.length)
  return [...rentals, ...others]
    .sort((x, y) => x.date.localeCompare(y.date) || x.start.localeCompare(y.start))
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

type Existing = WallInterval & { parentId: string | null }

interface ClassRow {
  id: string; name: string; court: number; day_of_week: number; start_time: string; end_time: string
}
interface RecRow {
  id: string; court: number; day_of_week: number; start_time: string; end_time: string
}

const hhmm = (t: string) => t.slice(0, 5)

export function utcRange(from: string, to: string): string {
  // BRT é UTC-3 fixo (sem horário de verão desde 2019); só filtra, a conta fina é por data de parede.
  return `[${from}T00:00:00-03:00,${addDaysStr(to, 1)}T00:00:00-03:00)`
}

async function loadTemplates(client: AdminClient, orgId: string) {
  const [classes, recs] = await Promise.all([
    fetchAllPages<ClassRow>(
      (a, b) => client.from('classes')
        .select('id, name, court, day_of_week, start_time, end_time')
        .eq('organization_id', orgId).eq('is_active', true).order('id').range(a, b),
      { label: 'espacos/conflict/classes' },
    ),
    fetchAllPages<RecRow>(
      (a, b) => client.from('dayuse_recurrences')
        .select('id, court, day_of_week, start_time, end_time')
        .eq('organization_id', orgId).eq('is_active', true).order('id').range(a, b),
      { label: 'espacos/conflict/recurrences' },
    ),
  ])
  return { classes, recs }
}

async function loadInstances(
  client: AdminClient, orgId: string, classIds: string[], from: string, to: string,
  opts: { cancelledKeepsProjection?: boolean } = {},
): Promise<Set<string>> {
  const keys = new Set<string>()
  for (const ids of chunk(classIds, IN_CHUNK_SIZE)) {
    const rows = await fetchAllPages<{ class_id: string; session_date: string; status?: string }>(
      (a, b) => client.from('class_sessions').select('class_id, session_date, status')
        .in('class_id', ids).gte('session_date', from).lte('session_date', to)
        .order('id').range(a, b),
      { label: 'espacos/conflict/sessions' },
    )
    for (const r of rows) {
      // Sessão cancelada sem marcação de "aula removida": a geração seguinte a REABRE
      // (gridGeneration), então para o aluguel o horário da turma ativa segue ocupado.
      if (opts.cancelledKeepsProjection && r.status === 'cancelled') continue
      keys.add(instanceKey('class_session', r.class_id, r.session_date))
    }
  }
  const slots = await fetchAllPages<{ recurrence_id: string; date: string }>(
    (a, b) => client.from('dayuse_slots').select('recurrence_id, date')
      .eq('organization_id', orgId).not('recurrence_id', 'is', null)
      .gte('date', from).lte('date', to).order('id').range(a, b),
    { label: 'espacos/conflict/slots' },
  )
  for (const r of slots) keys.add(instanceKey('dayuse_slot', r.recurrence_id, r.date))
  return keys
}

async function loadOccupancies(
  client: AdminClient, orgId: string, from: string, to: string, classNames: Map<string, string>,
): Promise<Existing[]> {
  type Row = {
    source_type: OccupancySource; source_id: string; period: string
    expires_at: string | null
    spaces: { number: number } | { number: number }[] | null
  }
  const nowMs = Date.now()
  const allRows = await fetchAllPages<Row>(
    (a, b) => client.from('space_occupancies')
      .select('id, source_type, source_id, period, expires_at, spaces(number)')
      .eq('organization_id', orgId).overlaps('period', utcRange(from, to))
      .order('id').range(a, b),
    { label: 'espacos/conflict/occupancies' },
  )
  // Hold de aluguel vencido e ainda não varrido não ocupa mais o espaço (`expires_at <= now()`).
  const rows = allRows.filter((r) => {
    if (!r.expires_at) return true
    const ms = instantMs(r.expires_at)
    return Number.isNaN(ms) || ms > nowMs
  })

  const idsOf = (t: OccupancySource) => rows.filter((r) => r.source_type === t).map((r) => r.source_id)
  const sessionClass = new Map<string, string>()
  for (const ids of chunk(idsOf('class_session'), IN_CHUNK_SIZE)) {
    const { data } = await client.from('class_sessions').select('id, class_id').in('id', ids)
    for (const r of (data ?? []) as { id: string; class_id: string }[]) sessionClass.set(r.id, r.class_id)
  }
  const slotRecurrence = new Map<string, string | null>()
  for (const ids of chunk(idsOf('dayuse_slot'), IN_CHUNK_SIZE)) {
    const { data } = await client.from('dayuse_slots').select('id, recurrence_id').in('id', ids)
    for (const r of (data ?? []) as { id: string; recurrence_id: string | null }[]) {
      slotRecurrence.set(r.id, r.recurrence_id)
    }
  }
  const tournamentName = new Map<string, string>()
  for (const ids of chunk(idsOf('tournament'), IN_CHUNK_SIZE)) {
    const { data } = await client.from('tournaments').select('id, name').in('id', ids)
    for (const r of (data ?? []) as { id: string; name: string }[]) tournamentName.set(r.id, r.name)
  }

  const out: Existing[] = []
  for (const r of rows) {
    const sp = Array.isArray(r.spaces) ? r.spaces[0] : r.spaces
    const per = parsePeriod(r.period)
    if (!sp || !per) continue
    let label = 'Reserva'
    let parentId: string | null = null
    if (r.source_type === 'class_session') {
      parentId = sessionClass.get(r.source_id) ?? null
      label = `Turma ${(parentId && classNames.get(parentId)) || ''}`.trim()
    } else if (r.source_type === 'dayuse_slot') {
      parentId = slotRecurrence.get(r.source_id) ?? null
      label = 'Day use'
    } else if (r.source_type === 'tournament') {
      label = `Torneio ${tournamentName.get(r.source_id) ?? ''}`.trim()
    } else if (r.source_type === 'rental') {
      label = 'Aluguel'
    }
    out.push({
      spaceNumber: sp.number, date: per.date, start: per.start, end: per.end,
      source: r.source_type, sourceId: r.source_id, label, parentId,
    })
  }
  return out
}

function templatesOf(classes: ClassRow[], recs: RecRow[], skipId?: string): {
  classT: WeeklyTemplate[]; recT: WeeklyTemplate[]
} {
  return {
    classT: classes.filter((c) => c.id !== skipId).map((c) => ({
      spaceNumber: c.court, dayOfWeek: c.day_of_week, start: hhmm(c.start_time), end: hhmm(c.end_time),
      source: 'class_session' as const, sourceId: c.id, label: `Turma ${c.name}`,
    })),
    recT: recs.filter((r) => r.id !== skipId).map((r) => ({
      spaceNumber: r.court, dayOfWeek: r.day_of_week, start: hhmm(r.start_time), end: hhmm(r.end_time),
      source: 'dayuse_slot' as const, sourceId: r.id, label: 'Day use',
    })),
  }
}

/**
 * Um molde (turma ou recorrência de day use, novo ou editado) projetado de hoje a +90 dias
 * contra o que já ocupa a mesma quadra. O que é instância do próprio molde fica de fora.
 */
export async function findTemplateConflicts(
  client: AdminClient,
  orgId: string,
  t: WeeklyTemplate,
): Promise<ConflictSummary[]> {
  const from = brtToday(new Date())
  const to = addDaysStr(from, CONFLICT_HORIZON_DAYS)
  const tpl: WeeklyTemplate = { ...t, start: hhmm(t.start), end: hhmm(t.end) }

  const [{ classes, recs }, holidays, names] = await Promise.all([
    loadTemplates(client, orgId),
    getHolidayMap(client, orgId, from, to),
    getSpaceNames(client, orgId),
  ])
  const classNames = new Map(classes.map((c) => [c.id, c.name]))
  const [instances, occupancies] = await Promise.all([
    loadInstances(client, orgId, classes.map((c) => c.id), from, to),
    loadOccupancies(client, orgId, from, to, classNames),
  ])

  const { classT, recT } = templatesOf(classes, recs, tpl.sourceId)
  // Turma não gera em feriado; day use gera. O candidato segue a regra da própria origem.
  const projected = [
    ...dropInstantiated(projectTemplates(classT, from, to, holidays), instances),
    ...dropInstantiated(projectTemplates(recT, from, to, {}), instances),
  ]
  const candidate = projectTemplates([tpl], from, to, tpl.source === 'class_session' ? holidays : {})
  const existing = [...occupancies.filter((o) => o.parentId !== tpl.sourceId), ...projected]

  return summarize(findConflicts(candidate, existing), names)
}

/**
 * Tudo que ocupa algum espaço da academia numa data: ocupações reais (hold vencido fora) ∪
 * moldes projetados que ainda não viraram instância. `ownSourceId` poupa o molde da própria
 * origem (editar uma sessão/slot que já existe).
 */
async function busyIntervals(
  client: AdminClient, orgId: string, date: string, ownSourceId?: string,
  opts: { cancelledKeepsProjection?: boolean } = {},
): Promise<WallInterval[]> {
  const [{ classes, recs }, holidays] = await Promise.all([
    loadTemplates(client, orgId),
    getHolidayMap(client, orgId, date, date),
  ])
  const classNames = new Map(classes.map((c) => [c.id, c.name]))
  const [instances, occupancies] = await Promise.all([
    loadInstances(client, orgId, classes.map((c) => c.id), date, date, opts),
    loadOccupancies(client, orgId, date, date, classNames),
  ])

  // Molde de onde a própria origem veio (turma da sessão, recorrência do slot), se já existe.
  const own = ownSourceId === undefined
    ? undefined
    : occupancies.find((o) => o.sourceId === ownSourceId)?.parentId ?? undefined
  const { classT, recT } = templatesOf(classes, recs, own)
  const projected = [
    ...dropInstantiated(projectTemplates(classT, date, date, holidays), instances),
    ...dropInstantiated(projectTemplates(recT, date, date, {}), instances),
  ]
  return [...occupancies, ...projected]
}

/**
 * O que ocupa os espaços numa data (base da disponibilidade do aluguel).
 *
 * Diferente de `findDateConflicts`, aqui a sessão CANCELADA de turma ativa em dia que não
 * é feriado não derruba a projeção do molde: a geração noturna reabre a sessão cancelada, e
 * o horário que parecia livre voltaria a ser da turma por cima de um aluguel pago.
 * (Feriado já sai da projeção por `getHolidayMap`; turma inativa nem é carregada.)
 */
export async function loadBusyForDate(
  client: AdminClient,
  orgId: string,
  date: string,
): Promise<WallInterval[]> {
  return busyIntervals(client, orgId, date, undefined, { cancelledKeepsProjection: true })
}

/** Uma data só (day use avulso): ocupações e moldes projetados naquele dia, menos a própria origem. */
export async function findDateConflicts(
  client: AdminClient,
  orgId: string,
  iv: WallInterval,
): Promise<ConflictSummary[]> {
  const cand: WallInterval = { ...iv, start: hhmm(iv.start), end: hhmm(iv.end) }
  const [existing, names] = await Promise.all([
    busyIntervals(client, orgId, iv.date, iv.sourceId),
    getSpaceNames(client, orgId),
  ])
  return summarize(findConflicts([cand], existing, iv.sourceId), names)
}
