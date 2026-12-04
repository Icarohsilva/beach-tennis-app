import Link from 'next/link'
import { cn } from '@/lib/utils/cn'

const TABS = [
  { id: 'frequencia', label: 'Frequência', href: '/admin/relatorios' },
  { id: 'repasse', label: 'Repasse', href: '/admin/relatorios/repasse' },
] as const

export function ReportTabs({ active }: { active: 'frequencia' | 'repasse' }) {
  return (
    <div className="flex gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          className={cn(
            'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
            active === tab.id
              ? 'bg-brand-600 text-white'
              : 'border border-white/[0.08] bg-white/[0.04] text-slate-400 hover:text-white',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  )
}
