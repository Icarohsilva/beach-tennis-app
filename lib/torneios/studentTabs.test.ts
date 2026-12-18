import { describe, it, expect } from 'vitest'
import { TOURNAMENT_TABS, resolveTournamentTab, tabEmptyText, type TabState } from './studentTabs'

const base: TabState = { standingsHidden: false, hasStandings: true, hasGroupTables: false, hasMatches: true, hasBracket: false }

describe('resolveTournamentTab', () => {
  it('aceita uma aba válida', () => {
    expect(resolveTournamentTab('jogos')).toBe('jogos')
    expect(resolveTournamentTab('classificacao')).toBe('classificacao')
  })
  it('lixo, vazio, maiúscula e ausente caem em Sobre', () => {
    for (const v of [undefined, '', 'xyz', 'JOGOS']) expect(resolveTournamentTab(v)).toBe('sobre')
  })
  it('valor repetido usa o primeiro', () => {
    expect(resolveTournamentTab(['classificacao', 'jogos'])).toBe('classificacao')
  })
})

describe('TOURNAMENT_TABS', () => {
  it('rótulos na ordem', () => {
    expect(TOURNAMENT_TABS.map((t) => t.label)).toEqual(['Sobre', 'Classificação', 'Jogos'])
  })
})

describe('tabEmptyText', () => {
  it('Sobre nunca é vazia', () => {
    expect(tabEmptyText('sobre', { ...base, hasStandings: false, hasMatches: false })).toBeNull()
  })
  it('classificação escondida (Super) avisa que sai no encerramento', () => {
    expect(tabEmptyText('classificacao', { ...base, standingsHidden: true, hasStandings: false })).toContain('encerrado')
  })
  it('sem resultados ainda', () => {
    const s = { ...base, hasStandings: false, hasGroupTables: false }
    expect(tabEmptyText('classificacao', s)).toContain('resultados')
  })
  it('com tabela ou grupos não há aviso', () => {
    expect(tabEmptyText('classificacao', base)).toBeNull()
    expect(tabEmptyText('classificacao', { ...base, hasStandings: false, hasGroupTables: true })).toBeNull()
  })
  it('jogos sem chave fala do sorteio; com confrontos não há aviso', () => {
    expect(tabEmptyText('jogos', { ...base, hasMatches: false, hasBracket: false })).toContain('sorteio')
    expect(tabEmptyText('jogos', base)).toBeNull()
  })
})
