import { describe, expect, it } from 'vitest'
import {
  bestDiscount,
  couponProblem,
  normalizeCouponCode,
  rentalBaseCents,
  validatePriceBands,
} from './pricing'

// 2026-12-14 é segunda (dayOfWeek = 1)
const seg = (start: string, end: string, cents: number) => ({ dayOfWeek: 1, start, end, pricePerHourCents: cents })

describe('rentalBaseCents', () => {
  it('preço de uma faixa', () => {
    expect(rentalBaseCents([seg('18:00', '22:00', 12000)], '2026-12-14', '18:00', 90)).toBe(18000)
  })
  it('atravessa faixa', () => {
    expect(rentalBaseCents([seg('17:00', '18:00', 8000), seg('18:00', '22:00', 12000)], '2026-12-14', '17:30', 60)).toBe(10000)
  })
  it('arredonda no total, não por fatia', () => {
    expect(rentalBaseCents([seg('18:00', '19:00', 8001)], '2026-12-14', '18:00', 60)).toBe(8001)
  })
  it('fatia sem faixa dá null', () => {
    expect(rentalBaseCents([seg('18:00', '19:00', 8000)], '2026-12-14', '18:30', 60)).toBeNull()
  })
  it('duração que não é múltiplo de 30 dá null', () => {
    expect(rentalBaseCents([seg('18:00', '22:00', 8000)], '2026-12-14', '18:00', 45)).toBeNull()
  })
  it('dia sem faixa dá null', () => {
    expect(rentalBaseCents([seg('18:00', '22:00', 8000)], '2026-12-15', '18:00', 60)).toBeNull()
  })
  it('faixa que vai até 24:00', () => {
    expect(rentalBaseCents([seg('22:00', '24:00', 9000)], '2026-12-14', '23:00', 60)).toBe(9000)
  })
})

describe('validatePriceBands', () => {
  it('recusa sobreposição no mesmo dia', () => {
    expect(validatePriceBands([seg('18:00', '20:00', 1), seg('19:30', '21:00', 1)])).toEqual({
      ok: false,
      error: 'Faixas de preço se sobrepõem na segunda.',
    })
  })
  it('aceita faixas coladas', () => {
    expect(validatePriceBands([seg('18:00', '20:00', 1), seg('20:00', '21:00', 1)]).ok).toBe(true)
  })
  it('só :00 e :30', () => {
    expect(validatePriceBands([seg('18:15', '20:00', 1)]).ok).toBe(false)
  })
  it('preço positivo', () => {
    expect(validatePriceBands([seg('18:00', '20:00', 0)]).ok).toBe(false)
  })
  it('fim depois do início', () => {
    expect(validatePriceBands([seg('20:00', '18:00', 1)]).ok).toBe(false)
  })
})

describe('bestDiscount', () => {
  it('cupom maior que aluno', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 10, coupon: { kind: 'percent', value: 15 }, admin: null })).toEqual({ cents: 1500, source: 'coupon' })
  })
  it('empate: aluno vence cupom', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 10, coupon: { kind: 'fixed', value: 1000 }, admin: null })).toEqual({ cents: 1000, source: 'student' })
  })
  it('empate: aluno vence avulso', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 10, coupon: null, admin: { kind: 'fixed', value: 1000 } })).toEqual({ cents: 1000, source: 'student' })
  })
  it('empate: avulso vence cupom', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: { kind: 'fixed', value: 2000 }, admin: { kind: 'percent', value: 20 } })).toEqual({ cents: 2000, source: 'admin' })
  })
  it('limitado ao preço base', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: { kind: 'fixed', value: 20000 }, admin: null })).toEqual({ cents: 10000, source: 'coupon' })
  })
  it('sem desconto', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: null, admin: null })).toEqual({ cents: 0, source: null })
  })
  it('avulso maior que cupom', () => {
    expect(bestDiscount({ baseCents: 10000, studentPct: 0, coupon: { kind: 'percent', value: 20 }, admin: { kind: 'fixed', value: 2000 } })).toEqual({ cents: 2000, source: 'admin' })
  })
})

describe('cupom', () => {
  it('normaliza o código', () => {
    expect(normalizeCouponCode('  verao 10 ')).toBe('VERAO10')
    expect(normalizeCouponCode('ab')).toBeNull()
    expect(normalizeCouponCode('a'.repeat(21))).toBeNull()
    expect(normalizeCouponCode('ver@o')).toBeNull()
  })
  const c = { is_active: true, valid_from: '2026-12-01', valid_until: '2026-12-31', max_uses: 10, uses: 3 }
  it('problemas do cupom', () => {
    expect(couponProblem(c, '2026-12-10')).toBeNull()
    expect(couponProblem({ ...c, is_active: false }, '2026-12-10')).toBe('Cupom inválido.')
    expect(couponProblem(c, '2026-11-30')).toBe('Este cupom ainda não está valendo.')
    expect(couponProblem(c, '2027-01-01')).toBe('Este cupom venceu.')
    expect(couponProblem({ ...c, uses: 10 }, '2026-12-10')).toBe('Este cupom já foi usado o máximo de vezes.')
    expect(couponProblem({ ...c, valid_from: null, valid_until: null, max_uses: null }, '2030-01-01')).toBeNull()
  })
})
