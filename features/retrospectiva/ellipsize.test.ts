// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ellipsize, FALLBACK_ADVANCE, SLACK_PX, SORA_600_ADVANCE, textWidth } from './ellipsize'
import { measureWithFont, readFontAdvances } from './testing/woffAdvances'

// A régua é o arquivo da fonte, lido direto: medir a tabela contra a própria tabela
// não provaria nada (uma tabela adivinhada passaria em todos os testes de largura).
const FONT = readFontAdvances('lib/retrospectiva/fonts/sora-latin-600-normal.woff')

// Os mesmos valores do nome da arena em cardImage.tsx (ARENA_NAME_SIZE e CONTENT_WIDTH).
const SIZE = 42
const BOX = 900

/** Folga mínima exigida do resultado medido pela fonte de verdade, além da própria tabela. */
const MIN_REAL_SLACK = 60

/** Os três nomes que a versão antiga (classes de letra adivinhadas) deixava passar da caixa. */
const REVIEW_NAMES = [
  'Complexo Esportivo Amaral Mendes Beach Tennis',
  'Arena Mormaii Beach Sports Complex Brasil',
  'Beach Tennis Maresias Mamoré Mombaça Clube',
]

/** Nomes plausíveis de arena, com o tipo de letra que mais enganava a estimativa. */
const OTHER_NAMES = [
  'Arena Mamoré Mombaça Marmelada Muro Mamãe', // cheio de m
  'Clube Wimbledon Mwamba Wow Mundial Wembley', // cheio de m e w
  'IIII Illinois Inter Itapema Instituto Ilhéus', // maiúscula I (estreita)
  'Arena 11 111 1111 Beach 1011 Tennis 2026 Club', // dígitos, o 1 é estreito
  'Associação Atlética Açaí Coração São João Évora', // acentos
  'ARENA BEACH SPORTS CLUB DE ESPORTES DE AREIA NORTE', // caixa alta
  'Beach Point Praia do Forte Bahia Beach Tennis Escola',
  'Centro de Treinamento de Beach Tennis Ilha do Mel',
  'Arena Beach Tennis e Esportes de Areia Costa Dourada Norte 2', // 60 caracteres
]

const LONG_NAMES = [...REVIEW_NAMES, ...OTHER_NAMES]

/** Nomes curtos, que têm de passar intactos. */
const SHORT_NAMES = ['Arena Sol', 'Beach Tennis', 'Quadra Norte', 'ArenaHub', 'Mw Mw']

const ELLIPSIS = '…'

function realWidth(text: string): number {
  return measureWithFont(FONT, text, SIZE)
}

describe('SORA_600_ADVANCE: a tabela vem do arquivo da fonte', () => {
  it('cada entrada é exatamente o avanço que o arquivo WOFF declara', () => {
    for (const [ch, milli] of Object.entries(SORA_600_ADVANCE)) {
      const units = FONT.advanceByCodePoint.get(ch.codePointAt(0) ?? 0)
      expect(units, `U+${ch.codePointAt(0)?.toString(16)} não existe na fonte`).toBeDefined()
      expect((units ?? 0) * (1000 / FONT.unitsPerEm), `avanço de ${JSON.stringify(ch)}`).toBe(milli)
    }
  })

  it('cobre o ASCII imprimível, os acentos do português e as reticências', () => {
    const ascii = Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => String.fromCharCode(0x20 + i))
    const accented = Array.from('áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ')
    for (const ch of [...ascii, ...accented, ELLIPSIS]) {
      expect(SORA_600_ADVANCE[ch], `falta ${JSON.stringify(ch)}`).toBeGreaterThan(0)
    }
  })

  it('valores conhecidos da Sora 600 (as letras que a estimativa antiga errava)', () => {
    expect(SORA_600_ADVANCE['m']).toBe(978)
    expect(SORA_600_ADVANCE['w']).toBe(897)
    expect(SORA_600_ADVANCE['r']).toBe(417)
    expect(SORA_600_ADVANCE['t']).toBe(431)
    expect(SORA_600_ADVANCE['o']).toBe(679)
    expect(SORA_600_ADVANCE['I']).toBe(326)
    expect(SORA_600_ADVANCE['1']).toBe(425)
    expect(SORA_600_ADVANCE[ELLIPSIS]).toBe(839)
  })

  it('o avanço de reserva é a média das letras, não um palpite pequeno', () => {
    const letters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz')
    const mean = letters.reduce((sum, ch) => sum + SORA_600_ADVANCE[ch], 0) / letters.length
    expect(Math.abs(FALLBACK_ADVANCE - mean)).toBeLessThan(15)
  })
})

describe('textWidth', () => {
  it('soma os avanços da tabela no corpo pedido', () => {
    expect(textWidth('m', 1000)).toBe(978)
    expect(textWidth('mw', 1000)).toBe(978 + 897)
    expect(textWidth('mw', 42)).toBeCloseTo(((978 + 897) * 42) / 1000, 6)
  })

  it('bate com a medição direta no arquivo da fonte, para qualquer nome', () => {
    for (const name of [...LONG_NAMES, ...SHORT_NAMES]) {
      expect(textWidth(name, SIZE)).toBeCloseTo(realWidth(name), 6)
    }
  })

  it('caractere fora da tabela usa o avanço de reserva, e emoji conta uma vez só', () => {
    expect(textWidth('日', 1000)).toBe(FALLBACK_ADVANCE)
    expect(textWidth('😀', 1000)).toBe(FALLBACK_ADVANCE)
  })
})

describe('ellipsize', () => {
  it('nome que cabe volta idêntico', () => {
    for (const name of SHORT_NAMES) {
      expect(realWidth(name)).toBeLessThanOrEqual(BOX - SLACK_PX)
      expect(ellipsize(name, SIZE, BOX)).toBe(name)
    }
    expect(ellipsize('', SIZE, BOX)).toBe('')
  })

  it('os nomes longos são de fato cortados (o teste não é vazio)', () => {
    for (const name of LONG_NAMES) {
      expect(realWidth(name), name).toBeGreaterThan(BOX - SLACK_PX)
      expect(ellipsize(name, SIZE, BOX), name).not.toBe(name)
    }
  })

  describe.each(LONG_NAMES)('%s', (name) => {
    const cut = ellipsize(name, SIZE, BOX)

    it('termina em reticências e é um começo do nome', () => {
      expect(cut.endsWith(ELLIPSIS)).toBe(true)
      expect(name.startsWith(cut.slice(0, -1))).toBe(true)
    })

    it('com as reticências, cabe na caixa com a folga, medido pela fonte de verdade', () => {
      expect(realWidth(cut)).toBeLessThanOrEqual(BOX - MIN_REAL_SLACK)
      // E pela tabela, que é a conta que decide o corte.
      expect(textWidth(cut, SIZE)).toBeLessThanOrEqual(BOX - SLACK_PX)
    })

    it('não deixa espaço colado antes das reticências', () => {
      expect(cut).not.toMatch(/\s…$/)
    })

    it('corta o mínimo: é o maior começo que ainda cabe (conferido pela fonte de verdade)', () => {
      let best = 0
      for (let i = 0; i <= name.length; i++) {
        if (realWidth(name.slice(0, i) + ELLIPSIS) <= BOX - SLACK_PX) best = i
      }
      expect(cut).toBe(name.slice(0, best).trimEnd() + ELLIPSIS)
    })
  })

  it('os três nomes da revisão: a estimativa antiga estourava a caixa de 900 px, a tabela não', () => {
    // A versão antiga: 0,72 em para maiúscula e dígito, 0,34 para "ilIjtfr" e pontuação,
    // 0,58 para o resto, 1 em para as reticências e 40 px de folga. Reproduzida aqui só
    // para provar que estes nomes são mesmo os que ela errava.
    const legacy = (text: string): string => {
      const em = (ch: string): number =>
        /[A-ZÀ-ÖØ-Þ0-9@%&MW]/.test(ch) ? 0.72 : /[\s.,:;'!|ilIjtfr]/.test(ch) ? 0.34 : 0.58
      const widths = Array.from(text).map((ch) => em(ch) * SIZE)
      let used = SIZE
      let kept = 0
      while (kept < widths.length && used + widths[kept] <= BOX - 40) used += widths[kept++]
      return `${text.slice(0, kept).trimEnd()}${ELLIPSIS}`
    }
    for (const name of REVIEW_NAMES) {
      expect(realWidth(legacy(name)), `antiga: ${name}`).toBeGreaterThan(BOX)
      expect(realWidth(ellipsize(name, SIZE, BOX)), `nova: ${name}`).toBeLessThanOrEqual(BOX - MIN_REAL_SLACK)
    }
  })

  it('varrendo a largura da caixa, nunca passa do limite nem deixa espaço antes das reticências', () => {
    for (const name of LONG_NAMES) {
      for (let box = 200; box <= BOX; box += 7) {
        const cut = ellipsize(name, SIZE, box)
        expect(realWidth(cut), `${name} @${box}`).toBeLessThanOrEqual(Math.max(box - SLACK_PX, realWidth(ELLIPSIS)))
        expect(cut, `${name} @${box}`).not.toMatch(/\s…$/)
      }
    }
  })

  it('caixa menor que as próprias reticências: devolve só as reticências', () => {
    expect(ellipsize('Arena Sol', SIZE, 10)).toBe(ELLIPSIS)
  })

  it('corta por ponto de código: nunca deixa meio emoji', () => {
    const name = '😀'.repeat(40)
    const cut = ellipsize(name, SIZE, BOX)

    expect(cut.endsWith(ELLIPSIS)).toBe(true)
    expect(Array.from(cut.slice(0, -1)).every((ch) => ch === '😀')).toBe(true)
  })
})
