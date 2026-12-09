import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTtlMemo } from './ttlMemo'

/** Relógio de mentira: o teste avança o tempo à mão, sem timer. */
function clock(start = 1_000_000) {
  let t = start
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createTtlMemo', () => {
  it('guarda e devolve o valor; chave desconhecida é undefined', () => {
    const c = clock()
    const memo = createTtlMemo<string>({ maxEntries: 5, now: c.now })

    memo.set('a', 'um', 1000)

    expect(memo.get('a')).toEqual({ value: 'um' })
    expect(memo.get('b')).toBeUndefined()
  })

  it('o "não tem" (null) é uma entrada de verdade, diferente de chave ausente', () => {
    const c = clock()
    const memo = createTtlMemo<string | null>({ maxEntries: 5, now: c.now })

    memo.set('quebrada', null, 1000)

    expect(memo.get('quebrada')).toEqual({ value: null })
    expect(memo.get('outra')).toBeUndefined()
  })

  it('vale até o prazo: 1 ms antes ainda é acerto, no prazo já expirou', () => {
    const c = clock()
    const memo = createTtlMemo<string>({ maxEntries: 5, now: c.now })
    memo.set('a', 'um', 1000)

    c.advance(999)
    expect(memo.get('a')).toEqual({ value: 'um' })

    c.advance(1)
    expect(memo.get('a')).toBeUndefined()
  })

  it('cada entrada tem o prazo dela', () => {
    const c = clock()
    const memo = createTtlMemo<string>({ maxEntries: 5, now: c.now })
    memo.set('curta', 'x', 100)
    memo.set('longa', 'y', 10_000)

    c.advance(500)

    expect(memo.get('curta')).toBeUndefined()
    expect(memo.get('longa')).toEqual({ value: 'y' })
  })

  it('no teto, a entrada mais antiga sai e as outras ficam', () => {
    const c = clock()
    const memo = createTtlMemo<number>({ maxEntries: 3, now: c.now })

    memo.set('a', 1, 10_000)
    memo.set('b', 2, 10_000)
    memo.set('c', 3, 10_000)
    memo.set('d', 4, 10_000)

    expect(memo.size).toBe(3)
    expect(memo.get('a')).toBeUndefined()
    expect(memo.get('b')).toEqual({ value: 2 })
    expect(memo.get('c')).toEqual({ value: 3 })
    expect(memo.get('d')).toEqual({ value: 4 })
  })

  it('regravar uma chave renova o prazo e a põe como a mais nova (não é ela que sai)', () => {
    const c = clock()
    const memo = createTtlMemo<number>({ maxEntries: 2, now: c.now })
    memo.set('a', 1, 1000)
    memo.set('b', 2, 1000)

    c.advance(600)
    memo.set('a', 10, 1000) // a passa a ser a mais nova, com prazo novo
    memo.set('c', 3, 1000) // estoura o teto: sai a mais antiga, que agora é b

    expect(memo.get('b')).toBeUndefined()
    expect(memo.get('a')).toEqual({ value: 10 })
    c.advance(600) // 1200 ms desde o primeiro set de a, mas só 600 desde o segundo
    expect(memo.get('a')).toEqual({ value: 10 })
  })

  it('no teto, o que já expirou sai antes de qualquer entrada viva', () => {
    const c = clock()
    const memo = createTtlMemo<number>({ maxEntries: 2, now: c.now })
    memo.set('viva-antiga', 1, 10_000)
    memo.set('vencida', 2, 10)
    c.advance(50)

    memo.set('nova', 3, 10_000)

    // Só pela idade, sairia a "viva-antiga"; a vencida é que não vale mais nada.
    expect(memo.get('viva-antiga')).toEqual({ value: 1 })
    expect(memo.get('nova')).toEqual({ value: 3 })
    expect(memo.size).toBe(2)
  })

  it('size não conta o que já expirou, e clear esvazia', () => {
    const c = clock()
    const memo = createTtlMemo<number>({ maxEntries: 5, now: c.now })
    memo.set('a', 1, 100)
    memo.set('b', 2, 10_000)
    c.advance(200)

    expect(memo.size).toBe(1)

    memo.clear()
    expect(memo.size).toBe(0)
    expect(memo.get('b')).toBeUndefined()
  })

  it('sem relógio injetado usa Date.now, e o relógio falso do Vitest o move (a memória criada antes dele)', () => {
    const memo = createTtlMemo<number>({ maxEntries: 2 })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-09T12:00:00Z'))

    memo.set('a', 1, 60_000)
    vi.setSystemTime(new Date('2026-12-09T12:00:59.999Z'))
    expect(memo.get('a')).toEqual({ value: 1 })

    vi.setSystemTime(new Date('2026-12-09T12:01:00Z'))
    expect(memo.get('a')).toBeUndefined()
  })
})
