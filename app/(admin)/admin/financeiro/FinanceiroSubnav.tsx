'use client'
// app/(admin)/admin/financeiro/FinanceiroSubnav.tsx
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import { FINANCEIRO_TABS, isFinanceiroTabActive } from '@/lib/nav/adminNav'

// As abas vêm do modelo de navegação: o menu lateral do computador mostra as mesmas.
export function FinanceiroSubnav() {
  const pathname = usePathname()
  return (
    <div className="flex gap-1 border-b border-surface-border overflow-x-auto">
      {FINANCEIRO_TABS.map((tab) => {
        const active = isFinanceiroTabActive(tab.href, pathname)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              'shrink-0 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
              active
                ? 'border-brand-500 text-brand-500'
                : 'border-transparent text-slate-400 hover:text-white',
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </div>
  )
}
