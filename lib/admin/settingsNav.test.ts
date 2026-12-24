import { describe, it, expect } from 'vitest'
import {
  SETTINGS_GROUPS,
  MOVED_SETTINGS,
  DEFAULT_SETTINGS_SLUG,
  isSettingsSlug,
  movedDestination,
} from './settingsNav'

describe('SETTINGS_GROUPS', () => {
  it('tem 3 grupos, com Conta por último', () => {
    expect(SETTINGS_GROUPS.map((g) => g.title)).toEqual(['Academia', 'Aulas e presença', 'Conta'])
  })
  it('tem 7 itens com slugs únicos', () => {
    const slugs = SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.slug))
    expect(slugs).toHaveLength(7)
    expect(new Set(slugs).size).toBe(7)
  })
  it('o slug padrão existe', () => {
    expect(isSettingsSlug(DEFAULT_SETTINGS_SLUG)).toBe(true)
  })
})

describe('isSettingsSlug', () => {
  it('recusa bloco que mudou de casa e lixo', () => {
    expect(isSettingsSlug('liga')).toBe(false)
    expect(isSettingsSlug('xyz')).toBe(false)
  })
})

describe('movedDestination', () => {
  it.each([
    ['cobranca', '/admin/financeiro/cobranca'],
    ['wellhub-app', '/admin/wellhub'],
    ['video', '/admin/integracoes'],
    ['liga', '/admin/liga'],
    ['torneios', '/admin/torneios'],
  ])('%s vai para %s', (slug, href) => {
    expect(movedDestination(slug)).toBe(href)
  })
  it('seção que ficou não tem destino', () => {
    expect(movedDestination('creditos')).toBeNull()
  })
  it('todo destino fica no painel admin', () => {
    expect(MOVED_SETTINGS).toHaveLength(5)
    for (const m of MOVED_SETTINGS) expect(m.href.startsWith('/admin/')).toBe(true)
  })
})
