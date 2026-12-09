// lib/espacos/agendaDrag.ts
// Aritmética do arrastar da agenda, pura: tudo em MINUTOS desde a meia-noite, e só na
// borda volta para 'HH:MM'. O fim de um bloco que vai até a meia-noite é '24:00' (1440).

export const SNAP_MINUTES = 30
/** Movimento mínimo (px) para um toque virar arrasto. */
export const DRAG_THRESHOLD_PX = 6
/** Maior fim aceito por `moveSessionOnAgenda` (ele recusa '24:00'). */
export const MAX_DROP_END_MIN = 23 * 60 + 30

/** 'HH:MM' (inclusive '24:00') -> minutos. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Minutos -> 'HH:MM'; 1440 vira '24:00'. */
export function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Arredonda ao múltiplo mais próximo de `step`. */
export function snapMinutes(minutes: number, step = SNAP_MINUTES): number {
  return Math.round(minutes / step) * step || 0 // `|| 0` troca -0 por 0
}

/** Toque (não arrasto) enquanto o dedo/mouse não passou do limite nos dois eixos. */
export function isTap(dx: number, dy: number, threshold = DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(dx, dy) < threshold
}

/**
 * Início ajustado: mantém a duração, encaixa em `step` e fica dentro de [rangeStart, rangeEnd].
 * Duração maior que a faixa: cola no início da faixa.
 */
export function clampStart(
  startMin: number, durationMin: number, rangeStartMin: number, rangeEndMin: number,
): number {
  const max = Math.max(rangeStartMin, rangeEndMin - durationMin)
  return Math.min(Math.max(startMin, rangeStartMin), max)
}

/**
 * Índice da coluna sob `x`, pelas bordas MEDIDAS [esquerda, direita] de cada uma (as colunas
 * têm larguras diferentes). Fora da grade, a primeira/última; em vão entre colunas, a mais perto.
 */
export function columnIndexAtEdges(x: number, edges: Array<[number, number]>): number {
  if (edges.length === 0) return 0
  let best = 0
  let bestDist = Infinity
  edges.forEach(([l, r], i) => {
    const d = x < l ? l - x : x >= r ? x - r + Number.EPSILON : 0
    if (d < bestDist) { best = i; bestDist = d }
  })
  return best
}

export interface DragFrom { spaceNumber: number; start: string; end: string }
export interface DragTo { spaceNumber: number; start: string; end: string }

/**
 * Destino de um arrasto: desloca o início pelo DESLOCAMENTO encaixado em 30 min (não encaixa o
 * horário absoluto), mantém a duração e prende o bloco dentro de `range` e de 23:30 (o fim
 * nunca passa disso). Encaixar o absoluto mudava a aula das 18:15 para 18:30 num arrasto só
 * para o lado: trocar de quadra mexia no horário sem ninguém pedir. Assim o arrasto de lado
 * mantém 18:15, e o vertical anda de 30 em 30 a partir do horário original (18:45, 19:15).
 * `spaceNumber` já é o da coluna sob o ponteiro.
 */
export function dropTarget(
  from: DragFrom, spaceNumber: number, dyMinutes: number, range: [string, string], step = SNAP_MINUTES,
): DragTo {
  const duration = toMinutes(from.end) - toMinutes(from.start)
  const start = clampStart(
    toMinutes(from.start) + snapMinutes(dyMinutes, step), duration, toMinutes(range[0]),
    Math.min(toMinutes(range[1]), MAX_DROP_END_MIN),
  )
  return { spaceNumber, start: toHHMM(start), end: toHHMM(start + duration) }
}

export function sameSpot(a: DragFrom, b: DragTo): boolean {
  return a.spaceNumber === b.spaceNumber && a.start === b.start && a.end === b.end
}

/** Segunda linha da confirmação de mover: quantos alunos esperados recebem o aviso. */
export function movedNoticeLine(expected: number | undefined): string {
  // Sem a contagem (bloco montado sem ela), não inventa número.
  if (expected === undefined) return 'Os alunos esperados serão avisados.'
  if (expected <= 0) return 'Nenhum aluno será avisado.'
  return expected === 1 ? '1 aluno será avisado.' : `${expected} alunos serão avisados.`
}

/**
 * Corpo do "Mover aula?": o que vai para onde, e quem fica sabendo. Mostra a CONTAGEM, não os
 * nomes: com 8 a 12 alunos a lista empurraria os botões para fora de um celular de 320px, e o
 * que o dono decide ali é "aviso essa turma agora?", não quem é cada um (a ficha da aula,
 * a um toque, tem a lista).
 */
export function moveConfirmMessage(
  input: { title: string; spaceName: string; start: string; end: string; expected?: number },
): string {
  return `${input.title} · ${input.spaceName} · ${input.start}–${input.end}\n${movedNoticeLine(input.expected)}`
}
