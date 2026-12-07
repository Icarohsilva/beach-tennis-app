import Link from 'next/link'
import { CheckCircle2, Circle } from 'lucide-react'
import type { SetupChecklistItem } from '@/lib/painel/setupChecklist'

export function SetupChecklist({ items }: { items: SetupChecklistItem[] }) {
  return (
    <div className="glass rounded-2xl border border-white/[0.07] p-4">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Implantação da arena
      </p>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 transition-all hover:-translate-y-0.5 hover:border-brand-600/40"
            >
              {item.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-500" />
              )}
              <span
                className={
                  item.done
                    ? 'text-sm text-slate-500 line-through'
                    : 'text-sm font-semibold text-slate-200'
                }
              >
                {item.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
