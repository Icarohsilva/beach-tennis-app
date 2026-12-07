import { describe, it, expect } from 'vitest'
import { buildSupportRequestMessage, PLATFORM_SUPPORT_WHATSAPP } from './platformSupport'

describe('buildSupportRequestMessage', () => {
  it('identifica a academia que está escrevendo', () => {
    const msg = buildSupportRequestMessage('Arena Central', 'arena-central')
    expect(msg).toContain('Arena Central')
    expect(msg).toContain('arena-central')
  })
})

describe('PLATFORM_SUPPORT_WHATSAPP', () => {
  it('tem um valor padrão não vazio', () => {
    expect(PLATFORM_SUPPORT_WHATSAPP.length).toBeGreaterThan(0)
  })
})
