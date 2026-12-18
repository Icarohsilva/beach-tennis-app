import { describe, it, expect } from 'vitest'
import { partnerLinkPatch } from './partnerLink'

describe('partnerLinkPatch', () => {
  it('mensalista: grava só o código, nunca o parceiro', () => {
    const patch = partnerLinkPatch({ partner: 'totalpass', memberId: 'EQ2B3FBK', isSubscriber: true })
    expect(patch).toEqual({ totalpass_id: 'EQ2B3FBK', pending_partner: null })
    expect('partner' in patch).toBe(false)
  })

  it('quem não é mensalista vira aluno do parceiro', () => {
    expect(partnerLinkPatch({ partner: 'wellhub', memberId: '123', isSubscriber: false })).toEqual({
      partner: 'wellhub',
      wellhub_id: '123',
      pending_partner: null,
    })
  })

  it('sem código, só troca o parceiro', () => {
    expect(partnerLinkPatch({ partner: 'totalpass', memberId: null, isSubscriber: false })).toEqual({
      partner: 'totalpass',
      pending_partner: null,
    })
  })
})
