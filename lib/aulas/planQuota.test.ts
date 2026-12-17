import { describe, it, expect } from 'vitest'
import { planQuotaAvailable } from './planQuota'

describe('planQuotaAvailable', () => {
  it('sem plano nunca', () => {
    expect(planQuotaAvailable({ hasPlan: false, quotaEnforced: false, remaining: null })).toBe(false)
    expect(planQuotaAvailable({ hasPlan: false, quotaEnforced: true, remaining: 5 })).toBe(false)
  })
  it('plano e cota desligada: ilimitado', () => {
    expect(planQuotaAvailable({ hasPlan: true, quotaEnforced: false, remaining: null })).toBe(true)
  })
  it('plano e cota ligada: só enquanto sobrar', () => {
    expect(planQuotaAvailable({ hasPlan: true, quotaEnforced: true, remaining: 0 })).toBe(false)
    expect(planQuotaAvailable({ hasPlan: true, quotaEnforced: true, remaining: null })).toBe(false)
    expect(planQuotaAvailable({ hasPlan: true, quotaEnforced: true, remaining: 3 })).toBe(true)
  })
})
