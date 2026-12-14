// Regras puras de preço do aluguel de quadra: faixas por dia/hora, desconto e cupom.
// Dinheiro sempre em centavos inteiros.

export interface PriceBand {
  dayOfWeek: number // 0 = domingo ... 6 = sábado
  start: string // HH:MM
  end: string // HH:MM; '24:00' = fim do dia
  pricePerHourCents: number
}

const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const SLICE_MIN = 30

/** 'HH:MM' → minutos; só aceita :00 e :30, e '24:00' como fim do dia. */
function toMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (min % SLICE_MIN !== 0) return null
  if (h === 24 && min === 0) return 1440
  if (h > 23) return null
  return h * 60 + min
}

export function validatePriceBands(bands: PriceBand[]): { ok: true } | { ok: false; error: string } {
  const parsed: { day: number; s: number; e: number }[] = []
  for (const b of bands) {
    if (!Number.isInteger(b.dayOfWeek) || b.dayOfWeek < 0 || b.dayOfWeek > 6) {
      return { ok: false, error: 'Dia da semana inválido.' }
    }
    const s = toMinutes(b.start)
    const e = toMinutes(b.end)
    if (s === null || e === null) return { ok: false, error: 'Horários das faixas devem ser em :00 ou :30.' }
    if (e <= s) return { ok: false, error: 'O fim da faixa deve ser depois do início.' }
    if (!Number.isInteger(b.pricePerHourCents) || b.pricePerHourCents <= 0) {
      return { ok: false, error: 'O preço da faixa deve ser maior que zero.' }
    }
    parsed.push({ day: b.dayOfWeek, s, e })
  }
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i]
      const b = parsed[j]
      if (a.day === b.day && a.s < b.e && b.s < a.e) {
        return { ok: false, error: `Faixas de preço se sobrepõem na ${DAY_NAMES[a.day]}.` }
      }
    }
  }
  return { ok: true }
}

/**
 * Preço do aluguel em centavos. Fatias de 30 min a partir de `start`; cada fatia usa a faixa
 * do dia que cobre o INÍCIO dela. Arredonda no total. Fatia sem faixa → null.
 */
export function rentalBaseCents(bands: PriceBand[], date: string, start: string, durationMin: number): number | null {
  const startMin = toMinutes(start)
  if (startMin === null || !Number.isInteger(durationMin) || durationMin <= 0 || durationMin % SLICE_MIN !== 0) return null
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay()
  if (Number.isNaN(dow)) return null
  const dayBands = bands
    .filter((b) => b.dayOfWeek === dow)
    .map((b) => ({ s: toMinutes(b.start), e: toMinutes(b.end), p: b.pricePerHourCents }))
  let sum = 0
  for (let t = startMin; t < startMin + durationMin; t += SLICE_MIN) {
    const band = dayBands.find((b) => b.s !== null && b.e !== null && b.s <= t && t < b.e)
    if (!band) return null
    sum += band.p
  }
  return Math.round(sum / 2)
}

export type DiscountSource = 'student' | 'coupon' | 'admin'

export interface DiscountOffer {
  kind: 'percent' | 'fixed'
  value: number // percent 1–100; fixed em centavos
}

function offerCents(baseCents: number, o: DiscountOffer | null): number {
  if (!o) return 0
  const raw = o.kind === 'percent' ? Math.round((baseCents * o.value) / 100) : o.value
  return Math.max(0, Math.min(baseCents, raw))
}

/** Desconto não acumula: vale o maior. Empate: aluno > avulso (admin) > cupom. */
export function bestDiscount(i: {
  baseCents: number
  studentPct: number
  coupon: DiscountOffer | null
  admin: DiscountOffer | null
}): { cents: number; source: DiscountSource | null } {
  // ordem de prioridade no empate
  const candidates: { source: DiscountSource; cents: number }[] = [
    { source: 'student', cents: offerCents(i.baseCents, i.studentPct > 0 ? { kind: 'percent', value: i.studentPct } : null) },
    { source: 'admin', cents: offerCents(i.baseCents, i.admin) },
    { source: 'coupon', cents: offerCents(i.baseCents, i.coupon) },
  ]
  let best: { source: DiscountSource | null; cents: number } = { source: null, cents: 0 }
  for (const c of candidates) if (c.cents > best.cents) best = c
  return best
}

export function normalizeCouponCode(raw: string): string | null {
  const code = raw.replace(/\s+/g, '').toUpperCase()
  return /^[A-Z0-9_-]{3,20}$/.test(code) ? code : null
}

export function couponProblem(
  c: { is_active: boolean; valid_from: string | null; valid_until: string | null; max_uses: number | null; uses: number },
  today: string,
): string | null {
  if (!c.is_active) return 'Cupom inválido.'
  if (c.valid_from && today < c.valid_from) return 'Este cupom ainda não está valendo.'
  if (c.valid_until && today > c.valid_until) return 'Este cupom venceu.'
  if (c.max_uses !== null && c.uses >= c.max_uses) return 'Este cupom já foi usado o máximo de vezes.'
  return null
}
