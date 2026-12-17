// features/duelos/LigaDuelosTabs.tsx
// Seletor Liga | Duelos no topo das duas telas. Para o aluno, Duelos mora dentro da aba Liga
// (a barra de baixo não ganha item); mesmo desenho do seletor Semana | Mês da Agenda.
import Link from 'next/link'
import { cn } from '@/lib/utils/cn'

const TABS = [
  { id: 'liga', label: 'Liga', href: '/liga' },
  { id: 'duelos', label: 'Duelos', href: '/liga/duelos' },
] as const

export function LigaDuelosTabs({ active }: { active: 'liga' | 'duelos' }) {
  return (
    <nav
      aria-label="Liga ou Duelos"
      className="mt-3 grid w-full grid-cols-2 rounded-full border border-surface-border bg-surface-card p-1 shadow-md shadow-black/30"
    >
      {TABS.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={active === t.id ? 'page' : undefined}
          className={cn(
            'flex min-h-[44px] items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors',
            active === t.id ? 'bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30' : 'text-slate-400 hover:text-white',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
