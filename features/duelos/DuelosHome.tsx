// features/duelos/DuelosHome.tsx
// A home dos Duelos (mockup 1): primeiro o que exige ação, depois o ranking. Minha temporada,
// Desafiar, "Precisa de você" (convites a responder e placares a confirmar), meus outros duelos
// abertos e o ranking filtrável. Só recebe dados prontos (a página lê; a bancada monta fixtures).
import Link from 'next/link'
import { Swords } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { sportLabel } from '@/lib/arenas/sports'
import { statusLabel, type DuelFormat } from '@/lib/duelos/rules'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { effectiveDuelStatus, formatLabel, opponentsOf, type DuelInfo, type PendingItem } from '@/lib/duelos/duelView'
import { MyDuelSeasonCard, type MySeason } from '@/features/duelos/MyDuelSeasonCard'
import { MyConfrontosCard } from '@/features/duelos/MyConfrontosCard'
import type { OpponentTally } from '@/lib/duelos/headToHead'
import { PendingDuelCard } from '@/features/duelos/PendingDuelCard'
import { DuelRankingFilters, DuelRankingList } from '@/features/duelos/DuelRankingList'

export interface DuelosHomeProps {
  /** Confronto por adversário (`getDuelHistory().byOpponent`); vazio some com o card. */
  confrontos?: OpponentTally[]
  viewerId: string
  nowIso: string
  season: MySeason
  seasonBounds: { startsOn: string; endsOn: string }
  needsYou: PendingItem[]
  others: DuelInfo[]
  ranking: DuelPlayerCard[]
  filters: {
    sport: string
    format?: DuelFormat
    scopeKey: string
    city: string | null
    arenas: { id: string; name: string }[]
  }
}

function OpenDuelRow({ duel, viewerId, now }: { duel: DuelInfo; viewerId: string; now: Date }) {
  // só o lado de lá: em dupla, o parceiro também é "outro jogador" mas não é adversário
  const mySide = duel.seats.find((s) => s.profileId === viewerId)?.side ?? 'A'
  const rivals = opponentsOf(duel, viewerId)
    .filter((s) => s.side !== mySide)
    .map((s) => s.name ?? 'Jogador')
  return (
    <Link href={`/liga/duelos/${duel.id}`} className="block">
      <Card interactive className="flex flex-col gap-1 xs:flex-row xs:items-center xs:justify-between xs:gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm text-white">
            {rivals.length > 0 ? `Contra ${rivals.join(' + ')}` : 'Aguardando adversário'}
          </p>
          <p className="truncate text-xs text-slate-400">
            {sportLabel(duel.sport)} · {formatLabel(duel.format)}
            {duel.whenWhere ? ` · ${duel.whenWhere}` : ''}
          </p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-brand-400">{statusLabel(effectiveDuelStatus(duel, now))}</span>
      </Card>
    </Link>
  )
}

export function DuelosHome(p: DuelosHomeProps) {
  const now = new Date(p.nowIso)
  return (
    <div className="space-y-5">
      <MyDuelSeasonCard
        season={p.season}
        sport={p.filters.sport}
        format={p.filters.format}
        startsOn={p.seasonBounds.startsOn}
        endsOn={p.seasonBounds.endsOn}
      />

      <Link href="/liga/duelos/novo" className="block">
        <Button size="lg" className="w-full">
          <Swords className="mr-2 h-4 w-4" aria-hidden />
          Desafiar
        </Button>
      </Link>

      {p.needsYou.length > 0 && (
        <section>
          <SectionHeader title="Precisa de você" />
          <div className="space-y-2">
            {p.needsYou.map((item) => (
              <PendingDuelCard key={`${item.kind}-${item.duel.id}`} item={item} now={p.nowIso} />
            ))}
          </div>
        </section>
      )}

      {p.others.length > 0 && (
        <section>
          <SectionHeader title="Seus duelos" />
          <div className="space-y-2">
            {p.others.map((d) => (
              <OpenDuelRow key={d.id} duel={d} viewerId={p.viewerId} now={now} />
            ))}
          </div>
        </section>
      )}

      <MyConfrontosCard opponents={p.confrontos ?? []} />

      <section className="space-y-3">
        <SectionHeader title="Ranking" />
        <DuelRankingFilters {...p.filters} />
        <DuelRankingList players={p.ranking} viewerId={p.viewerId} />
      </section>
    </div>
  )
}
