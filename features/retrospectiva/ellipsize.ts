// features/retrospectiva/ellipsize.ts
// Corta um texto com reticências para caber numa caixa de largura conhecida, medindo
// cada letra com a largura REAL da fonte do cartão. Existe porque o `textOverflow:
// 'ellipsis'` do Satori não é confiável: ele mede as reticências com outra métrica, e
// elas saem fora da caixa e são cortadas pelo `overflow: hidden` (o nome de 60 letras
// terminava em "Areia C." com um único ponto).
//
// A primeira versão adivinhava a largura por classes de letra (0,58 em para quase
// tudo). Errava feio: o "m" tem 0,978 em, o "w" 0,897, o "r" só 0,417, e as reticências
// 0,839; nomes de arena comuns passavam da caixa e perdiam as reticências do mesmo
// jeito. Por isso a tabela abaixo sai do arquivo da fonte, não de estimativa.

/**
 * Avanço horizontal de cada caractere na Sora peso 600, em milésimos de em (a fonte
 * tem 1.000 unidades por em, então o valor do arquivo é o próprio milésimo).
 *
 * Origem: `lib/retrospectiva/fonts/sora-latin-600-normal.woff`, o mesmo arquivo que o
 * Satori recebe em `fonts.ts`. Para regenerar (troca de fonte ou de peso): ler do WOFF
 * as tabelas `head` (unitsPerEm), `hhea` (numberOfHMetrics), `hmtx` (advanceWidth por
 * glifo) e `cmap` (caractere → glifo), e dividir cada avanço pela unitsPerEm. O teste
 * `ellipsize.test.ts` relê o WOFF e compara com esta tabela caractere a caractere, então
 * uma tabela velha ou adivinhada derruba a suíte.
 *
 * Cobre o ASCII imprimível, o Latin-1 (os acentos do português) e as aspas, os
 * travessões e as reticências. Kerning (GPOS) fica de fora: é pequeno perto da folga.
 */
export const SORA_600_ADVANCE: Readonly<Record<string, number>> = {
  ' ': 216, '!': 310, '"': 473, '#': 712, '$': 651, '%': 877,
  '&': 717, '\'': 266, '(': 387, ')': 387, '*': 569, '+': 594,
  ',': 269, '-': 507, '.': 269, '/': 386, '0': 756, '1': 425,
  '2': 627, '3': 626, '4': 662, '5': 637, '6': 678, '7': 596,
  '8': 657, '9': 678, ':': 269, ';': 269, '<': 594, '=': 590,
  '>': 594, '?': 559, '@': 1126, 'A': 773, 'B': 688, 'C': 799,
  'D': 785, 'E': 596, 'F': 560, 'G': 832, 'H': 801, 'I': 326,
  'J': 642, 'K': 728, 'L': 553, 'M': 954, 'N': 867, 'O': 865,
  'P': 658, 'Q': 865, 'R': 720, 'S': 674, 'T': 610, 'U': 780,
  'V': 729, 'W': 1062, 'X': 713, 'Y': 655, 'Z': 650, '[': 387,
  '\\': 386, ']': 387, '^': 602, '_': 585, '`': 300, 'a': 588,
  'b': 699, 'c': 610, 'd': 699, 'e': 620, 'f': 381, 'g': 683,
  'h': 648, 'i': 325, 'j': 332, 'k': 617, 'l': 305, 'm': 978,
  'n': 648, 'o': 679, 'p': 699, 'q': 699, 'r': 417, 's': 549,
  't': 431, 'u': 639, 'v': 584, 'w': 897, 'x': 587, 'y': 562,
  'z': 497, '{': 387, '|': 375, '}': 387, '~': 527, '\u00a0': 216,
  '¡': 310, '¢': 611, '£': 632, '¤': 677, '¥': 652, '¦': 375,
  '§': 593, '¨': 300, '©': 716, 'ª': 428, '«': 614, '¬': 622,
  '\u00ad': 432, '®': 678, '¯': 300, '°': 406, '±': 610, '²': 380,
  '³': 381, '´': 300, 'µ': 676, '¶': 639, '·': 269, '¸': 300,
  '¹': 263, 'º': 473, '»': 614, '¼': 843, '½': 866, '¾': 944,
  '¿': 559, 'À': 773, 'Á': 773, 'Â': 773, 'Ã': 773, 'Ä': 773,
  'Å': 773, 'Æ': 979, 'Ç': 799, 'È': 596, 'É': 596, 'Ê': 596,
  'Ë': 596, 'Ì': 326, 'Í': 326, 'Î': 326, 'Ï': 326, 'Ð': 785,
  'Ñ': 867, 'Ò': 865, 'Ó': 865, 'Ô': 865, 'Õ': 865, 'Ö': 865,
  '×': 594, 'Ø': 865, 'Ù': 780, 'Ú': 780, 'Û': 780, 'Ü': 780,
  'Ý': 655, 'Þ': 642, 'ß': 658, 'à': 588, 'á': 588, 'â': 588,
  'ã': 588, 'ä': 588, 'å': 588, 'æ': 957, 'ç': 610, 'è': 620,
  'é': 620, 'ê': 620, 'ë': 620, 'ì': 325, 'í': 325, 'î': 325,
  'ï': 325, 'ð': 665, 'ñ': 648, 'ò': 679, 'ó': 679, 'ô': 679,
  'õ': 679, 'ö': 679, '÷': 594, 'ø': 679, 'ù': 639, 'ú': 639,
  'û': 639, 'ü': 639, 'ý': 562, 'þ': 699, 'ÿ': 562, '–': 521,
  '—': 909, '‘': 261, '’': 261, '“': 482, '”': 482, '…': 839,
}

/**
 * Avanço de quem não está na tabela (emoji, outro alfabeto, acento solto): a média das
 * letras da Sora 600 (~659). O caractere sem glifo na fonte nem aparece, então medir
 * como uma letra média só erra para o lado seguro.
 */
export const FALLBACK_ADVANCE = 660

/**
 * Folga, em px, que `ellipsize` deixa livre dentro da caixa. A tabela é exata para a
 * soma dos avanços, mas o Satori aplica kerning e arredonda por glifo, então o render
 * não coincide com ela por pouco. Medido no PNG real de 8 nomes (m e w, caixa alta, só
 * "i"), o último pixel de tinta ficou de 4 px ANTES a 7 px DEPOIS do fim que a tabela
 * prevê, e a última reticência parou a 79 px ou mais da borda que corta (990). Os 80 px
 * (cerca de 2 letras a 42 px) são, portanto, margem pura: cerca de 11 vezes o pior desvio.
 */
export const SLACK_PX = 80

const ELLIPSIS = '\u2026'

function advanceOf(ch: string): number {
  return SORA_600_ADVANCE[ch] ?? FALLBACK_ADVANCE
}

/** Largura, em px, do texto desenhado em Sora 600 no corpo `size` (sem kerning). */
export function textWidth(text: string, size: number): number {
  let milli = 0
  // Por ponto de código, não por unidade UTF-16: um emoji conta uma vez só.
  for (const ch of Array.from(text)) milli += advanceOf(ch)
  return (milli * size) / 1000
}

/**
 * Devolve `text` inteiro se ele cabe em `boxWidth - SLACK_PX`; senão o maior começo que,
 * somado às reticências, ainda cabe. Nunca deixa um espaço colado antes das reticências.
 */
export function ellipsize(text: string, size: number, boxWidth: number): string {
  const limit = boxWidth - SLACK_PX
  if (textWidth(text, size) <= limit) return text

  const ellipsisWidth = textWidth(ELLIPSIS, size)
  let used = ellipsisWidth
  const kept: string[] = []
  // Por ponto de código: cortar no meio de um emoji deixaria meio par substituto.
  for (const ch of Array.from(text)) {
    const next = (advanceOf(ch) * size) / 1000
    if (used + next > limit) break
    used += next
    kept.push(ch)
  }
  return `${kept.join('').trimEnd()}${ELLIPSIS}`
}
