import type { OpeningHours, Space } from '@/types'

const DAYS = ['0', '1', '2', '3', '4', '5', '6'] as const
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Valida o jsonb vindo do formulário. Recusa em vez de corrigir: horário
 * trocado (22:00–06:00) gravado em silêncio esconderia o espaço da grade.
 */
export function normalizeOpeningHours(
  input: unknown,
): { ok: true; value: OpeningHours } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Horário de funcionamento inválido.' }
  }
  const value: OpeningHours = {}
  for (const [key, v] of Object.entries(input as Record<string, unknown>)) {
    if (!(DAYS as readonly string[]).includes(key)) {
      return { ok: false, error: `Dia da semana inválido: ${key}.` }
    }
    const k = key as (typeof DAYS)[number]
    if (v === null) {
      value[k] = null
      continue
    }
    if (!Array.isArray(v) || v.length !== 2 || !HHMM.test(String(v[0])) || !HHMM.test(String(v[1]))) {
      return { ok: false, error: 'Use o formato HH:MM para abertura e fechamento.' }
    }
    if (!(String(v[0]) < String(v[1]))) {
      return { ok: false, error: 'A abertura precisa ser antes do fechamento.' }
    }
    value[k] = [String(v[0]), String(v[1])]
  }
  return { ok: true, value }
}

/** Janela do dia (0 = domingo) ou null se fechado/sem cadastro. */
export function dayHours(hours: OpeningHours, dayOfWeek: number): [string, string] | null {
  return hours[String(dayOfWeek) as keyof OpeningHours] ?? null
}

/** Faixa da grade: menor abertura e maior fechamento entre os espaços abertos no dia. */
export function gridRange(
  spaces: Pick<Space, 'opening_hours'>[],
  dayOfWeek: number,
  fallback: [string, string] = ['06:00', '23:00'],
): [string, string] {
  let open: string | null = null
  let close: string | null = null
  for (const s of spaces) {
    const h = dayHours(s.opening_hours ?? {}, dayOfWeek)
    if (!h) continue
    if (open === null || h[0] < open) open = h[0]
    if (close === null || h[1] > close) close = h[1]
  }
  return open && close ? [open, close] : fallback
}
