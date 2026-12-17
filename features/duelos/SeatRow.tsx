'use client'
// features/duelos/SeatRow.tsx
// Uma vaga no detalhe do duelo: quem está nela, o estado lido agora e o prazo. As ações só aparecem
// para quem o servidor aceitaria: o convidado responde (`viewerActions().answerSeatId`) e o criador
// convida por busca ou (re)envia o link da vaga aberta ou recusada (`seatCanBeInvited`). Reenviar
// gera link NOVO (o antigo para de valer) e mostra o painel do WhatsApp.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import { seatState } from '@/lib/duelos/rules'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import {
  dueInText,
  seatCanBeInvited,
  seatStateLabel,
  viewerActions,
  type DuelInfo,
  type DuelSeatInfo,
} from '@/lib/duelos/duelView'
import { createSeatLink, inviteSeatBySearch, respondToSeat } from '@/features/duelos/duelActions'
import { PlayerSearchField } from '@/features/duelos/PlayerSearchField'
import { SeatLinkPanel } from '@/features/duelos/SeatLinkPanel'

const BADGE: Record<string, 'success' | 'warning' | 'default' | 'danger'> = {
  aceitou: 'success',
  convidado: 'warning',
  'link enviado': 'warning',
  aberta: 'default',
  recusou: 'danger',
  venceu: 'default',
}

export function SeatRow({
  duel,
  seat,
  viewerId,
  now,
}: {
  duel: DuelInfo
  seat: DuelSeatInfo
  viewerId: string
  now: Date
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)
  const [link, setLink] = useState<{ url: string; whatsappUrl: string } | null>(null)

  const isMe = seat.profileId === viewerId
  const label = seatStateLabel(seat, now)
  const live = seatState({ status: seat.status, expires_at: seat.expiresAt }, now)
  const canAnswer = viewerActions(duel, viewerId, now).answerSeatId === seat.id
  const canInvite = seatCanBeInvited(duel, seat, viewerId, now)
  const name = isMe ? 'Você' : seat.name ?? (seat.side === 'A' ? 'Seu lado' : 'Adversário')
  const linkLive = seat.status === 'open' && seat.hasLink && live === 'open'

  async function run(key: string, action: () => Promise<{ error?: string }>) {
    setBusy(key)
    setError('')
    const r = await action()
    setBusy(null)
    if (r.error) {
      setError(r.error)
      return false
    }
    router.refresh()
    return true
  }

  async function makeLink() {
    setBusy('link')
    setError('')
    const r = await createSeatLink({ duelId: duel.id, seatId: seat.id })
    setBusy(null)
    if (r.error || !r.url || !r.whatsappUrl) return setError(r.error ?? 'Não foi possível gerar o link.')
    setLink({ url: r.url, whatsappUrl: r.whatsappUrl })
    router.refresh()
  }

  async function invite(p: DuelPlayerCard) {
    const ok = await run('search', () => inviteSeatBySearch({ duelId: duel.id, seatId: seat.id, playerId: p.id }))
    if (ok) setSearching(false)
  }

  return (
    <div className="space-y-2 py-2">
      <div className="flex items-center gap-3">
        <PlayerAvatar name={seat.profileId ? name : null} tone={isMe ? 'brand' : 'slate'} />
        <div className="min-w-0 flex-1">
          <p className={isMe ? 'truncate text-sm font-semibold text-white' : 'truncate text-sm text-white'}>{name}</p>
          {(live === 'invited' || linkLive) && (
            <p className="text-xs text-slate-400">Convite {dueInText(seat.expiresAt, now)}</p>
          )}
        </div>
        <Badge variant={BADGE[label] ?? 'default'} className="shrink-0">
          {label}
        </Badge>
      </div>

      {canAnswer && (
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" loading={busy === 'yes'} disabled={busy !== null} onClick={() => run('yes', () => respondToSeat(seat.id, true))}>
            Aceitar
          </Button>
          <Button size="sm" variant="secondary" loading={busy === 'no'} disabled={busy !== null} onClick={() => run('no', () => respondToSeat(seat.id, false))}>
            Recusar
          </Button>
        </div>
      )}

      {canInvite && !link && (
        <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
          <Button size="sm" variant="secondary" loading={busy === 'link'} disabled={busy !== null} onClick={makeLink}>
            {linkLive ? 'Reenviar link por WhatsApp' : 'Convidar por WhatsApp (link)'}
          </Button>
          <Button size="sm" variant="ghost" aria-pressed={searching} disabled={busy !== null} onClick={() => setSearching((v) => !v)}>
            Buscar jogador
          </Button>
        </div>
      )}
      {canInvite && searching && !link && <PlayerSearchField sport={duel.sport} onPick={invite} />}
      {link && <SeatLinkPanel url={link.url} whatsappUrl={link.whatsappUrl} />}

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
