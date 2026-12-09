// features/retrospectiva/gridStyle.ts
// Tamanhos do `RetroCardView` na variante `grid`: o cartão como miniatura numa caixa 9:16
// da tela do dono, e não como tela cheia do deck.
//
// POR QUE EXISTE: o deck dimensiona o cartão pela JANELA (`[@media(max-height:700px)]`) e
// reserva ~144 px de folga para as barras de progresso e para o botão de compartilhar
// sobrepostos. Numa caixa de 224 a 480 px de largura isso não cabe, e o `overflow-hidden`
// da caixa cortava as estatísticas e a manchete dos cartões mais cheios.
//
// COMO FUNCIONA: o cartão vira um CONTAINER (`container-type: inline-size`) e toda medida
// é múltiplo de `--u`, que vale `1cqw` (1% da largura do cartão). Como a caixa é 9:16 e
// altura e largura andam juntas, o conteúdo escala como uma imagem: se cabe numa largura,
// cabe em todas. Só os textos pequenos têm piso em px (`max(10px, ...)`), porque 4% de uma
// caixa de 224 px são 9 px e ninguém lê isso.
//
// SEM `cqw` (Chrome < 105, Safari < 16, Firefox < 110): `--u` fica em 2,2 px, que é o cartão
// de 220 px, menor que o mais estreito que a grade produz (224 px). Sai tudo pequeno, mas
// legível e sem corte em qualquer caixa maior. O `@supports` troca para `1cqw` onde ele existe.
//
// As classes são literais (nada de `text-[${n}cqw]`): o Tailwind só gera o que lê no código.
// O `length:` nos `text-[...]` diz que é tamanho de fonte e não cor (o valor é uma função).

/** O cartão é o container: quem usa `cqw` são os descendentes dele. */
export const GRID_SECTION =
  'relative flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-surface from-40% to-brand-700 [container-type:inline-size]'

/** Margem interna e a unidade `--u`. Fica num descendente do container, nunca nele. */
export const GRID_INNER =
  'relative my-auto min-w-0 px-[calc(var(--u)*9)] py-[calc(var(--u)*7)] [--u:2.2px] supports-[width:1cqw]:[--u:1cqw]'

export const GRID_EYEBROW =
  'break-words text-[length:max(10px,calc(var(--u)*3.8))] font-semibold uppercase tracking-[0.2em] text-brand-400'

export const GRID_BAR =
  'mb-[calc(var(--u)*3.5)] mt-[calc(var(--u)*2.5)] h-[max(2px,calc(var(--u)*0.8))] w-[calc(var(--u)*13)] rounded-full bg-brand-400'

export const GRID_LIST = 'mt-[calc(var(--u)*5)] flex flex-col'

export const GRID_NOTE =
  'mt-[calc(var(--u)*5)] break-words text-[length:max(10px,calc(var(--u)*4.2))] font-semibold leading-snug text-white/70'

type Count = 1 | 2 | 3 | 4

/** Quantidade de estatísticas limitada a 1-4, como o degrau de densidade da imagem. */
function step(count: number): Count {
  return Math.min(Math.max(count, 1), 4) as Count
}

// Número em destaque. Mais estatísticas empilhadas = número menor (como na imagem, em
// `DENSITY` de cardImage.tsx), e o texto que não cabe numa linha desce de degrau. O último
// degrau é o de quebra: o nome de uma turma ocupa duas ou três linhas ali.
// Os tamanhos são múltiplos de `--u`; o Tailwind só gera classe escrita por extenso, daí a
// tabela de classes por tamanho em vez de montar `text-[${n}]`.
const VALUE_STEPS: Record<Count, readonly number[]> = {
  1: [24, 15, 8],
  2: [17, 12, 7],
  3: [11, 9, 6],
  4: [10, 7.6, 5.2],
}

const VALUE_CLASS: Record<number, string> = {
  24: 'text-[length:calc(var(--u)*24)]',
  17: 'text-[length:calc(var(--u)*17)]',
  15: 'text-[length:calc(var(--u)*15)]',
  12: 'text-[length:calc(var(--u)*12)]',
  11: 'text-[length:calc(var(--u)*11)]',
  10: 'text-[length:calc(var(--u)*10)]',
  9: 'text-[length:calc(var(--u)*9)]',
  8: 'text-[length:calc(var(--u)*8)]',
  7.6: 'text-[length:calc(var(--u)*7.6)]',
  7: 'text-[length:calc(var(--u)*7)]',
  6: 'text-[length:calc(var(--u)*6)]',
  5.2: 'text-[length:calc(var(--u)*5.2)]',
}

/** Largura útil do cartão, em `--u`: 100 menos as duas margens laterais (9 cada). */
const LINE_WIDTH = 82
/** Largura de uma letra em múltiplos do corpo: Inter extra-bold, com folga para "m" e "w". */
const CHAR_EM = 0.64
/** Linhas que o valor pode ocupar no degrau de quebra; o que passar vira reticências. */
const MAX_VALUE_LINES = 3

/**
 * O maior degrau em que o valor cabe numa linha; se nenhum serve, o último, que quebra.
 * "1.234.567" e "segunda-feira" cabem numa linha em todo degrau (então "quinta-feira" nunca
 * é quebrada no hífen: ela desce de degrau), e o nome de uma turma cai no degrau de quebra.
 *
 * O limite de três linhas (`line-clamp-3`, o resto vira "…") é a regra deliberada para o
 * texto livre sem teto, o nome de turma digitado pela academia. Sem ele, um nome absurdo
 * empurraria o cartão para fora da caixa e o `overflow-hidden` cortaria a MANCHETE em
 * silêncio, em vez de só abreviar o valor. Só entra quando o texto passaria das três linhas.
 *
 * O `leading-*` vem aqui, DEPOIS do tamanho: `text-[...]` não traz altura de linha (o
 * `text-4xl` do deck traz), e quem junta as classes com `cn` perderia um `leading-none`
 * escrito antes do tamanho (o tailwind-merge trata tamanho de fonte como dono da linha).
 */
export function gridValueClass(count: number, value: string): string {
  const steps = VALUE_STEPS[step(count)]
  const width = (size: number) => value.length * CHAR_EM * size
  const oneLine = steps.find((s) => width(s) <= LINE_WIDTH)
  if (oneLine !== undefined) return `${VALUE_CLASS[oneLine]} leading-none`
  const last = steps[steps.length - 1]
  // Quebrado em várias linhas, `leading-none` as encostaria; e o clamp corta o que passa da
  // caixa de linha, então com altura 1,0 ele comeria a barriga do "g" e do "ç" da última.
  const wrapped = `${VALUE_CLASS[last]} leading-[1.2]`
  return width(last) > LINE_WIDTH * MAX_VALUE_LINES ? `${wrapped} line-clamp-3` : wrapped
}

const LABEL_SIZE: Record<Count, string> = {
  1: 'text-[length:max(10px,calc(var(--u)*5))]',
  2: 'text-[length:max(10px,calc(var(--u)*4.8))]',
  3: 'text-[length:max(10px,calc(var(--u)*4.4))]',
  4: 'text-[length:max(10px,calc(var(--u)*4))]',
}

export function gridLabelClass(count: number): string {
  return `mt-[calc(var(--u)*1)] font-semibold leading-snug text-white/80 ${LABEL_SIZE[step(count)]}`
}

// Respiro entre uma estatística e a seguinte (a linha divisória fica no meio dele).
const ITEM_GAP: Record<Count, string> = {
  1: 'py-0',
  2: 'py-[calc(var(--u)*3.5)]',
  3: 'py-[calc(var(--u)*3)]',
  4: 'py-[calc(var(--u)*2.6)]',
}

export function gridItemClass(count: number): string {
  return `min-w-0 border-t border-white/15 first:border-t-0 first:pt-0 last:pb-0 ${ITEM_GAP[step(count)]}`
}

// Manchete: o tamanho cai com o comprimento, e com 3 ou mais estatísticas ganha um teto
// (o resumo com nome de arena de 60 letras vira 4 ou 5 linhas e precisa de espaço).
// `leading-tight` depois do tamanho, pelo mesmo motivo de `gridValueClass`.
const HEADLINE_BIG = 'text-[length:calc(var(--u)*11)] leading-tight'
const HEADLINE_MID = 'text-[length:calc(var(--u)*9)] leading-tight'
const HEADLINE_CAPPED = 'text-[length:calc(var(--u)*8)] leading-tight'
const HEADLINE_SMALL = 'text-[length:calc(var(--u)*7)] leading-tight'

export function gridHeadlineClass(text: string, count: number): string {
  if (text.length > 46) return HEADLINE_SMALL
  if (count >= 3) return HEADLINE_CAPPED
  return text.length <= 26 ? HEADLINE_BIG : HEADLINE_MID
}
