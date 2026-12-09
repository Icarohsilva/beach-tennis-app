import { describe, expect, it } from 'vitest'
import { BRAND } from './brand'

describe('BRAND', () => {
  it('a wordmark de duas cores soma o nome', () => {
    // Se alguém mudar uma ponta e esquecer a outra, o logo do app e o nome em texto divergem.
    expect(BRAND.wordmark.light + BRAND.wordmark.gold).toBe(BRAND.name)
  })

  it('o nome é ArenaOrbi e o slogan não está vazio', () => {
    expect(BRAND.name).toBe('ArenaOrbi')
    expect(BRAND.slogan.trim().length).toBeGreaterThan(0)
  })
})
