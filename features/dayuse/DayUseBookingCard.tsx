'use client'

import { useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { formatTime } from '@/lib/utils/dateHelpers'
import { bookDayUse, cancelDayUseBooking } from './actions'
import { DayUseBadges } from './DayUseBadges'
import { dayUseKindHint } from '@/lib/dayuse/dayUseKind'
import { formatWalletCents, splitWithWallet } from '@/lib/wallet/wallet'
import {
  DAY_USE_TIMING_STUDENT_LABEL,
  timingNoticeForStudent,
  type DayUsePaymentTiming,
} from '@/lib/dayuse/paymentMethod'
import { PAYMENT_REFUND_PROMISE } from '@/lib/dayuse/refundRules'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import type { DayUseSlot } from '@/types'
import type { DayUsePaymentMethod } from '@/lib/dayuse/paymentMethod'
import { PartnerBookButtons } from './PartnerBookButtons'
import {
  isDayUsePartner,
  partnerBookedNotice,
  PARTNER_SHORT_LABEL,
  type DayUsePartner,
} from '@/lib/dayuse/partnerCheckin'

interface Props {
  slot: DayUseSlot
  /** Nome do espaço já resolvido (spaceLabel). */
  courtLabel: string
  bookingsCount: number
  myBookingId: string | null
  myBookingStatus?: string | null
  attendees: string[]
  /**
   * Preço já resolvido pela MESMA regra do checkout (dayUseChargeCents). Antes
   * o card dizia "Gratuito" fixo, então day use pago aparecia como de graça.
   */
  priceCents: number
  /**
   * Onde o pagamento acontece (dayUsePriceView.timing). Vai para o chip e para
   * a linha de apoio: sem isso o aluno lê o preço sem saber se paga agora.
   */
  paymentTiming?: DayUsePaymentTiming
  /** O que acontece com o dinheiro ao cancelar (cancelNoticeForStudent). */
  cancelNotice?: string | null
  /** Saldo em dinheiro do aluno nesta academia, para mostrar o abatimento. */
  walletCents?: number
  /** Parceiros aceitos no lugar do pagamento (partnerOptionsFor). */
  partnerOptions?: DayUsePartner[]
  /** Como a MINHA reserva foi feita, para lembrar o check-in do parceiro. */
  myPaymentMethod?: DayUsePaymentMethod | null
}

export function DayUseBookingCard({ slot, courtLabel, bookingsCount, myBookingId, myBookingStatus = null, attendees, priceCents, paymentTiming = 'on_site', cancelNotice = null, walletCents = 0, partnerOptions = [], myPaymentMethod = null }: Props) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bookingId, setBookingId] = useState<string | null>(myBookingId)
  const [status, setStatus] = useState<string | null>(myBookingStatus)
  const [localCount, setLocalCount] = useState(bookingsCount)
  const [method, setMethod] = useState<DayUsePaymentMethod | null>(myPaymentMethod)
  const [showAttendees, setShowAttendees] = useState(false)
  const { confirm, dialog } = useConfirm()
  const isFull = localCount >= slot.capacity
  // Mesma conta da reserva (splitWithWallet): o card não pode prometer um
  // abatimento diferente do que bookDayUse aplica.
  const split = splitWithWallet(priceCents, walletCents)

  async function handleBook(partner: DayUsePartner | null = null) {
    setLoading(true)
    setError(null)
    const result = await bookDayUse(slot.id, { partner })
    if (result.error) {
      setLoading(false)
      setError(result.error)
      return
    }
    if (result.initPoint) {
      // Redireciona para o Checkout Pro; mantém o loading até a navegação ocorrer.
      window.location.href = result.initPoint
      return
    }
    setLoading(false)
    setLocalCount((c) => c + 1)
    setBookingId('pending')
    setStatus('confirmed')
    setMethod(result.partner ?? null)
  }

  async function handleCancel() {
    if (!bookingId || bookingId === 'pending') return
    // Mesmo aviso da página pública (/d/[id]): as duas telas cancelam a mesma
    // reserva, e prazo diferente em cada uma é o aluno descobrindo no bolso.
    if (cancelNotice) {
      const { ok } = await confirm({
        title: 'Cancelar sua reserva?',
        message: cancelNotice,
        confirmLabel: 'Cancelar reserva',
        cancelLabel: 'Manter',
        destructive: true,
      })
      if (!ok) return
    }
    setLoading(true)
    setError(null)
    const result = await cancelDayUseBooking(bookingId)
    setLoading(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setBookingId(null)
    setLocalCount((c) => Math.max(0, c - 1))
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <DayUseBadges
            courtLabel={courtLabel}
            sport={slot.sport}
            kind={slot.kind}
            priceCents={priceCents}
            payOnSite={priceCents > 0 && paymentTiming === 'on_site'}
          />
          {isFull && !bookingId && (
            <div className="mb-1"><Badge variant="danger">Lotado</Badge></div>
          )}
          <p className="text-white text-sm font-medium">
            {formatTime(slot.start_time)} – {formatTime(slot.end_time)}
          </p>
          <p className="text-slate-500 text-xs mt-0.5">{dayUseKindHint(slot.kind)}</p>
          {priceCents > 0 && (
            <p className="text-slate-400 text-xs mt-0.5">
              {DAY_USE_TIMING_STUDENT_LABEL[paymentTiming]} ·{' '}
              {timingNoticeForStudent(paymentTiming)}
            </p>
          )}
          {priceCents > 0 && paymentTiming === 'on_booking' && !bookingId && (
            <p className="text-green-400 text-xs mt-0.5">{PAYMENT_REFUND_PROMISE}</p>
          )}
          {!bookingId && split.walletCents > 0 && (
            <p className="text-green-400 text-xs mt-0.5">
              {split.gatewayCents === 0
                ? `Seu crédito cobre: ${formatWalletCents(split.walletCents)}`
                : `${formatWalletCents(split.walletCents)} de crédito + ${formatWalletCents(split.gatewayCents)}`}
            </p>
          )}
          {slot.notes && <p className="text-slate-400 text-xs mt-0.5">{slot.notes}</p>}
          <button
            type="button"
            onClick={() => setShowAttendees((v) => !v)}
            className="text-slate-500 text-xs mt-1 hover:text-slate-300 transition-colors flex items-center gap-1"
          >
            <span>👥 {localCount}/{slot.capacity} {slot.kind === 'open' ? 'pessoas' : 'reservas'}</span>
            <span>{showAttendees ? '▲' : '▼'}</span>
          </button>
          {showAttendees && (
            <ul className="mt-1 pl-1 space-y-0.5">
              {attendees.length === 0 ? (
                <li className="text-xs text-slate-600">Nenhuma reserva ainda.</li>
              ) : (
                attendees.map((name, i) => (
                  <li key={i} className="text-xs text-slate-400">{name}</li>
                ))
              )}
            </ul>
          )}
        </div>
        <div className="shrink-0">
          {bookingId ? (
            <div className="flex flex-col items-end gap-1">
              {status === 'pending_payment' ? (
                <Badge variant="warning">Aguardando pagamento</Badge>
              ) : (
                <Badge variant="success">
                  {isDayUsePartner(method) ? `Reservado · ${PARTNER_SHORT_LABEL[method]}` : 'Reservado'}
                </Badge>
              )}
              {bookingId !== 'pending' && (
                <Button variant="secondary" size="sm" disabled={loading} onClick={handleCancel}>
                  Cancelar
                </Button>
              )}
            </div>
          ) : (
            <Button size="sm" disabled={loading || isFull} onClick={() => handleBook()}>
              {loading ? '...' : 'Reservar'}
            </Button>
          )}
        </div>
      </div>
      {!bookingId && !isFull && partnerOptions.length > 0 && (
        <div className="mt-3 border-t border-surface-border pt-3">
          <PartnerBookButtons
            options={partnerOptions}
            priceCents={priceCents}
            disabled={loading}
            onPick={(p) => handleBook(p)}
            size="sm"
          />
        </div>
      )}
      {bookingId && isDayUsePartner(method) && (
        <p className="mt-2 text-xs text-slate-400">{partnerBookedNotice(method)}</p>
      )}
      {error && <p className="text-red-400 text-xs mt-2">{error}</p>}
      {dialog}
    </Card>
  )
}
