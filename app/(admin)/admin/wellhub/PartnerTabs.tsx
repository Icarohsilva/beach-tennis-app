// Abas Wellhub | TotalPass da página Parceiros. Link comum (a aba é `?parceiro=`),
// então funciona em Server Component e a troca mostra o loading.tsx.
import Link from 'next/link'
import { cn } from '@/lib/utils/cn'
import type { CheckinPartner } from '@/types'

const TABS: { value: CheckinPartner; label: string }[] = [
  { value: 'wellhub', label: 'Wellhub' },
  { value: 'totalpass', label: 'TotalPass' },
]

export function PartnerTabs({
  active,
  hrefFor,
}: {
  active: CheckinPartner
  hrefFor: (partner: CheckinPartner) => string
}) {
  return (
    <nav aria-label="Parceiro" className="flex gap-2">
      {TABS.map((t) => (
        <Link
          key={t.value}
          href={hrefFor(t.value)}
          aria-current={t.value === active ? 'page' : undefined}
          className={cn(
            'flex min-h-11 flex-1 items-center justify-center rounded-xl border px-4 text-sm font-semibold sm:flex-none sm:min-w-32',
            t.value === active
              ? 'border-brand-500 bg-brand-500/15 text-white'
              : 'border-surface-border bg-surface-card text-slate-400 hover:text-white',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
