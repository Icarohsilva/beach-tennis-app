// lib/espacos/conflictText.ts
// Texto do aviso "esse horário já está ocupado", compartilhado pelos quatro
// formulários (turma nova/editada, day use, recorrência). Puro: quem monta a lista
// é features/espacos/conflictQueries.ts.

export interface ConflictLine {
  date: string // YYYY-MM-DD
  start: string
  end: string
  spaceLabel: string
  label: string
  /** O ocupante é um aluguel (não pode ser encaixado por cima). */
  rental?: boolean
}

export const CONFLICT_PREVIEW_LINES = 5

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** `Ter 15/12`: dia da semana calculado ao meio-dia UTC, sem depender do fuso da máquina. */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
  return `${WEEKDAYS[dow]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/** Até 5 linhas `Ter 15/12 · 20:00–21:00 · Quadra Central · Turma X` e, se sobrar, `e mais N`. */
export function conflictLines(conflicts: ConflictLine[], max = CONFLICT_PREVIEW_LINES): string[] {
  const lines = conflicts
    .slice(0, max)
    .map((c) => `${shortDate(c.date)} · ${c.start}–${c.end} · ${c.spaceLabel} · ${c.label}`)
  if (conflicts.length > max) lines.push(`e mais ${conflicts.length - max}`)
  return lines
}

/** Corpo do ConfirmDialog (cada quebra de linha vira um parágrafo). */
export function conflictMessage(conflicts: ConflictLine[], max = CONFLICT_PREVIEW_LINES): string {
  const lines = conflictLines(conflicts, max)
  // O servidor já recusa o encaixe sobre aluguel; o aviso aqui é para o texto nunca sugerir o contrário.
  if (conflicts.some((c) => c.rental)) {
    lines.push('Aluguel não pode ser encaixado: cancele-o antes em Aluguéis (devolve o pagamento e avisa quem reservou).')
  }
  return lines.join('\n')
}
