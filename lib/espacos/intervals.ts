import type { OccupancySource } from '@/types'
import type { HolidayMap } from '@/lib/aulas/holidays'

/** Uso de um espaço numa data, em horário de parede (sem fuso), como `space_occupancies`. */
export interface WallInterval {
  spaceNumber: number
  date: string // YYYY-MM-DD
  start: string // HH:MM
  end: string // HH:MM
  source: OccupancySource
  sourceId: string
  label: string
}

/** Molde semanal (turma, recorrência de day use) a projetar em datas. */
export interface WeeklyTemplate {
  spaceNumber: number
  dayOfWeek: number // 0 = domingo
  start: string
  end: string
  source: OccupancySource
  sourceId: string
  label: string
}

/** Intervalo semiaberto [início, fim): encostar (19:00 e 19:00) não é conflito. */
export function overlaps(a: WallInterval, b: WallInterval): boolean {
  return a.spaceNumber === b.spaceNumber && a.date === b.date && a.start < b.end && b.start < a.end
}

// Meio-dia em UTC: o dia da semana não depende do fuso da máquina.
function dow(date: string): number {
  return new Date(date + 'T12:00:00Z').getUTCDay()
}

function addDay(date: string): string {
  const d = new Date(date + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Uma ocorrência por data do intervalo fechado cujo dia da semana bate; feriado não gera. */
export function projectTemplates(
  templates: WeeklyTemplate[],
  from: string,
  to: string,
  holidays: HolidayMap,
): WallInterval[] {
  const out: WallInterval[] = []
  for (let date = from; date <= to; date = addDay(date)) {
    if (holidays[date]) continue
    const day = dow(date)
    for (const t of templates) {
      if (t.dayOfWeek !== day) continue
      out.push({
        spaceNumber: t.spaceNumber, date, start: t.start, end: t.end,
        source: t.source, sourceId: t.sourceId, label: t.label,
      })
    }
  }
  return out
}

/** Pares candidato×existente que se sobrepõem; `excludeSourceId` poupa a própria origem ao editar. */
export function findConflicts(
  candidate: WallInterval[],
  existing: WallInterval[],
  excludeSourceId?: string,
): Array<{ candidate: WallInterval; existing: WallInterval }> {
  const out: Array<{ candidate: WallInterval; existing: WallInterval }> = []
  for (const c of candidate) {
    for (const e of existing) {
      if (excludeSourceId !== undefined && e.sourceId === excludeSourceId) continue
      if (overlaps(c, e)) out.push({ candidate: c, existing: e })
    }
  }
  return out
}

/** Desativar com uso futuro deixaria reserva órfã: o admin move antes. */
export function canDeactivateSpace(futureOccupancies: number): { ok: true } | { ok: false; error: string } {
  if (futureOccupancies <= 0) return { ok: true }
  return {
    ok: false,
    error: `Este espaço tem ${futureOccupancies} uso(s) marcado(s) daqui para frente. Mude-os de espaço antes de desativar.`,
  }
}
