import { describe, it, expect } from 'vitest'
import { buildWellhubRequestMessage } from './partnerRequestMessage'

describe('buildWellhubRequestMessage', () => {
  it('inclui o nome da academia, a URL do webhook e os 3 campos pedidos', () => {
    const msg = buildWellhubRequestMessage({
      orgName: 'Academia Hudson Barros',
      webhookUrl: 'https://arenahub.website/api/webhooks/wellhub',
    })
    expect(msg).toContain('Academia Hudson Barros')
    expect(msg).toContain('https://arenahub.website/api/webhooks/wellhub')
    expect(msg).toContain('Gym ID')
    expect(msg).toContain('webhook secret')
    expect(msg).toContain('API key')
  })
})
