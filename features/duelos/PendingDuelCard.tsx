'use client'
// features/duelos/PendingDuelCard.tsx
// Um item de "Precisa de você" na home dos Duelos: convite a responder ou placar a confirmar, com o
// prazo REAL (`dueInText` sobre o `expires_at`/`confirm_by` gravado), e as duas ações no próprio
// cartão. Contestar anula o duelo, então passa por `useConfirm`.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { sportLabel } from '@/lib/arenas/sports'
import { dueInText, formatLabel, type PendingItem } from '@/lib/duelos/duelView'
import { respondToSeat } from '@/features/duelos/duelActions'
import { confirmDuelResult, contestDuelResult } from '@/features/duelos/resultActions'

/** `now` chega como ISO quando o cartão é montado por um Server Component (Date não atravessa). */
export function PendingDuelCard({ item, now: nowProp }: { item: PendingItem; now: Date | string }) {
  const now = typeof nowProp === 'string' ? new Date(nowProp) : nowProp
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const d = item.duel

  async function run(which: 'yes' | 'no', action: () => Promise<{ error?: string; points?: number }>, ok: (r: { points?: number }) => string) {
    setBusy(which)
    setError('')
    const r = await action()
    setBusy(null)
    if (r.error) {
      setError(r.error)
      return
    }
    setDone(ok(r))
    router.refresh()
  }

  async function contest() {
    const { ok } = await confirm({
      title: 'Contestar o placar?',
      message: 'O duelo é anulado e ninguém pontua. Não há árbitro: use só se o placar estiver errado.',
      confirmLabel: 'Contestar',
      destructive: true,
    })
    if (!ok) return
    await run('no', () => contestDuelResult(d.id), () => 'Placar contestado. O duelo foi anulado.')
  }

  const details = [sportLabel(d.sport), formatLabel(d.format), d.whenWhere].filter(Boolean).join(' · ')

  return (
    <Card className="space-y-2">
      <div className="flex flex-col gap-1 xs:flex-row xs:items-start xs:justify-between xs:gap-2">
        <Link href={`/liga/duelos/${d.id}`} className="min-w-0 text-sm text-white hover:text-brand-400">
          {item.kind === 'invite' ? (
            <>
              <b>{item.opponentName}</b> te desafiou
            </>
          ) : (
            <>
              Confirmar placar: <b>{item.myScore} x {item.theirScore}</b> contra {item.opponentName}
            </>
          )}
        </Link>
        <Badge variant={d.ranked ? 'level' : 'default'} className="shrink-0 self-start">
          {d.ranked ? 'valendo' : 'amistoso'}
        </Badge>
      </div>
      <p className="text-xs text-slate-400">
        {details} · {dueInText(item.deadline, now)}
      </p>

      {done ? (
        <p className="text-sm text-emerald-400">{done}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {item.kind === 'invite' ? (
            <>
              <Button size="sm" loading={busy === 'yes'} disabled={busy !== null} onClick={() => run('yes', () => respondToSeat(item.seatId, true), () => 'Desafio aceito.')}>
                Aceitar
              </Button>
              <Button size="sm" variant="secondary" loading={busy === 'no'} disabled={busy !== null} onClick={() => run('no', () => respondToSeat(item.seatId, false), () => 'Convite recusado.')}>
                Recusar
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                loading={busy === 'yes'}
                disabled={busy !== null}
                onClick={() =>
                  run('yes', () => confirmDuelResult(d.id), (r) =>
                    typeof r.points === 'number' ? `Placar confirmado: +${r.points} pontos para você.` : 'Placar confirmado.',
                  )
                }
              >
                Confirmar
              </Button>
              <Button size="sm" variant="secondary" loading={busy === 'no'} disabled={busy !== null} onClick={contest}>
                Contestar
              </Button>
            </>
          )}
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
