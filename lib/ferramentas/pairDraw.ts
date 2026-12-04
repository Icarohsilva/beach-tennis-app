// Sorteio informal de duplas pra quem chegou pra jogar. Sem regra de gênero
// nem de nível — isso é o sorteio SÉRIO de torneio
// (lib/torneios/schedule/), de propósito mais simples que aquele.

export interface PairDrawResult {
  pairs: [string, string][]
  leftOver: string | null
}

/**
 * `random` é injetável pra dar determinismo no teste (o default é
 * `Math.random`, usado de verdade na ferramenta).
 */
export function shuffleIntoPairs(
  names: string[],
  random: () => number = Math.random,
): PairDrawResult {
  const shuffled = [...names]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = i - Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  const pairs: [string, string][] = []
  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    pairs.push([shuffled[i], shuffled[i + 1]])
  }
  const leftOver = shuffled.length % 2 === 1 ? shuffled[shuffled.length - 1] : null

  return { pairs, leftOver }
}
