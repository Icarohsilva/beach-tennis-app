// lib/duelos/headToHead.ts
// Texto e recorte do confronto direto dos Duelos. Puro, sem I/O: serve ao card da home, à lista e ao
// detalhe, e à bancada. Os números vêm de `getDuelHistory`/`getHeadToHead` (features/duelos).

export interface OpponentTally {
  opponentId: string | null
  name: string
  /** Foto pública do adversário; `null` sem foto (e no agregado "Jogador removido"). */
  avatarUrl?: string | null
  wins: number
  losses: number
}

/** "5 x 2": vitórias do visitante primeiro, sempre. */
export function scoreLine(wins: number, losses: number): string {
  return `${wins} x ${losses}`
}

export type LeaderTone = 'ahead' | 'behind' | 'even'

/** Quem está na frente do confronto, do ponto de vista de quem olha. */
export function leaderLabel(wins: number, losses: number): { text: string; tone: LeaderTone } {
  if (wins > losses) return { text: 'Você lidera', tone: 'ahead' }
  if (wins < losses) return { text: 'Ele lidera', tone: 'behind' }
  return { text: 'Empatados', tone: 'even' }
}

/**
 * Os `n` primeiros adversários que têm página própria. A linha agregada "Jogador removido" não tem
 * id (não há quem abrir), então fica fora do card e do detalhe; a ordem de `getDuelHistory`
 * (mais confrontos primeiro) é mantida.
 */
export function topOpponents<T extends OpponentTally>(list: T[], n = 3): (T & { opponentId: string })[] {
  return list.filter((o): o is T & { opponentId: string } => o.opponentId !== null).slice(0, n)
}
