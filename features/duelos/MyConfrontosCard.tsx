// features/duelos/MyConfrontosCard.tsx
// Atalho da home dos Duelos: os 3 adversários mais enfrentados com o placar do par e o "Ver todos".
// Sem duelo confirmado não aparece (a home já tem o convite para desafiar).
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { HeadToHeadRow } from '@/features/duelos/HeadToHeadList'
import { topOpponents, type OpponentTally } from '@/lib/duelos/headToHead'

export function MyConfrontosCard({ opponents }: { opponents: OpponentTally[] }) {
  const top = topOpponents(opponents, 3)
  if (top.length === 0) return null
  const more = opponents.length > top.length
  return (
    <section>
      <SectionHeader title="Meus confrontos" />
      <div className="space-y-2">
        {top.map((o) => (
          <HeadToHeadRow key={o.opponentId} o={o} />
        ))}
        <Link href="/liga/duelos/confrontos" className="block">
          <Button tabIndex={-1} size="md" variant="ghost" className="w-full">
            {more ? 'Ver todos os confrontos' : 'Ver confrontos'}
          </Button>
        </Link>
      </div>
    </section>
  )
}
