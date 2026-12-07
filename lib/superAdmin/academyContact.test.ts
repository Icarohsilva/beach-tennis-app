import { describe, it, expect } from 'vitest'
import {
  resolveContactPhone,
  isRecentAcademy,
  buildAcademyCheckinMessage,
  buildAcademyWelcomeMessage,
  RECENT_ACADEMY_DAYS,
} from './academyContact'

describe('resolveContactPhone', () => {
  it('prefere o whatsapp da academia', () => {
    expect(resolveContactPhone({ whatsapp: '11999990000', ownerPhone: '11888880000' })).toBe(
      '11999990000',
    )
  })

  it('cai para o telefone do dono quando a academia não tem whatsapp', () => {
    expect(resolveContactPhone({ whatsapp: null, ownerPhone: '11888880000' })).toBe('11888880000')
  })

  it('retorna null sem nenhum dos dois', () => {
    expect(resolveContactPhone({ whatsapp: null, ownerPhone: null })).toBeNull()
  })

  it('ignora whatsapp só com espaço', () => {
    expect(resolveContactPhone({ whatsapp: '   ', ownerPhone: '11888880000' })).toBe('11888880000')
  })
})

describe('isRecentAcademy', () => {
  const NOW = new Date('2026-12-07T12:00:00Z')

  it('academia criada hoje é recente', () => {
    expect(isRecentAcademy(NOW.toISOString(), NOW)).toBe(true)
  })

  it(`academia criada há ${RECENT_ACADEMY_DAYS} dias ainda é recente`, () => {
    expect(isRecentAcademy(new Date(NOW.getTime() - RECENT_ACADEMY_DAYS * 86_400_000).toISOString(), NOW)).toBe(
      true,
    )
  })

  it('academia criada 1 dia além do limite não é mais recente', () => {
    const past = new Date(NOW.getTime() - (RECENT_ACADEMY_DAYS + 1) * 86_400_000).toISOString()
    expect(isRecentAcademy(past, NOW)).toBe(false)
  })
})

describe('buildAcademyCheckinMessage', () => {
  it('usa o primeiro nome do dono', () => {
    const msg = buildAcademyCheckinMessage({ name: 'Arena Central', ownerName: 'Ana Souza' })
    expect(msg).toContain('Oi, Ana!')
    expect(msg).toContain('Arena Central')
  })

  it('sem nome do dono cai para saudação genérica', () => {
    const msg = buildAcademyCheckinMessage({ name: 'Arena Central', ownerName: null })
    expect(msg.startsWith('Oi!')).toBe(true)
  })
})

describe('buildAcademyWelcomeMessage', () => {
  it('inclui o link do manual e o nome da academia', () => {
    const msg = buildAcademyWelcomeMessage(
      { name: 'Arena Central', ownerName: 'Ana Souza' },
      'https://arenahub.website/ajuda/academia',
    )
    expect(msg).toContain('https://arenahub.website/ajuda/academia')
    expect(msg).toContain('Arena Central')
    expect(msg).toContain('Oi, Ana!')
  })
})
