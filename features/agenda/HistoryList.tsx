// features/agenda/HistoryList.tsx
// "Passados" da agenda: o que o aluno já viveu, agrupado por mês. Só desenha: ordem e grupos
// saem de lib/agenda/history.ts.
import Link from 'next/link'
import { History } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { eventTone } from '@/features/home/eventTone'
import { KIND_LABEL } from '@/lib/home/arenaAgenda'
import { groupHistoryByMonth, type HistoryItem } from '@/lib/agenda/history'
import { formatDate } from '@/lib/utils/dateHelpers'
import { cn } from '@/lib/utils/cn'

function monthTitle(month: string): string {
  const text = formatDate(`${month}-01`, "MMMM 'de' yyyy")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function Row({ item }: { item: HistoryItem }) {
  const tone = eventTone(item.kind)
  const body = (
    <div className="flex min-h-[56px] items-center gap-3 rounded-xl border border-surface-border bg-surface-card px-3 py-2.5">
      <div className="w-12 shrink-0 text-center">
        <p className="text-base font-extrabold leading-none text-white">{item.date.slice(8, 10)}</p>
        <p className="mt-0.5 text-[10px] font-semibold uppercase text-slate-400">{formatDate(item.date, 'EEE').slice(0, 3)}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{item.title}</p>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
          <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold', tone.chip)}>
            {KIND_LABEL[item.kind]}
          </span>
          {item.subtitle && <span className="min-w-0 truncate text-slate-400">{item.subtitle}</span>}
        </p>
      </div>
      <span className={cn('max-w-[40%] shrink-0 text-right text-xs font-semibold leading-tight', tone.text)}>{item.outcome}</span>
    </div>
  )
  return item.href ? <Link href={item.href}>{body}</Link> : body
}

export function HistoryList({ items }: { items: HistoryItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Nada por aqui ainda"
        description="Aulas com presença, day use e torneios que você jogou aparecem aqui depois que acontecem."
      />
    )
  }
  const groups = groupHistoryByMonth(items)
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.month} aria-label={monthTitle(g.month)} className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">{monthTitle(g.month)}</h2>
          <ul className="space-y-2">
            {g.items.map((it) => (
              <li key={it.id}>
                <Row item={it} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
