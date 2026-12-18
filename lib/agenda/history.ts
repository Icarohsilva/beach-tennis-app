// lib/agenda/history.ts
// "Passados": o que o aluno JÁ viveu na arena, na mesma agenda de onde ele marca o que vem aí.
// Só entra o que existe como dado: aula com presença, day use confirmado e torneio em que a
// inscrição estava confirmada. Jogo avulso não existe no sistema (depende de amistoso), então
// não há "revisite seus jogos" além do torneio.
//
// Puro: ordenação e agrupamento ficam aqui para a tela só desenhar.

export type HistoryKind = 'aula' | 'dayuse' | 'torneio'

export interface HistoryItem {
  id: string
  kind: HistoryKind
  /** 'YYYY-MM-DD' */
  date: string
  /** 'HH:MM:SS'. Nulo em torneio: o dia inteiro é o compromisso. */
  start: string | null
  title: string
  subtitle: string | null
  sport: string | null
  /** O que aconteceu com o aluno ("Presente", "Campeão", "Reservado"). */
  outcome: string
  /** Para onde o toque leva; nulo quando não há tela própria (aula). */
  href: string | null
}

/** Mais recente primeiro. Sem hora (torneio) vem antes das aulas do mesmo dia. */
export function sortHistory<T extends HistoryItem>(items: T[]): T[] {
  return items.slice().sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    // '99' faz o sem-hora vencer no sentido DECRESCENTE: o torneio do dia é o mais "recente".
    const sa = a.start ?? '99:99:99'
    const sb = b.start ?? '99:99:99'
    if (sa !== sb) return sb.localeCompare(sa)
    return a.title.localeCompare(b.title, 'pt-BR')
  })
}

export interface HistoryMonth<T extends HistoryItem = HistoryItem> {
  /** 'YYYY-MM' */
  month: string
  items: T[]
}

export function groupHistoryByMonth<T extends HistoryItem>(items: T[]): HistoryMonth<T>[] {
  const out: HistoryMonth<T>[] = []
  for (const it of sortHistory(items)) {
    const month = it.date.slice(0, 7)
    const last = out[out.length - 1]
    if (last && last.month === month) last.items.push(it)
    else out.push({ month, items: [it] })
  }
  return out
}

/** Colocação gravada no fechamento do torneio → o texto que o aluno lê. */
export function podiumOutcome(position: 1 | 2 | 3 | null): string {
  if (position === 1) return 'Campeão'
  if (position === 2) return 'Vice-campeão'
  if (position === 3) return '3º lugar'
  return 'Participou'
}
