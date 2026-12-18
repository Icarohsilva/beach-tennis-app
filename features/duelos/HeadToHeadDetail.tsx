// features/duelos/HeadToHeadDetail.tsx
// O confronto com UMA pessoa: placar geral, quem lidera e os últimos jogos (data, placar, valendo ponto
// ou amistoso). Sem estado, serve à página e à bancada.
import Link from 'next/link'
import { Swords } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { sportLabel } from '@/lib/arenas/sports'
import { formatDate } from '@/lib/utils/dateHelpers'
import { leaderLabel } from '@/lib/duelos/headToHead'
import { cn } from '@/lib/utils/cn'
import { ShareConfrontoButton } from '@/features/duelos/ShareConfrontoButton'
import type { HeadToHead } from '@/features/duelos/rankingQueries'

const TONE = { ahead: 'text-emerald-400', behind: 'text-rose-400', even: 'text-slate-400' } as const

export function HeadToHeadDetail({ h2h }: { h2h: HeadToHead }) {
  const lead = leaderLabel(h2h.wins, h2h.losses)
  return (
    <div className="space-y-5">
      <Card className="bg-gradient-to-br from-brand-600/20 to-surface-card text-center">
        <div className="flex items-center justify-center gap-2">
          <PlayerAvatar name={h2h.opponent.name} src={h2h.opponent.avatarUrl} size="md" tone="brand" />
          <p className="min-w-0 truncate text-sm font-semibold text-white">Você x {h2h.opponent.name}</p>
        </div>
        <p className="mt-3 text-5xl font-extrabold text-brand-400">
          {h2h.wins} <span className="text-slate-500">x</span> {h2h.losses}
        </p>
        <p className={cn('mt-1 text-sm font-semibold', TONE[lead.tone])}>{lead.text}</p>
      </Card>

      <section>
        <SectionHeader title="Últimos jogos" />
        <div className="space-y-2">
          {h2h.games.map((g) => (
            <Card key={g.duelId} className="flex items-center gap-3 p-3">
              <span
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold',
                  g.won ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300',
                )}
                aria-label={g.won ? 'Vitória' : 'Derrota'}
              >
                {g.won ? 'V' : 'D'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white">
                  {g.mine} x {g.theirs}
                </p>
                <p className="truncate text-xs text-slate-400">
                  {g.playedAt ? `${formatDate(g.playedAt)} · ` : ''}
                  {g.sport ? `${sportLabel(g.sport)} · ` : ''}
                  {g.ranked ? 'Valeu ponto' : 'Amistoso'}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <ShareConfrontoButton opponentId={h2h.opponent.id} />

      <Link href={`/liga/duelos/novo?adversario=${h2h.opponent.id}`} className="block">
        <Button size="lg" className="w-full">
          <Swords className="mr-2 h-4 w-4" aria-hidden />
          Novo duelo
        </Button>
      </Link>
    </div>
  )
}
