// features/duelos/HeadToHeadList.tsx
// "Meus confrontos": uma linha por adversário com o placar do par (vitórias x derrotas) e quem
// lidera. Sem estado, serve à página e à bancada. O `Jogador removido` agregado não tem página, então
// aparece sem link (e sem nome real: só o rótulo).
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { leaderLabel, scoreLine, type OpponentTally } from '@/lib/duelos/headToHead'
import { cn } from '@/lib/utils/cn'

const TONE = { ahead: 'text-emerald-400', behind: 'text-rose-400', even: 'text-slate-400' } as const

export function HeadToHeadRow({ o }: { o: OpponentTally }) {
  const lead = leaderLabel(o.wins, o.losses)
  const body = (
    <Card className="flex items-center gap-3 p-3">
      <PlayerAvatar name={o.name} src={o.avatarUrl} size="md" tone={o.opponentId ? 'brand' : 'slate'} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{o.name}</p>
        <p className={cn('text-xs', TONE[lead.tone])}>{lead.text}</p>
      </div>
      <p className="shrink-0 text-lg font-extrabold text-white">{scoreLine(o.wins, o.losses)}</p>
      {o.opponentId && <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />}
    </Card>
  )
  return o.opponentId ? (
    <Link href={`/liga/duelos/confrontos/${o.opponentId}`} className="block">
      {body}
    </Link>
  ) : (
    body
  )
}

export function HeadToHeadList({ opponents }: { opponents: OpponentTally[] }) {
  if (opponents.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-300">
          Você ainda não tem duelo confirmado. Quando o primeiro placar for confirmado, o seu confronto com cada pessoa aparece aqui.
        </p>
      </Card>
    )
  }
  return (
    <div className="space-y-2">
      {opponents.map((o) => (
        <HeadToHeadRow key={o.opponentId ?? 'removido'} o={o} />
      ))}
    </div>
  )
}
