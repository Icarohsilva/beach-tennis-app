// lib/duelos/search.test.ts
// Regras puras da busca de adversários: o termo digitado (mínimo, escape do ilike, sem curinga) e o
// filtro de bloqueio nos dois sentidos. A consulta ao banco é testada em
// features/duelos/searchQueries.test.ts.
import { describe, it, expect } from 'vitest'
import { DUEL_LIMITS } from './rules'
import {
  normalizeSearchTerm,
  excludeBlocked,
  sortByRelevance,
  type DuelBlock,
  type DuelPlayerCard,
} from './search'

describe('normalizeSearchTerm', () => {
  it('abaixo do mínimo de caracteres não busca', () => {
    expect(DUEL_LIMITS.searchMinChars).toBe(3)
    expect(normalizeSearchTerm('ab')).toBeNull()
    expect(normalizeSearchTerm('')).toBeNull()
    expect(normalizeSearchTerm('   ')).toBeNull()
  })

  it('o mínimo conta DEPOIS do trim: espaços não completam o termo', () => {
    expect(normalizeSearchTerm('  ab  ')).toBeNull()
    expect(normalizeSearchTerm(' a b ')).toBe('a b')
  })

  it('apara as pontas', () => {
    expect(normalizeSearchTerm('  Ana ')).toBe('Ana')
  })

  it('escapa % e _ para o ilike ler como texto', () => {
    expect(normalizeSearchTerm('50%_')).toBe('50\\%\\_')
  })

  it('escapa a barra invertida ANTES dos outros, senão "\\%" viraria curinga', () => {
    // a \ b: três caracteres, a barra vira "\\"
    expect(normalizeSearchTerm('a\\b')).toBe('a\\\\b')
    // \% : a barra e o percentual, cada um com o seu escape
    expect(normalizeSearchTerm('x\\%')).toBe('x\\\\\\%')
  })

  it('só curinga NÃO lista todo mundo: o mínimo conta o digitado e o curinga sai escapado', () => {
    // "%%%" passa do mínimo, mas vira texto literal "%%%" e não casa com nome nenhum
    expect(normalizeSearchTerm('%%%')).toBe('\\%\\%\\%')
    expect(normalizeSearchTerm('___')).toBe('\\_\\_\\_')
  })

  it('"*" é curinga para o PostgREST no ilike e não tem escape: sai do termo', () => {
    expect(normalizeSearchTerm('***')).toBeNull()
    expect(normalizeSearchTerm('*Ana*')).toBe('Ana')
    expect(normalizeSearchTerm('a*b')).not.toContain('*')
  })

  it('junta espaços repetidos e troca tab/quebra de linha por espaço', () => {
    expect(normalizeSearchTerm('Ana   Paula')).toBe('Ana Paula')
    expect(normalizeSearchTerm('Ana\tPaula\n')).toBe('Ana Paula')
  })

  it('tira caractere de controle (um NUL derrubaria a consulta no Postgres)', () => {
    expect(normalizeSearchTerm('Ana\u0000')).toBe('Ana')
    expect(normalizeSearchTerm('\u0000\u0000\u0000')).toBeNull()
  })

  it('termo gigante é cortado: a URL da consulta não estoura', () => {
    const out = normalizeSearchTerm('a'.repeat(500)) as string
    expect(out.length).toBe(80)
  })

  it('mantém acento e maiúscula como foram digitados', () => {
    expect(normalizeSearchTerm('João')).toBe('João')
  })
})

describe('excludeBlocked', () => {
  const VIEWER = 'viewer'
  const card = (id: string) => ({ id, name: id })
  const cards = [card('a'), card('b'), card('c')]

  it('sem bloqueio devolve todos', () => {
    expect(excludeBlocked(cards, [], VIEWER).map((c) => c.id)).toEqual(['a', 'b', 'c'])
  })

  it('exclui quem EU bloqueei', () => {
    const blocks: DuelBlock[] = [{ blocker_id: VIEWER, blocked_id: 'b' }]
    expect(excludeBlocked(cards, blocks, VIEWER).map((c) => c.id)).toEqual(['a', 'c'])
  })

  it('exclui quem ME bloqueou', () => {
    const blocks: DuelBlock[] = [{ blocker_id: 'c', blocked_id: VIEWER }]
    expect(excludeBlocked(cards, blocks, VIEWER).map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('exclui os dois sentidos juntos', () => {
    const blocks: DuelBlock[] = [
      { blocker_id: VIEWER, blocked_id: 'a' },
      { blocker_id: 'c', blocked_id: VIEWER },
    ]
    expect(excludeBlocked(cards, blocks, VIEWER).map((c) => c.id)).toEqual(['b'])
  })

  it('bloqueio entre OUTRAS duas pessoas não tira nenhuma delas da minha busca', () => {
    const blocks: DuelBlock[] = [{ blocker_id: 'a', blocked_id: 'b' }]
    expect(excludeBlocked(cards, blocks, VIEWER).map((c) => c.id)).toEqual(['a', 'b', 'c'])
  })

  it('não altera a lista de entrada', () => {
    const blocks: DuelBlock[] = [{ blocker_id: VIEWER, blocked_id: 'a' }]
    const input = [...cards]
    excludeBlocked(input, blocks, VIEWER)
    expect(input).toEqual(cards)
  })
})

describe('sortByRelevance', () => {
  const player = (id: string, name: string): DuelPlayerCard => ({
    id,
    name,
    avatarUrl: null,
    city: null,
    sports: [],
    arenas: [],
    rank: null,
  })

  it('nome que COMEÇA com o termo vem antes de palavra que começa, e esta antes do meio do nome', () => {
    const out = sortByRelevance(
      [
        player('1', 'Mariana Souza'), // "ana" no meio da palavra
        player('2', 'Paula Ana Lima'), // palavra que começa com "ana"
        player('3', 'Ana Beatriz'), // nome que começa com "ana"
      ],
      'ana',
    )
    expect(out.map((c) => c.id)).toEqual(['3', '2', '1'])
  })

  it('dentro do mesmo grau, ordem alfabética em pt-BR e depois o id', () => {
    const out = sortByRelevance(
      [player('2', 'Ana Zélia'), player('1', 'Ana Álvares'), player('3', 'Ana Álvares')],
      'ana',
    )
    expect(out.map((c) => c.id)).toEqual(['1', '3', '2'])
  })

  it('ignora maiúscula e lê o termo ESCAPADO que normalizeSearchTerm devolve', () => {
    const out = sortByRelevance([player('2', 'A50%_ Silva'), player('1', 'Zeca 50%_')], '50\\%\\_')
    // o termo chega escapado ("50\%\_"), mas a comparação é com o texto "50%_": a palavra que
    // COMEÇA com ele (Zeca 50%_) vem antes do que só o tem no meio (A50%_)
    expect(out.map((c) => c.id)).toEqual(['1', '2'])
    expect(sortByRelevance([player('1', 'ANA')], 'ana').map((c) => c.id)).toEqual(['1'])
  })

  it('devolve lista nova e não mexe na de entrada', () => {
    const input = [player('2', 'Bia'), player('1', 'Ana')]
    const out = sortByRelevance(input, 'a')
    expect(out).not.toBe(input)
    expect(input.map((c) => c.id)).toEqual(['2', '1'])
  })
})
