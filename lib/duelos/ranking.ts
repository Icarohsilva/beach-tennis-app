// lib/duelos/ranking.ts
// Ordem do ranking dos Duelos e regras de campeão (spec §7 "Ranking" e "Temporada"). Pura, sem I/O:
// as consultas moram em `features/duelos/rankingQueries.ts` e leem daqui a MESMA ordem, para a
// lista, a posição de cada pessoa e a busca nunca divergirem.
import { DUEL_LIMITS } from '@/lib/duelos/rules'

export interface StandingLike {
  points: number
  wins: number
  losses: number
}

/**
 * Ordena e numera. Ordem: mais pontos, depois mais vitórias, depois MENOS derrotas. A posição é a
 * "competition ranking" (1, 1, 3): só empata quem empata nos TRÊS critérios, e a posição seguinte
 * pula o tamanho do empate. Quem empata nos três mantém a ordem de entrada (sort estável): quem
 * chama ordena a entrada por id se precisar de desempate determinístico. Devolve lista nova.
 */
export function rankStandings<T extends StandingLike>(rows: readonly T[]): (T & { position: number })[] {
  const sorted = [...rows].sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses)
  const out: (T & { position: number })[] = []
  sorted.forEach((row, i) => {
    const prev = out[i - 1]
    const tied = prev && prev.points === row.points && prev.wins === row.wins && prev.losses === row.losses
    out.push({ ...row, position: tied ? prev.position : i + 1 })
  })
  return out
}

/**
 * Pode ser campeão da temporada: tem ao menos `DUEL_LIMITS.championMinDuels` duelos valendo
 * confirmados (vitórias + derrotas do cache, que contam também o duelo com ponto zerado pelo teto
 * por par, porque o duelo continua valendo).
 */
export function championEligible(rankedConfirmedDuels: number): boolean {
  return rankedConfirmedDuels >= DUEL_LIMITS.championMinDuels
}

/**
 * Quantos pontos faltam para ULTRAPASSAR quem está logo acima: a diferença para o primeiro lado de
 * posição melhor, mais 1 (empatar em pontos não basta, e o desempate por vitórias pode ir para
 * qualquer lado). `null` para quem lidera ou não está na lista. `ranked` é a saída de
 * `rankStandings`; `id` identifica a linha.
 */
export function pointsToNext<T extends StandingLike & { position: number }>(
  ranked: readonly T[],
  isMine: (row: T) => boolean,
): number | null {
  const idx = ranked.findIndex(isMine)
  if (idx < 0) return null
  const me = ranked[idx]
  if (me.position === 1) return null
  // A linha logo acima do meu GRUPO de empate: é o último de posição melhor.
  const above = [...ranked.slice(0, idx)].reverse().find((r) => r.position < me.position)
  if (!above) return null
  return Math.max(1, above.points - me.points + 1)
}
