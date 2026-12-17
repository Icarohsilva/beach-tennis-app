// features/duelos/MyDuelSeasonCard.tsx
// "Minha temporada" no topo da home dos Duelos (mockup 1): posição no Brasil, pontos, vitórias,
// derrotas e quanto falta para subir, no esporte e no formato escolhidos no ranking. As regras de
// pontuação vêm de `duelRulesText` (espelho da RPC), nunca digitadas aqui. Sem estado: serve à
// página e à bancada.
import { Card } from '@/components/ui/Card'
import { CollapsibleCard } from '@/components/ui/CollapsibleCard'
import { sportLabel } from '@/lib/arenas/sports'
import { duelRulesText } from '@/lib/duelos/points'
import { formatLabel, seasonLabel } from '@/lib/duelos/duelView'
import type { DuelFormat } from '@/lib/duelos/rules'

export interface MySeason {
  position: number | null
  total: number
  points: number
  wins: number
  losses: number
  pointsToNext: number | null
}

export function MyDuelSeasonCard({
  season,
  sport,
  format = 'singles',
  startsOn,
  endsOn,
}: {
  season: MySeason
  sport: string
  format?: DuelFormat
  startsOn: string
  endsOn: string
}) {
  return (
    <div className="space-y-2">
      <Card className="bg-gradient-to-br from-brand-600/20 to-surface-card">
        <p className="text-xs uppercase tracking-wide text-slate-400">
          Temporada {seasonLabel(startsOn, endsOn)} · {sportLabel(sport)} · {formatLabel(format)}
        </p>
        {season.position ? (
          <p className="mt-1 text-3xl font-extrabold text-brand-400">
            {season.position}º{' '}
            <span className="text-sm font-normal text-slate-400">
              de {season.total} · {season.points} pts
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-300">
            Você ainda não pontuou neste esporte. Seu primeiro duelo valendo já te coloca no ranking.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
          <span>
            <b className="text-white">{season.wins}</b> vitórias
          </span>
          <span>
            <b className="text-white">{season.losses}</b> derrotas
          </span>
          {season.position && season.position > 1 && season.pointsToNext !== null && (
            <span>
              faltam <b className="text-white">{season.pointsToNext} pts</b> para o {season.position - 1}º
            </span>
          )}
        </div>
      </Card>
      <CollapsibleCard title="Como pontua">
        <ul className="list-disc space-y-1 pl-4 text-sm text-slate-300">
          {duelRulesText().map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </CollapsibleCard>
    </div>
  )
}
