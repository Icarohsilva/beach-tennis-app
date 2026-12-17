// features/aluguel/MyRentalsList.tsx
// "Minhas reservas" de quem está logado: cada uma leva à ficha em /reservar/[slug]/r/[id].
import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { formatDate, formatTime } from '@/lib/utils/dateHelpers'
import { rentalStatusLabel } from '@/lib/aluguel/messages'
import type { BookerRental } from './queries'

export function MyRentalsList({ slug, rentals }: { slug: string; rentals: BookerRental[] }) {
  if (rentals.length === 0) return null
  return (
    <section aria-label="Suas reservas" className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-slate-300">Suas reservas</h2>
      <ul className="grid grid-cols-1 gap-2">
        {rentals.map((r) => (
          <li key={r.id}>
            <Link href={`/reservar/${slug}/r/${r.id}`} className="block">
              <Card className="flex flex-col gap-1 xs:flex-row xs:items-center xs:justify-between xs:gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{r.spaceName}</p>
                  <p className="text-sm text-slate-400">
                    {formatDate(r.date, "EEE, dd 'de' MMM")} · {formatTime(r.start_time)}–{formatTime(r.end_time)}
                  </p>
                </div>
                <Badge className="shrink-0 self-start xs:self-auto">{rentalStatusLabel(r)}</Badge>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
