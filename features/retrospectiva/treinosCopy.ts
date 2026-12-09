// features/retrospectiva/treinosCopy.ts
// Texto de "treino" da porta de entrada (card da home) e da página quando falta pouco.
// Puro: o singular/plural certo mora num lugar só, porque as duas telas dizem o número.
import { formatInt } from '@/lib/retrospectiva/format'

/** "1 treino", "12 treinos", "1.234 treinos": o zero cai no plural, como em pt-BR. */
export function treinosLabel(n: number): string {
  return `${formatInt(n)} ${n === 1 ? 'treino' : 'treinos'}`
}

/** "Falta 1 treino" / "Faltam 2 treinos": o verbo concorda com o número que falta. */
export function missingTreinosLabel(missing: number): string {
  return `${missing === 1 ? 'Falta' : 'Faltam'} ${treinosLabel(missing)}`
}
