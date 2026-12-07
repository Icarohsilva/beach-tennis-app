// Repasse = valor fixo da aula × percentual do professor × aulas dadas no
// período. Puro: quem chama já contou as aulas `completed` da turma.

export function computeTeacherPayoutCents(
  completedSessions: number,
  classValueCents: number,
  splitPercent: number,
): number {
  return Math.round(completedSessions * classValueCents * (splitPercent / 100))
}
