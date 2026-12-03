import Link from 'next/link'
import { Receipt, ShieldAlert, CircleDollarSign } from 'lucide-react'
import type { AttentionSignal } from '@/lib/painel/attentionQueue'

const ICONS: Record<string, typeof Receipt> = {
  'dayuse-receipts': Receipt,
  wellhub: ShieldAlert,
  'dayuse-unpaid': CircleDollarSign,
}

export function AttentionQueue({ signals }: { signals: AttentionSignal[] }) {
  if (signals.length === 0) return null

  return (
    <div className="space-y-2">
      {signals.map((signal) => {
        const Icon = ICONS[signal.id] ?? Receipt
        return (
          <Link
            key={signal.id}
            href={signal.href}
            className="glass flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] p-3.5 transition-all hover:-translate-y-0.5 hover:border-brand-600/40"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-300">
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate text-sm font-medium text-white">{signal.label}</span>
            </div>
            <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
              {signal.count}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
