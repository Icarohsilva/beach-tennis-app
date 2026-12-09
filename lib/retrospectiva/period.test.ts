import { describe, expect, it } from 'vitest'
import { ATTENDANCE_TRACKING_START } from '@/lib/utils/attendanceReport'
import {
  ENTRY_UNTIL,
  MIN_STREAK_WEEKS,
  MIN_TREINOS,
  RETRO_WINDOW_START,
  RETRO_YEAR_END,
  retroWindow,
  shouldShowEntry,
} from './period'

describe('constantes da Retrospectiva', () => {
  it('o início da janela é a mesma constante do rastreio de frequência', () => {
    expect(RETRO_WINDOW_START).toBe(ATTENDANCE_TRACKING_START)
    expect(RETRO_WINDOW_START).toBe('2026-07-22')
  })

  it('fixa o fim do ano, o fim da porta de entrada e os mínimos', () => {
    expect(RETRO_YEAR_END).toBe('2026-12-31')
    expect(ENTRY_UNTIL).toBe('2027-01-31')
    expect(MIN_TREINOS).toBe(3)
    expect(MIN_STREAK_WEEKS).toBe(2)
  })
})

describe('retroWindow', () => {
  it('vai do início do rastreio até hoje enquanto o ano não acabou', () => {
    expect(retroWindow('2026-12-08')).toEqual({ from: '2026-07-22', to: '2026-12-08' })
  })

  it('trava o fim em 31/12 quando hoje já é do ano seguinte', () => {
    expect(retroWindow('2027-01-10').to).toBe('2026-12-31')
  })

  it('no último dia do ano o fim é o próprio dia', () => {
    expect(retroWindow('2026-12-31').to).toBe('2026-12-31')
  })

  it('antes do início do rastreio devolve janela de um dia, nunca invertida', () => {
    expect(retroWindow('2026-07-01')).toEqual({ from: '2026-07-22', to: '2026-07-22' })
  })

  it('no próprio dia do início a janela é de um dia', () => {
    expect(retroWindow('2026-07-22')).toEqual({ from: '2026-07-22', to: '2026-07-22' })
  })
})

describe('shouldShowEntry', () => {
  it('mostra com treinos suficientes até o último dia da porta de entrada', () => {
    expect(shouldShowEntry(3, '2027-01-31')).toBe(true)
    expect(shouldShowEntry(3, '2026-12-08')).toBe(true)
  })

  it('esconde depois do último dia da porta de entrada', () => {
    expect(shouldShowEntry(3, '2027-02-01')).toBe(false)
  })

  it('esconde com menos de 3 treinos', () => {
    expect(shouldShowEntry(2, '2026-12-08')).toBe(false)
    expect(shouldShowEntry(0, '2026-12-08')).toBe(false)
  })

  it('não tem limite inferior para hoje', () => {
    expect(shouldShowEntry(10, '2026-01-01')).toBe(true)
  })
})
