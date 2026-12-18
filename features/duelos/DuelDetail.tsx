'use client'
// features/duelos/DuelDetail.tsx
// O detalhe do duelo (spec §8 "/liga/duelos/[id]", mockups 4 e 5): estado, as vagas de cada lado,
// o placar, cancelar e, no cartão do adversário, bloquear e denunciar. Só recebe dados (o duelo já
// filtrado para quem joga) e chama as actions; serve à página e à bancada.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { sportLabel } from '@/lib/arenas/sports'
import { statusLabel } from '@/lib/duelos/rules'
import { duelScoringLabel } from '@/lib/duelos/scoring'
import {
  effectiveDuelStatus,
  formatLabel,
  opponentsOf,
  pendingSeatsNote,
  viewerActions,
  type DuelInfo,
  type DuelSeatInfo,
} from '@/lib/duelos/duelView'
import { cancelDuel } from '@/features/duelos/duelActions'
import { blockPlayer, reportDuelPlayer } from '@/features/duelos/safetyActions'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { ResultPanel } from '@/features/duelos/ResultPanel'
import { SeatRow } from '@/features/duelos/SeatRow'

const MAX_REPORT = 500

const STATUS_BADGE: Record<string, 'success' | 'warning' | 'default' | 'danger' | 'level'> = {
  pending_seats: 'warning',
  scheduled: 'level',
  awaiting_confirmation: 'warning',
  finished: 'success',
  contested: 'danger',
  expired: 'default',
  cancelled: 'default',
}

function OpponentCard({ seat, duelId }: { seat: DuelSeatInfo; duelId: string }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'block' | 'report' | null>(null)
  const name = seat.name ?? 'Jogador'

  async function block() {
    const { ok } = await confirm({
      title: `Bloquear ${name}?`,
      message:
        'Vocês somem da busca um do outro e ninguém mais desafia o outro.\nOs duelos abertos entre vocês são cancelados. A outra pessoa não é avisada de que foi bloqueada.',
      confirmLabel: 'Bloquear',
      destructive: true,
    })
    if (!ok || !seat.profileId) return
    setBusy('block')
    setError('')
    const r = await blockPlayer(seat.profileId)
    setBusy(null)
    if (r.error) return setError(r.error)
    setMessage(`${name} foi bloqueado.`)
    router.refresh()
  }

  async function report() {
    const { ok, text } = await confirm({
      title: `Denunciar ${name}?`,
      message: 'A equipe da plataforma lê a denúncia e pode tirar o jogador dos Duelos.',
      confirmLabel: 'Enviar denúncia',
      input: { label: `O que aconteceu? (até ${MAX_REPORT} caracteres)`, required: true },
    })
    if (!ok || !seat.profileId) return
    const reason = text.trim()
    if (Array.from(reason).length > MAX_REPORT) return setError(`Conte o motivo em até ${MAX_REPORT} caracteres.`)
    setBusy('report')
    setError('')
    const r = await reportDuelPlayer({ playerId: seat.profileId, duelId, reason })
    setBusy(null)
    if (r.error) return setError(r.error)
    setMessage('Denúncia enviada. Obrigado por avisar.')
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-3">
        <PlayerAvatar name={name} src={seat.avatarUrl} />
        <p className="min-w-0 flex-1 truncate text-sm text-white">{name}</p>
      </div>
      {message ? (
        <p className="text-sm text-emerald-400">{message}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="ghost" loading={busy === 'block'} disabled={busy !== null} onClick={block}>
            Bloquear
          </Button>
          <Button size="sm" variant="ghost" loading={busy === 'report'} disabled={busy !== null} onClick={report}>
            Denunciar
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {dialog}
    </Card>
  )
}

export function DuelDetail({ duel, viewerId, nowIso }: { duel: DuelInfo; viewerId: string; nowIso: string }) {
  const now = new Date(nowIso)
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState(false)

  const status = effectiveDuelStatus(duel, now)
  const actions = viewerActions(duel, viewerId, now)
  const mySide = duel.seats.find((s) => s.profileId === viewerId && (s.status === 'accepted' || s.status === 'invited'))?.side ?? 'A'
  const sides: Array<'A' | 'B'> = mySide === 'A' ? ['A', 'B'] : ['B', 'A']
  const opponents = opponentsOf(duel, viewerId).filter((s) => s.side !== mySide)

  async function cancel() {
    const { ok } = await confirm({
      title: 'Cancelar o duelo?',
      message: 'Os outros jogadores são avisados. Duelo cancelado não pontua.',
      confirmLabel: 'Cancelar duelo',
      cancelLabel: 'Voltar',
      destructive: true,
    })
    if (!ok) return
    setCancelling(true)
    setError('')
    const r = await cancelDuel(duel.id)
    setCancelling(false)
    if (r.error) return setError(r.error)
    router.refresh()
  }

  const details = [duelScoringLabel({ scoring_mode: duel.scoringMode, scoring_target: duel.scoringTarget }), duel.whenWhere]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <div className="flex flex-col gap-1 xs:flex-row xs:items-center xs:justify-between xs:gap-2">
          <h1 className="min-w-0 text-lg font-extrabold text-white">
            {formatLabel(duel.format)} · {sportLabel(duel.sport)}
          </h1>
          <Badge variant={STATUS_BADGE[status] ?? 'default'} className="shrink-0 self-start">
            {statusLabel(status)}
          </Badge>
        </div>
        <p className="text-xs text-slate-400">
          <Badge variant={duel.ranked ? 'level' : 'default'} className="mr-2">
            {duel.ranked ? 'valendo' : 'amistoso'}
          </Badge>
          {details}
        </p>
      </div>

      {sides.map((side, i) => (
        <div key={side}>
          {i === 1 && <p className="mb-2 text-center text-xs tracking-[0.2em] text-slate-500">CONTRA</p>}
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {side === mySide ? 'Seu lado' : 'Lado adversário'}
          </p>
          <Card className="divide-y divide-surface-border py-2">
            {duel.seats
              .filter((s) => s.side === side)
              .map((s) => (
                <SeatRow key={s.id} duel={duel} seat={s} viewerId={viewerId} now={now} />
              ))}
          </Card>
        </div>
      ))}

      {status === 'pending_seats' && (
        <p className="text-xs text-slate-400">{pendingSeatsNote(duel)}</p>
      )}

      <ResultPanel duel={duel} viewerId={viewerId} now={now} />

      {actions.canCancel && (
        <Button variant="danger" className="w-full" loading={cancelling} onClick={cancel}>
          Cancelar duelo
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      {opponents.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            {opponents.length > 1 ? 'Adversários' : 'Adversário'}
          </p>
          {opponents.map((s) => (
            <OpponentCard key={s.id} seat={s} duelId={duel.id} />
          ))}
        </div>
      )}
      {dialog}
    </div>
  )
}
