// Contador de partida ao vivo (ponto → game → set), com as regras de cada
// modalidade: vantagem ou ponto de ouro, tie-break e fim de partida.
// Diferente de lib/torneios/matchScore.ts: aquele valida um placar FINAL já
// fechado pra classificação de torneio; isto aqui é um contador ponto a
// ponto, sem torneio nem partida registrada por trás — são problemas
// diferentes, de propósito não compartilham código.

export type DeuceMode = 'vantagem' | 'ponto-de-ouro'

export interface ScoreRules {
  /** O que acontece no 40-40. */
  deuce: DeuceMode
  /** Aos 6-6 em games, o game seguinte é um tie-break de 7 pontos. */
  tiebreak: boolean
  /** Sets para vencer a partida (2 = melhor de 3). Infinity = a partida não termina. */
  setsToWin: number
}

/** O comportamento de antes das modalidades: vantagem, sem tie-break, sem fim. */
export const LEGACY_RULES: ScoreRules = { deuce: 'vantagem', tiebreak: false, setsToWin: Infinity }

export type ScoreSport = 'beach-tennis' | 'tenis' | 'padel'

/**
 * Pontos de partida por modalidade. Beach tennis e padel jogam o ponto de ouro
 * no 40-40; o tênis, vantagem. A arena troca o número de sets na tela.
 */
export const SPORT_RULES: Record<ScoreSport, ScoreRules> = {
  'beach-tennis': { deuce: 'ponto-de-ouro', tiebreak: true, setsToWin: 2 },
  tenis: { deuce: 'vantagem', tiebreak: true, setsToWin: 2 },
  padel: { deuce: 'ponto-de-ouro', tiebreak: true, setsToWin: 2 },
}

export const TIEBREAK_TARGET = 7

export interface ScoreboardState {
  points: [number, number]
  games: [number, number]
  sets: [number, number]
  server: 0 | 1
  /** O game em andamento é um tie-break (os pontos são contados crus). */
  tiebreak: boolean
  /** Quem sacou o primeiro ponto do tie-break. */
  tbServer: 0 | 1
  /** Quem venceu a partida; null enquanto ela corre. */
  winner: 0 | 1 | null
}

const POINT_LABELS = ['0', '15', '30', '40'] as const

/** Rótulo do placar de UM lado, dado o próprio ponto e o do adversário. */
export function pointLabel(mine: number, theirs: number): string {
  if (mine >= 3 && theirs >= 3) {
    return mine > theirs ? 'Van' : '40'
  }
  return POINT_LABELS[Math.min(mine, 3)]
}

/** O rótulo que a tela mostra, já considerando tie-break e ponto de ouro. */
export function displayPoint(state: ScoreboardState, side: 0 | 1, rules: ScoreRules): string {
  const mine = state.points[side]
  const theirs = state.points[side === 0 ? 1 : 0]
  if (state.tiebreak) return String(mine)
  if (rules.deuce === 'ponto-de-ouro') return POINT_LABELS[Math.min(mine, 3)]
  return pointLabel(mine, theirs)
}

/** 40-40 no ponto de ouro: o próximo ponto decide o game. */
export function isGoldenPoint(state: ScoreboardState, rules: ScoreRules): boolean {
  return (
    !state.tiebreak &&
    rules.deuce === 'ponto-de-ouro' &&
    state.points[0] >= 3 &&
    state.points[1] >= 3
  )
}

function gameWonBy(points: [number, number], deuce: DeuceMode): 0 | 1 | null {
  const [a, b] = points
  if (a < 4 && b < 4) return null
  // Ponto de ouro: de 3-3 o próximo ponto fecha o game, então chegar a 4 basta.
  if (deuce === 'ponto-de-ouro') return a > b ? 0 : 1
  if (a - b >= 2) return 0
  if (b - a >= 2) return 1
  return null
}

function tiebreakWonBy(points: [number, number]): 0 | 1 | null {
  const [a, b] = points
  if (a < TIEBREAK_TARGET && b < TIEBREAK_TARGET) return null
  if (a - b >= 2) return 0
  if (b - a >= 2) return 1
  return null
}

function setWonBy(games: [number, number]): 0 | 1 | null {
  const [a, b] = games
  if (a < 6 && b < 6) return null
  if (a - b >= 2) return 0
  if (b - a >= 2) return 1
  return null
}

/**
 * Quem saca o ponto de índice `played` do tie-break: o primeiro saca um, e a
 * partir daí cada lado saca dois seguidos.
 */
function tiebreakServer(first: 0 | 1, played: number): 0 | 1 {
  if (played === 0) return first
  const other: 0 | 1 = first === 0 ? 1 : 0
  return Math.floor((played + 1) / 2) % 2 === 1 ? other : first
}

export function resetScoreboard(): ScoreboardState {
  return {
    points: [0, 0],
    games: [0, 0],
    sets: [0, 0],
    server: 0,
    tiebreak: false,
    tbServer: 0,
    winner: null,
  }
}

function bump(pair: [number, number], side: 0 | 1): [number, number] {
  return side === 0 ? [pair[0] + 1, pair[1]] : [pair[0], pair[1] + 1]
}

/** Fecha um set para `side`, e a partida se ele chegou ao número de sets. */
function closeSet(
  state: ScoreboardState,
  side: 0 | 1,
  server: 0 | 1,
  rules: ScoreRules,
): ScoreboardState {
  const sets = bump(state.sets, side)
  return {
    points: [0, 0],
    games: [0, 0],
    sets,
    server,
    tiebreak: false,
    tbServer: state.tbServer,
    winner: sets[side] >= rules.setsToWin ? side : null,
  }
}

export function addPoint(
  state: ScoreboardState,
  side: 0 | 1,
  rules: ScoreRules = LEGACY_RULES,
): ScoreboardState {
  // Partida acabada: o placar trava, para um toque a mais não desfazer o resultado.
  if (state.winner !== null) return state

  const points = bump(state.points, side)

  if (state.tiebreak) {
    const tbWinner = tiebreakWonBy(points)
    if (tbWinner === null) {
      const played = points[0] + points[1]
      return { ...state, points, server: tiebreakServer(state.tbServer, played) }
    }
    // Quem recebeu o primeiro ponto saca o game seguinte.
    const nextServer: 0 | 1 = state.tbServer === 0 ? 1 : 0
    return closeSet(state, tbWinner, nextServer, rules)
  }

  const gameWinner = gameWonBy(points, rules.deuce)
  if (gameWinner === null) {
    return { ...state, points }
  }

  const games = bump(state.games, gameWinner)
  const nextServer: 0 | 1 = state.server === 0 ? 1 : 0

  if (rules.tiebreak && games[0] === 6 && games[1] === 6) {
    return { ...state, points: [0, 0], games, server: nextServer, tiebreak: true, tbServer: nextServer }
  }

  const setWinner = setWonBy(games)
  if (setWinner === null) {
    return { ...state, points: [0, 0], games, server: nextServer }
  }

  return closeSet(state, setWinner, nextServer, rules)
}
