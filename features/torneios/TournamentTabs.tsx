// features/torneios/TournamentTabs.tsx
// Barra de abas da página do torneio (Sobre · Classificação · Jogos). São links para `?aba=`, não
// botões com estado: a aba fica na URL (compartilhável, funciona sem JS) e a página lê só o que
// a aba mostra. `grid-cols-3` divide a largura em partes iguais, então os três rótulos cabem em
// uma linha aos 320px sem empurrar a tela.
import Link from 'next/link'
import { TOURNAMENT_TABS, type TournamentTabId } from '@/lib/torneios/studentTabs'
import { cn } from '@/lib/utils/cn'

export function TournamentTabs({ active }: { active: TournamentTabId }) {
  return (
    <nav
      aria-label="Seções do torneio"
      className="grid grid-cols-3 rounded-full border border-surface-border bg-surface-card p-1 shadow-md shadow-black/30"
    >
      {TOURNAMENT_TABS.map((tab) => (
        <Link
          key={tab.id}
          href={`?aba=${tab.id}`}
          replace
          scroll={false}
          aria-current={active === tab.id ? 'page' : undefined}
          className={cn(
            'flex min-h-[44px] min-w-0 items-center justify-center whitespace-nowrap rounded-full px-1 text-sm font-semibold transition-colors',
            active === tab.id ? 'bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30' : 'text-slate-400 hover:text-white',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
