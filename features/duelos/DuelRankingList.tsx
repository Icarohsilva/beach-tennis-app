// features/duelos/DuelRankingList.tsx
// O ranking dos Duelos com os filtros (mockup 1): esporte, formato (Simples, Dupla, Mista) e recorte
// Brasil/cidade/arena. Os filtros são links (`?esporte=&formato=&recorte=`), então a página continua
// Server Component. Cada formato tem ranking próprio (dupla não divide pontos: cada um do lado leva
// o valor inteiro). Mostra só o cartão público (nome, posição, pontos); a linha de quem olha é destacada.
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import { DUEL_SPORTS, type DuelFormat } from '@/lib/duelos/rules'
import { formatLabel, formatParam } from '@/lib/duelos/duelView'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { cn } from '@/lib/utils/cn'

const FORMATS: DuelFormat[] = ['singles', 'doubles', 'mixed']

function href(sport: string, format: DuelFormat, scopeKey: string): string {
  const q = new URLSearchParams({ esporte: sport })
  if (format !== 'singles') q.set('formato', formatParam(format))
  if (scopeKey !== 'br') q.set('recorte', scopeKey)
  return `/liga/duelos?${q.toString()}`
}

function Chip({ to, on, children }: { to: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={to} scroll={false} aria-current={on ? 'page' : undefined} className="shrink-0">
      <Button tabIndex={-1} size="sm" variant={on ? 'primary' : 'ghost'}>
        {children}
      </Button>
    </Link>
  )
}

export function DuelRankingFilters({
  sport,
  format = 'singles',
  scopeKey,
  city,
  arenas,
}: {
  sport: string
  format?: DuelFormat
  scopeKey: string
  city: string | null
  arenas: { id: string; name: string }[]
}) {
  const scopes = [
    { key: 'br', label: 'Brasil' },
    ...(city ? [{ key: 'cidade', label: city }] : []),
    ...arenas.map((a) => ({ key: `arena:${a.id}`, label: a.name })),
  ]
  return (
    <div className="space-y-2">
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {DUEL_SPORTS.map((s) => (
          <Chip key={s} to={href(s, format, scopeKey)} on={s === sport}>
            {sportEmoji(s)} {sportLabel(s)}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {FORMATS.map((f) => (
          <Chip key={f} to={href(sport, f, scopeKey)} on={f === format}>
            {formatLabel(f)}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {scopes.map((s) => (
          <Chip key={s.key} to={href(sport, format, s.key)} on={s.key === scopeKey}>
            <span className="max-w-[12rem] truncate">{s.label}</span>
          </Chip>
        ))}
      </div>
    </div>
  )
}

export function DuelRankingList({ players, viewerId }: { players: DuelPlayerCard[]; viewerId: string }) {
  if (players.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-300">
          Ninguém pontuou neste recorte ainda. O primeiro duelo valendo confirmado abre o ranking.
        </p>
      </Card>
    )
  }
  return (
    <Card className="divide-y divide-surface-border px-3 py-1">
      {players.map((p) => {
        const me = p.id === viewerId
        return (
          <div
            key={p.id}
            className={cn('flex items-center gap-3 py-2 text-sm', me && '-mx-2 rounded-lg bg-brand-500/10 px-2')}
          >
            <span className="w-7 shrink-0 text-right font-extrabold text-brand-400">{p.rank?.position ?? '–'}</span>
            <PlayerAvatar name={p.name} src={p.avatarUrl} size="sm" tone={me ? 'brand' : 'slate'} />
            <span className={cn('min-w-0 flex-1 truncate', me ? 'font-semibold text-white' : 'text-slate-200')}>
              {me ? 'Você' : p.name}
            </span>
            <span className="shrink-0 font-bold text-white">{p.rank?.points ?? 0}</span>
          </div>
        )
      })}
    </Card>
  )
}
