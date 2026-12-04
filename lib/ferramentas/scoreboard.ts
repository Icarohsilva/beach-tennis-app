// Contador de partida ao vivo (ponto → game → set, regra de vantagem padrão).
// Diferente de lib/torneios/matchScore.ts: aquele valida um placar FINAL já
// fechado pra classificação de torneio; isto aqui é um contador ponto a
// ponto, sem torneio nem partida registrada por trás — são problemas
// diferentes, de propósito não compartilham código.

export interface ScoreboardState {
  points: [number, number]
  games: [number, number]
  sets: [number, number]
  server: 0 | 1
}

const POINT_LABELS = ['0', '15', '30', '40'] as const

/** Rótulo do placar de UM lado, dado o próprio ponto e o do adversário. */
export function pointLabel(mine: number, theirs: number): string {
  if (mine >= 3 && theirs >= 3) {
    return mine > theirs ? 'Van' : '40'
  }
  return POINT_LABELS[Math.min(mine, 3)]
}

function gameWonBy(points: [number, number]): 0 | 1 | null {
  const [a, b] = points
  if (a < 4 && b < 4) return null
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

export function resetScoreboard(): ScoreboardState {
  return { points: [0, 0], games: [0, 0], sets: [0, 0], server: 0 }
}

export function addPoint(state: ScoreboardState, side: 0 | 1): ScoreboardState {
  const points: [number, number] =
    side === 0 ? [state.points[0] + 1, state.points[1]] : [state.points[0], state.points[1] + 1]

  const gameWinner = gameWonBy(points)
  if (gameWinner === null) {
    return { ...state, points }
  }

  const games: [number, number] =
    gameWinner === 0 ? [state.games[0] + 1, state.games[1]] : [state.games[0], state.games[1] + 1]
  const nextServer: 0 | 1 = state.server === 0 ? 1 : 0

  const setWinner = setWonBy(games)
  if (setWinner === null) {
    return { points: [0, 0], games, sets: state.sets, server: nextServer }
  }

  const sets: [number, number] =
    setWinner === 0 ? [state.sets[0] + 1, state.sets[1]] : [state.sets[0], state.sets[1] + 1]
  return { points: [0, 0], games: [0, 0], sets, server: nextServer }
}
