// lib/aluguel/reservarView.ts
// Pontas puras da página pública de reserva: a seleção na URL (para o login e o cadastro
// voltarem ao mesmo ponto) e o formato de dinheiro.

export interface ReservarSelection {
  sport: string | null
  date: string
  durationMin: number
  start: string | null
  spaceId: string | null
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/

type Raw = Record<string, string | string[] | undefined>

function one(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v
  return typeof s === 'string' && s.trim() ? s : null
}

/** Lê `?modalidade=&data=&duracao=&inicio=&espaco=`, descartando o que não faz sentido. */
export function parseSelection(
  raw: Raw,
  o: { today: string; durations: number[]; sports: string[]; lastDay?: string },
): ReservarSelection {
  const date = one(raw.data)
  const dur = Number(one(raw.duracao))
  const start = one(raw.inicio)
  const sport = one(raw.modalidade)
  return {
    sport: sport && o.sports.includes(sport) ? sport : null,
    date: date && DATE_RE.test(date) && date >= o.today && (!o.lastDay || date <= o.lastDay) ? date : o.today,
    durationMin: o.durations.includes(dur) ? dur : o.durations[0] ?? 60,
    start: start && TIME_RE.test(start) ? start : null,
    spaceId: start && TIME_RE.test(start) ? one(raw.espaco) : null,
  }
}

/** Caminho da página com a seleção na query (só o que já foi escolhido). */
export function selectionUrl(slug: string, s: ReservarSelection): string {
  const q = new URLSearchParams()
  if (s.sport) q.set('modalidade', s.sport)
  q.set('data', s.date)
  q.set('duracao', String(s.durationMin))
  if (s.start) q.set('inicio', s.start)
  if (s.start && s.spaceId) q.set('espaco', s.spaceId)
  return `/reservar/${slug}?${q.toString()}`
}

export function formatBRL(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`
}
