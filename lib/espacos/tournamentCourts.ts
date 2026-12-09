// lib/espacos/tournamentCourts.ts
// Validação pura de "quais quadras e que horário o torneio ocupa". Só quem tem
// quadras E os dois horários passa a ocupar a agenda (ver mirror_tournament).

export interface TournamentCourtsInput {
  courtNumbers: number[]
  startTime: string | null
  endTime: string | null
}

export interface TournamentCourtsValue {
  /** Únicas e em ordem crescente: a ordem estável evita deadlock nos locks por espaço do espelho. */
  courtNumbers: number[]
  /** 'HH:MM' ou null. */
  startTime: string | null
  endTime: string | null
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/

function normTime(raw: string | null | undefined): string | null | 'invalid' {
  if (raw == null || raw === '') return null
  return TIME_RE.test(raw) ? raw.slice(0, 5) : 'invalid'
}

/**
 * Sem quadras o torneio não ocupa nada: `endTime` tem de ser nulo. `startTime` é aceito como
 * veio porque a coluna já existia antes das quadras e a página pública do evento a lê
 * (`eventStartTime`) — zerá-la aqui apagaria o horário divulgado.
 * Com quadras, os dois horários são obrigatórios e o início vem antes do fim.
 */
export function validateTournamentCourts(
  input: TournamentCourtsInput,
): { error: string } | { value: TournamentCourtsValue } {
  // Vem de server action, que é endpoint público: o tipo não garante nada em tempo de
  // execução, e `.every` num não-array derrubaria a action em vez de recusar a entrada.
  if (!input || !Array.isArray(input.courtNumbers)
    || !input.courtNumbers.every((n) => Number.isInteger(n) && n > 0)) {
    return { error: 'Quadra inválida.' }
  }
  const courtNumbers = Array.from(new Set(input.courtNumbers)).sort((a, b) => a - b)

  const startTime = normTime(input.startTime)
  const endTime = normTime(input.endTime)
  if (startTime === 'invalid' || endTime === 'invalid') return { error: 'Horário inválido.' }

  if (courtNumbers.length === 0) {
    if (endTime !== null) return { error: 'Sem quadras marcadas, o horário de término deve ficar vazio.' }
    return { value: { courtNumbers, startTime, endTime: null } }
  }
  if (!startTime || !endTime) return { error: 'Informe o horário de início e de término.' }
  if (startTime >= endTime) return { error: 'O término deve ser depois do início.' }
  return { value: { courtNumbers, startTime, endTime } }
}
