import { describe, expect, it } from 'vitest'
import { COURTS_ADDON_REQUIRED_MESSAGE, courtsAddonActive } from './courtsAddon'

describe('courtsAddonActive', () => {
  const now = new Date('2026-12-10T12:00:00Z')

  it('libera cortesia e ativo, bloqueia none e cancelado', () => {
    expect(courtsAddonActive({ status: 'none', trialEndsAt: null }, now)).toBe(false)
    expect(courtsAddonActive({ status: 'comped', trialEndsAt: null }, now)).toBe(true)
    expect(courtsAddonActive({ status: 'active', trialEndsAt: null }, now)).toBe(true)
    expect(courtsAddonActive({ status: 'cancelled', trialEndsAt: null }, now)).toBe(false)
  })

  it('trial vale até o instante do fim', () => {
    expect(courtsAddonActive({ status: 'trial', trialEndsAt: '2026-12-11T00:00:00Z' }, now)).toBe(true)
    expect(courtsAddonActive({ status: 'trial', trialEndsAt: '2026-12-10T12:00:00Z' }, now)).toBe(false)
    expect(courtsAddonActive({ status: 'trial', trialEndsAt: null }, now)).toBe(false)
  })

  it('a mensagem de bloqueio é a combinada', () => {
    expect(COURTS_ADDON_REQUIRED_MESSAGE).toBe(
      'O aluguel de quadras é um adicional. Fale com a ArenaOrbi para liberar.',
    )
  })
})
