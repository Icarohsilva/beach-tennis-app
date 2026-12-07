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
    // `i - Math.floor(...)`, não `Math.floor(...)` direto: com random()=0
    // isso dá j=i (troca de uma posição com ela mesma, sem efeito), que é o
    // "não embaralha nada" que o teste determinístico espera. A forma mais
    // comum (`j = Math.floor(random()*(i+1))`) também é uniforme em [0,i],
    // só que com random()=0 sempre cai em j=0 — troca de verdade a cada
    // passo, e o teste de determinismo falharia.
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

/** Texto das duplas sorteadas, pronto para colar no grupo do WhatsApp. */
export function formatPairsForShare(result: PairDrawResult): string {
  const lines = ['Duplas do dia', ...result.pairs.map(([a, b], i) => `${i + 1}. ${a} + ${b}`)]
  if (result.leftOver) lines.push(`Ficou de fora: ${result.leftOver}`)
  return lines.join('\n')
}
