import { describe, it, expect } from 'vitest'
import { buildNewAcademyAlertHtml } from './platformAlerts'

const BASE = {
  orgId: 'org-1',
  name: 'Arena Central',
  slug: 'arena-central',
  ownerName: 'Ana Souza',
  ownerEmail: 'ana@arena.com',
}

describe('buildNewAcademyAlertHtml', () => {
  it('inclui nome, slug, dono e link para o painel', () => {
    const html = buildNewAcademyAlertHtml(BASE)
    expect(html).toContain('Arena Central')
    expect(html).toContain('arena-central')
    expect(html).toContain('Ana Souza')
    expect(html).toContain('ana@arena.com')
    expect(html).toContain('/super-admin/org-1')
  })

  it('sem cidade/estado mostra "não informado"', () => {
    const html = buildNewAcademyAlertHtml(BASE)
    expect(html).toContain('não informado')
  })

  it('com cidade/estado mostra os dois', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, city: 'Recife', state: 'PE' })
    expect(html).toContain('Recife/PE')
  })

  it('sem telefone do dono não quebra', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, ownerPhone: null })
    expect(html).not.toContain('null')
  })

  it('com telefone do dono inclui ele', () => {
    const html = buildNewAcademyAlertHtml({ ...BASE, ownerPhone: '11999990000' })
    expect(html).toContain('11999990000')
  })
})
