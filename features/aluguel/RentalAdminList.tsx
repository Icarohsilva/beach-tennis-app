// features/aluguel/RentalAdminList.tsx
// Lista de aluguéis do painel: cada linha leva à ficha. Só apresentação, sem estado:
// roda no servidor.
import Link from 'next/link'
import { Badge } from '@/components/ui/Badge'
import { formatDate } from '@/lib/utils/dateHelpers'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { rentalStatusLabel } from '@/lib/aluguel/messages'
import type { Rental } from '@/types'

type Item = Rental & { spaceName: string }

function badgeVariant(r: Item): 'success' | 'warning' | 'danger' | 'default' {
  if (r.status === 'cancelled' || r.status === 'expired') return 'default'
  if (r.status === 'holding') return r.receipt_uploaded_at ? 'warning' : 'danger'
  if (r.payment_status === 'pending') return 'danger'
  return 'success'
}

export function RentalAdminList({ items, empty }: { items: Item[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-slate-400">{empty}</p>
  return (
    <ul className="divide-y divide-white/[0.06]">
      {items.map((r) => (
        <li key={r.id}>
          <Link
            href={`/admin/aluguel/${r.id}`}
            className="flex flex-col gap-1 py-3 hover:bg-white/[0.03] xs:flex-row xs:items-start xs:justify-between xs:gap-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{r.customer_name}</p>
              <p className="text-xs text-slate-400 first-letter:uppercase">
                {formatDate(r.date, 'EEEE, dd/MM')} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)} · {r.spaceName}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <span className="text-sm text-slate-200">{formatBRL(r.total_cents)}</span>
              <Badge variant={badgeVariant(r)}>{rentalStatusLabel(r)}</Badge>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  )
}
