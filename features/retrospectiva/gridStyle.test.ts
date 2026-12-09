// features/retrospectiva/gridStyle.test.ts
// Regras de tamanho da variante `grid` do cartão (ver `gridStyle.ts`). Puras: o que cabe na
// caixa de verdade foi medido num Chromium (relatório da Task 10), aqui se prova a regra.
import { describe, it, expect } from 'vitest'
import { gridHeadlineClass, gridItemClass, gridLabelClass, gridValueClass } from './gridStyle'

/** Múltiplo de `--u` do tamanho de fonte de uma classe `text-[length:calc(var(--u)*N)]`. */
function units(cls: string): number {
  const match = /text-\[length:calc\(var\(--u\)\*([\d.]+)\)\]/.exec(cls)
  if (!match) throw new Error(`sem tamanho em --u: ${cls}`)
  return Number(match[1])
}

const COUNTS = [1, 2, 3, 4] as const

describe('gridValueClass', () => {
  it('o número cai de tamanho a cada estatística empilhada a mais', () => {
    const sizes = COUNTS.map((n) => units(gridValueClass(n, '34')))
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
    expect(new Set(sizes).size).toBe(4)
  })

  it('texto mais comprido nunca recebe tamanho MAIOR que o mais curto', () => {
    for (const count of COUNTS) {
      let anterior = Infinity
      for (let len = 1; len <= 60; len++) {
        const size = units(gridValueClass(count, 'x'.repeat(len)))
        expect(size).toBeLessThanOrEqual(anterior)
        anterior = size
      }
    }
  })

  it('"segunda-feira" (o dia mais comprido) cabe numa linha em qualquer degrau, sem quebrar no hífen', () => {
    // Largura útil 82 (100 - 2 x 9 de margem), letra de 0,64 do corpo.
    for (const count of COUNTS) {
      expect(13 * 0.64 * units(gridValueClass(count, 'segunda-feira'))).toBeLessThanOrEqual(82)
    }
  })

  it('"1.234.567" cabe numa linha em qualquer degrau', () => {
    for (const count of COUNTS) {
      expect(9 * 0.64 * units(gridValueClass(count, '1.234.567'))).toBeLessThanOrEqual(82)
    }
  })

  it('o nome de turma de 37 letras quebra em até três linhas, sem reticências', () => {
    for (const count of COUNTS) {
      const cls = gridValueClass(count, 'Beach Tennis Iniciante Terça e Quinta')
      expect(cls).not.toContain('line-clamp')
      // Várias linhas não podem ficar coladas: `leading-none` é só do número de uma linha.
      expect(cls).toContain('leading-[1.2]')
      expect(37 * 0.64 * units(cls)).toBeLessThanOrEqual(82 * 3)
    }
  })

  it('texto livre sem limite vira, no máximo, três linhas com reticências (regra deliberada)', () => {
    for (const count of COUNTS) {
      const cls = gridValueClass(count, 'Turma '.repeat(40).trim())
      expect(cls).toContain('line-clamp-3')
      // Altura de linha acima de 1,0: o clamp corta o que passa e comeria a barriga do "g".
      expect(cls).toContain('leading-[1.2]')
      expect(cls).not.toContain('leading-none')
    }
  })

  it('o número sem corte mantém `leading-none`, depois do tamanho', () => {
    for (const count of COUNTS) {
      const cls = gridValueClass(count, '34')
      expect(cls.endsWith(' leading-none')).toBe(true)
    }
  })

  it('contagem fora de 1-4 cai no degrau mais próximo, nunca quebra', () => {
    expect(gridValueClass(0, '34')).toBe(gridValueClass(1, '34'))
    expect(gridValueClass(9, '34')).toBe(gridValueClass(4, '34'))
  })
})

describe('gridHeadlineClass', () => {
  it('manchete curta é a maior, e o nome de arena de 60 letras é o menor tamanho', () => {
    const curta = units(gridHeadlineClass('O 2026 da Sol', 0))
    const media = units(gridHeadlineClass('Nosso 2026 na Arena Beach Tennis Sol', 0))
    const longa = units(gridHeadlineClass('x'.repeat(71), 0))
    expect(curta).toBeGreaterThan(media)
    expect(media).toBeGreaterThan(longa)
  })

  it('com 3 ou mais estatísticas a manchete ganha um teto, para sobrar altura', () => {
    const livre = units(gridHeadlineClass('O que mais enche a arena', 2))
    for (const count of [3, 4]) {
      expect(units(gridHeadlineClass('O que mais enche a arena', count))).toBeLessThan(livre)
    }
  })
})

describe('textos pequenos e respiros', () => {
  it('todo rótulo tem piso de 10px, para a caixa de 224 px não ficar ilegível', () => {
    for (const count of COUNTS) expect(gridLabelClass(count)).toMatch(/text-\[length:max\(10px,/)
  })

  it('a linha divisória e o respiro só existem entre estatísticas (a de uma só não tem)', () => {
    expect(gridItemClass(1)).toContain('py-0')
    for (const count of [2, 3, 4]) expect(gridItemClass(count)).not.toContain('py-0')
  })
})
