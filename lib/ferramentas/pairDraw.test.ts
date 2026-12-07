import { describe, it, expect } from 'vitest'
import { shuffleIntoPairs } from './pairDraw'

describe('shuffleIntoPairs', () => {
  it('sem ninguém, devolve lista vazia e sem sobra', () => {
    expect(shuffleIntoPairs([])).toEqual({ pairs: [], leftOver: null })
  })

  it('com número par, forma todas as duplas sem sobra', () => {
    const { pairs, leftOver } = shuffleIntoPairs(['Ana', 'Beto', 'Carla', 'Dudu'])
    expect(pairs).toHaveLength(2)
    expect(leftOver).toBeNull()
  })

  it('com número ímpar, uma pessoa fica de fora', () => {
    const { pairs, leftOver } = shuffleIntoPairs(['Ana', 'Beto', 'Carla'])
    expect(pairs).toHaveLength(1)
    expect(leftOver).not.toBeNull()
  })

  it('todo nome aparece exatamente uma vez, em dupla ou de fora', () => {
    const names = ['Ana', 'Beto', 'Carla', 'Dudu', 'Elis']
    const { pairs, leftOver } = shuffleIntoPairs(names)
    const seen = [...pairs.flat(), ...(leftOver ? [leftOver] : [])]
    expect(seen.sort()).toEqual([...names].sort())
  })

  it('com um gerador de número fixo, o resultado é determinístico', () => {
    // random() sempre 0 → o Fisher-Yates não troca nenhum par de posição,
    // então o resultado é a ordem original.
    const fixedRandom = () => 0
    const { pairs } = shuffleIntoPairs(['Ana', 'Beto', 'Carla', 'Dudu'], fixedRandom)
    expect(pairs).toEqual([['Ana', 'Beto'], ['Carla', 'Dudu']])
  })
})
