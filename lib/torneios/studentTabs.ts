// lib/torneios/studentTabs.ts
// As três abas da página do torneio pelo lado do aluno. A aba mora em `?aba=` (e não em estado
// de cliente) para o link ser compartilhável e funcionar sem JS; valor desconhecido cai em
// Sobre, que é o que um link antigo ou um PWA salvo sem a query sempre abriu.

export type TournamentTabId = 'sobre' | 'classificacao' | 'jogos'

export const TOURNAMENT_TABS: { id: TournamentTabId; label: string }[] = [
  { id: 'sobre', label: 'Sobre' },
  { id: 'classificacao', label: 'Classificação' },
  { id: 'jogos', label: 'Jogos' },
]

export function resolveTournamentTab(raw: string | string[] | undefined): TournamentTabId {
  const value = Array.isArray(raw) ? raw[0] : raw
  return TOURNAMENT_TABS.find((t) => t.id === value)?.id ?? 'sobre'
}

export interface TabState {
  /** Super: a tabela só aparece para o atleta quando o torneio encerra. */
  standingsHidden: boolean
  hasStandings: boolean
  hasGroupTables: boolean
  hasMatches: boolean
  hasBracket: boolean
}

/** Aviso para a aba sem conteúdo; `null` quando há o que mostrar. Nunca deixa a aba em branco. */
export function tabEmptyText(tab: TournamentTabId, s: TabState): string | null {
  if (tab === 'classificacao') {
    if (s.standingsHidden) return 'A classificação do Super aparece quando o torneio for encerrado.'
    if (!s.hasStandings && !s.hasGroupTables) return 'A classificação aparece quando saírem os primeiros resultados.'
    return null
  }
  if (tab === 'jogos') {
    if (!s.hasMatches && !s.hasBracket) return 'A chave sai depois do sorteio, quando as inscrições fecharem.'
    return null
  }
  return null
}
