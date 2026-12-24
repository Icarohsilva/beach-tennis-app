// lib/aulas/holidays.ts
// Feriados: os nacionais, calculados aqui, e os que a academia marca
// (org_holidays). Puro: a busca dos da academia está em features/aulas/holidayQueries.ts.
//
// Os nacionais são os da lei (Lei 662/1949 e alterações, Lei 6.802/1980,
// Lei 9.093/1995 para a Sexta-feira Santa e Lei 14.759/2023 para o 20 de
// novembro). Carnaval e Corpus Christi NÃO estão aqui: são ponto facultativo, e
// cada academia decide. A que fecha marca o dia, como marca o feriado da cidade.

export interface Holiday {
  /** 'YYYY-MM-DD' */
  date: string
  name: string
  /** Nacional (da lei) ou marcado pela academia. */
  national: boolean
  /** Dia de recesso da arena (férias coletivas): `name` é o nome do recesso. */
  recess?: boolean
}

/** Tamanho máximo do nome de um feriado marcado pela academia. */
export const MAX_HOLIDAY_NAME = 60

/** Mapa data → feriado, a forma que telas e geração consomem. */
export type HolidayMap = Record<string, Holiday>

const FIXED: [string, string][] = [
  ['01-01', 'Confraternização Universal'],
  ['04-21', 'Tiradentes'],
  ['05-01', 'Dia do Trabalho'],
  ['09-07', 'Independência do Brasil'],
  ['10-12', 'Nossa Senhora Aparecida'],
  ['11-02', 'Finados'],
  ['11-15', 'Proclamação da República'],
  ['11-20', 'Dia da Consciência Negra'],
  ['12-25', 'Natal'],
]

const pad = (n: number) => String(n).padStart(2, '0')

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easterSunday(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return `${year}-${pad(month)}-${pad(day)}`
}

function addDays(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

/** Feriados nacionais de um ano, em ordem de data. */
export function nationalHolidays(year: number): Holiday[] {
  const list: Holiday[] = FIXED.map(([md, name]) => ({ date: `${year}-${md}`, name, national: true }))
  list.push({ date: addDays(easterSunday(year), -2), name: 'Sexta-feira Santa', national: true })
  return list.sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Feriados da janela [from, to]: os nacionais mais os da academia.
 *
 * Na mesma data, o da academia vence só no NOME (ela pode chamar o 20 de
 * novembro do jeito que quiser), e o dia continua sendo feriado nacional.
 */
export function holidaysBetween(
  from: string,
  to: string,
  orgHolidays: { date: string; name: string; recess?: boolean }[] = [],
): HolidayMap {
  const map: HolidayMap = {}
  const y0 = Number(from.slice(0, 4))
  const y1 = Number(to.slice(0, 4))
  for (let y = y0; y <= y1; y++) {
    for (const h of nationalHolidays(y)) {
      if (h.date >= from && h.date <= to) map[h.date] = h
    }
  }
  for (const h of orgHolidays) {
    if (h.date < from || h.date > to) continue
    const national = map[h.date]?.national ?? false
    map[h.date] = {
      date: h.date,
      name: h.name.trim() || map[h.date]?.name || (h.recess ? 'Recesso' : 'Feriado'),
      national,
      ...(h.recess ? { recess: true } : {}),
    }
  }
  return map
}

/**
 * Rótulo curto para a tela: "Feriado nacional · Natal" / "Feriado · Aniversário da cidade" /
 * "Recesso · Férias de verão". O recesso vence o feriado nacional no rótulo: o que importa
 * ao aluno é que a arena está fechada, e o motivo é o que a academia escreveu.
 */
export function holidayLabel(h: Holiday): string {
  if (h.recess) return `Recesso · ${h.name}`
  return `${h.national ? 'Feriado nacional' : 'Feriado'} · ${h.name}`
}
