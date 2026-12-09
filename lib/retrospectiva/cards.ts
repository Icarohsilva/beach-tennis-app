// lib/retrospectiva/cards.ts
// Conteúdo dos cartões da Retrospectiva. Puro, sem I/O.
//
// É a ÚNICA fonte de números e textos: o deck da tela e o PNG de 1080x1920
// renderizam a partir da mesma lista de `RetroCard`, então os dois nunca
// divergem. Cada cartão sai de uma função própria que devolve `null` quando
// não há dado — a lista é só o que sobrou.
//
// Nenhum cartão carrega identidade de aluno: a imagem da arena é compartilhável
// e não pode trazer nome de terceiro (o ranking dos mais assíduos é tela do
// dono, montada à parte a partir de `OrgStats.topStudents`).

import { formatInt, hourLabel, monthName, WEEKDAY_NAMES } from './format'
import { MIN_STREAK_WEEKS } from './period'
import type { OrgStats, StudentStats } from './stats'

export type RetroCardKind =
  | 'abertura'
  | 'treinos'
  | 'presencas_checkins'
  | 'ritmo'
  | 'mes_sequencia'
  | 'resumo'
  | 'arena_abertura'
  | 'arena_numeros'
  | 'arena_alunos'
  | 'arena_ritmo'
  | 'arena_resumo'

export interface RetroStat {
  /** O número ou o nome em destaque, já formatado ("1.234", "quarta-feira"). */
  value: string
  /** O que o valor mede, já no singular ou no plural certo ("treino", "treinos"). */
  label: string
}

export interface RetroCard {
  kind: RetroCardKind
  /** Linha pequena acima do título. */
  eyebrow: string
  headline: string
  stats: RetroStat[]
  /** Linha de apoio embaixo. A chave não existe quando não há nota. */
  note?: string
}

export interface StudentCardContext {
  /** Primeiro nome do aluno; vazio cai num eyebrow sem nome. */
  firstName: string
  arenaName: string
  /** Período coberto ("22 jul a 8 dez"), de `formatWindowLabel`. */
  windowLabel: string
}

export interface OrgCardContext {
  arenaName: string
  windowLabel: string
}

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

/** Monta o cartão sem a chave `note` quando não há nota (nunca `note: undefined`). */
function card(
  kind: RetroCardKind,
  eyebrow: string,
  headline: string,
  stats: RetroStat[],
  note?: string,
): RetroCard {
  return note ? { kind, eyebrow, headline, stats, note } : { kind, eyebrow, headline, stats }
}

/** Número inteiro com o rótulo certo: 1 → singular, o resto (inclusive 0) → plural. */
function countStat(n: number, singular: string, plural: string): RetroStat {
  return { value: formatInt(n), label: n === 1 ? singular : plural }
}

/** Estatística de contagem que só existe quando há algo a contar. */
function countStatIfAny(n: number, singular: string, plural: string): RetroStat[] {
  return n > 0 ? [countStat(n, singular, plural)] : []
}

/** Lista sem os nulos, com o tipo já estreitado. */
function present(cards: (RetroCard | null)[]): RetroCard[] {
  return cards.filter((c): c is RetroCard => c !== null)
}

const PRESENCAS = ['presença confirmada', 'presenças confirmadas'] as const
const CHECKINS = ['check-in realizado', 'check-ins realizados'] as const
const TREINOS = ['treino', 'treinos'] as const

// ---------------------------------------------------------------------------
// Aluno
// ---------------------------------------------------------------------------

function aberturaCard(ctx: StudentCardContext): RetroCard {
  const name = ctx.firstName.trim()
  return card(
    'abertura',
    name ? `Olá, ${name}` : 'Sua retrospectiva',
    `Seu 2026 na ${ctx.arenaName}`,
    [],
    ctx.windowLabel,
  )
}

function treinosCard(stats: StudentStats): RetroCard | null {
  if (stats.treinos <= 0) return null
  return card('treinos', 'Seus treinos', 'Dias em que você treinou', [
    countStat(stats.treinos, ...TREINOS),
  ])
}

function presencasCheckinsCard(stats: StudentStats): RetroCard | null {
  const items = [
    ...countStatIfAny(stats.presencas, ...PRESENCAS),
    ...countStatIfAny(stats.checkins, ...CHECKINS),
  ]
  if (items.length === 0) return null
  // A nota explica a diferença entre os dois números, então só faz sentido
  // quando os dois aparecem.
  const note =
    items.length === 2
      ? 'Check-in: você avisou que chegou. Presença: confirmada na chamada.'
      : undefined
  return card('presencas_checkins', 'Presenças e check-ins', 'Você marcou presença', items, note)
}

function ritmoCard(stats: StudentStats): RetroCard | null {
  if (!stats.favoriteWeekday) return null
  const items: RetroStat[] = [
    { value: WEEKDAY_NAMES[stats.favoriteWeekday.weekday], label: 'dia favorito' },
  ]
  if (stats.favoriteHour) {
    items.push({ value: hourLabel(stats.favoriteHour.hour), label: 'horário favorito' })
  }
  return card('ritmo', 'Seu ritmo', 'Quando você mais treina', items)
}

function mesSequenciaCard(stats: StudentStats): RetroCard | null {
  const items: RetroStat[] = []
  if (stats.strongestMonth) {
    items.push({ value: monthName(stats.strongestMonth.month), label: 'mês mais forte' })
  }
  if (stats.longestStreakWeeks >= MIN_STREAK_WEEKS) {
    items.push(countStat(stats.longestStreakWeeks, 'semana seguida', 'semanas seguidas'))
  }
  if (items.length === 0) return null
  return card('mes_sequencia', 'Seus destaques', 'Seu melhor momento', items)
}

function resumoCard(stats: StudentStats, ctx: StudentCardContext): RetroCard {
  // É o cartão que o aluno posta: por isso fala em primeira pessoa.
  return card(
    'resumo',
    'Resumo',
    `Meu 2026 na ${ctx.arenaName}`,
    [
      countStat(stats.treinos, ...TREINOS),
      ...countStatIfAny(stats.presencas, ...PRESENCAS),
      ...countStatIfAny(stats.checkins, ...CHECKINS),
    ],
    ctx.windowLabel,
  )
}

export function buildStudentCards(stats: StudentStats, ctx: StudentCardContext): RetroCard[] {
  return present([
    aberturaCard(ctx),
    treinosCard(stats),
    presencasCheckinsCard(stats),
    ritmoCard(stats),
    mesSequenciaCard(stats),
    resumoCard(stats, ctx),
  ])
}

// ---------------------------------------------------------------------------
// Arena (dono)
// ---------------------------------------------------------------------------

function arenaAberturaCard(ctx: OrgCardContext): RetroCard {
  return card(
    'arena_abertura',
    'Retrospectiva da arena',
    `O 2026 da ${ctx.arenaName}`,
    [],
    ctx.windowLabel,
  )
}

function arenaNumerosCard(stats: OrgStats): RetroCard | null {
  const items = [
    ...countStatIfAny(stats.treinos, ...TREINOS),
    ...countStatIfAny(stats.presencas, ...PRESENCAS),
    ...countStatIfAny(stats.checkins, ...CHECKINS),
  ]
  if (items.length === 0) return null
  return card('arena_numeros', 'Os números', 'O movimento da arena', items)
}

function arenaAlunosCard(stats: OrgStats): RetroCard | null {
  const items = [
    ...countStatIfAny(stats.activeStudents, 'aluno que treinou', 'alunos que treinaram'),
    ...countStatIfAny(stats.sessionsHeld, 'aula realizada', 'aulas realizadas'),
  ]
  if (items.length === 0) return null
  return card('arena_alunos', 'Alunos e aulas', 'Quem esteve aqui', items)
}

function arenaRitmoCard(stats: OrgStats): RetroCard | null {
  const items: RetroStat[] = []
  if (stats.strongestMonth) {
    items.push({ value: monthName(stats.strongestMonth.month), label: 'mês mais cheio' })
  }
  if (stats.busiestWeekday) {
    items.push({ value: WEEKDAY_NAMES[stats.busiestWeekday.weekday], label: 'dia mais cheio' })
  }
  if (stats.busiestHour) {
    items.push({ value: hourLabel(stats.busiestHour.hour), label: 'horário mais cheio' })
  }
  if (stats.topClass) {
    items.push({ value: stats.topClass.name, label: 'turma mais frequentada' })
  }
  if (items.length === 0) return null
  return card('arena_ritmo', 'O ritmo', 'O que mais enche a arena', items)
}

function arenaResumoCard(stats: OrgStats, ctx: OrgCardContext): RetroCard {
  // É o cartão que o dono posta: por isso fala em primeira pessoa do plural.
  return card(
    'arena_resumo',
    'Resumo',
    `Nosso 2026 na ${ctx.arenaName}`,
    [
      countStat(stats.treinos, ...TREINOS),
      ...countStatIfAny(stats.activeStudents, 'aluno que treinou', 'alunos que treinaram'),
      ...countStatIfAny(stats.presencas, ...PRESENCAS),
    ],
    ctx.windowLabel,
  )
}

export function buildOrgCards(stats: OrgStats, ctx: OrgCardContext): RetroCard[] {
  return present([
    arenaAberturaCard(ctx),
    arenaNumerosCard(stats),
    arenaAlunosCard(stats),
    arenaRitmoCard(stats),
    arenaResumoCard(stats, ctx),
  ])
}
