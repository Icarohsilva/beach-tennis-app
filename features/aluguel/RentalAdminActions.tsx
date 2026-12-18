'use client'
// features/aluguel/RentalAdminActions.tsx
// As ações da dona sobre UM aluguel: conferir o comprovante, dar baixa do que foi pago na
// arena, cancelar e refazer o estorno. Recusa e cancelamento pedem o motivo pelo campo do
// diálogo de confirmação; o que cada action aceita é decidido no servidor.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { WhatsAppButton } from '@/components/ui/WhatsAppButton'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { rentalWhatsAppText, whatsAppUrl } from '@/lib/aluguel/messages'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import type { Rental } from '@/types'
import {
  cancelRentalAsArena,
  confirmRentalReceipt,
  markRentalPaidOnSite,
  rejectRentalReceipt,
} from './adminActions'

type PaidMethod = 'dinheiro' | 'pix' | 'maquininha'
const METHOD_LABEL: Record<PaidMethod, string> = { dinheiro: 'Dinheiro', pix: 'PIX', maquininha: 'Maquininha' }

interface Props {
  rental: Rental
  spaceName: string
  /** Já existe estorno gravado para este aluguel. */
  hasRefund: boolean
  /** Slug da arena, para o link da reserva na mensagem de cobrança. */
  orgSlug?: string | null
}

export function RentalAdminActions({ rental, spaceName, hasRefund, orgSlug }: Props) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const r = rental
  const open = r.status === 'holding' || r.status === 'confirmed'
  const receiptToCheck = r.status === 'holding' && r.payment_method === 'pix_manual' && !!r.receipt_uploaded_at
  const payOnSite = open && r.payment_status === 'pending' && r.payment_method === 'on_site'
  // Só há o que refazer quando houve dinheiro: pago, ou carteira usada.
  const moneyInvolved = r.total_cents > 0 && (r.payment_status === 'paid' || r.wallet_cents > 0)
  const redoRefund = r.status === 'cancelled' && !!r.booker_id && !hasRefund && moneyInvolved

  function run(fn: () => Promise<{ error?: string; offAppCents?: number }>, ok: string) {
    setError('')
    setNotice('')
    startTransition(async () => {
      const res = await fn()
      if (res.error) setError(res.error)
      else {
        setNotice(
          res.offAppCents
            ? `${ok} Devolva ${formatBRL(res.offAppCents)} ao cliente por fora: ele pagou na arena.`
            : ok,
        )
      }
      router.refresh()
    })
  }

  async function onConfirmReceipt() {
    const { ok } = await confirm({
      title: 'Confirmar o pagamento?',
      message: `O aluguel de ${spaceName} fica confirmado e pago por PIX (${formatBRL(r.total_cents - r.wallet_cents)}).`,
      confirmLabel: 'Confirmar',
    })
    if (ok) run(() => confirmRentalReceipt(r.id), 'Aluguel confirmado.')
  }

  async function onReject() {
    const { ok, text } = await confirm({
      title: 'Recusar o comprovante?',
      message: 'O aluguel é cancelado, o horário volta para a agenda e quem reservou é avisado.',
      confirmLabel: 'Recusar e cancelar',
      destructive: true,
      input: { label: 'Motivo (quem reservou lê)', placeholder: 'Ex.: o valor do PIX não bate', required: true },
    })
    if (ok) run(() => rejectRentalReceipt(r.id, text), 'Comprovante recusado e aluguel cancelado.')
  }

  async function onPaid(method: PaidMethod) {
    const { ok } = await confirm({
      title: `Registrar pagamento em ${METHOD_LABEL[method].toLowerCase()}?`,
      message: `${formatBRL(r.total_cents - r.wallet_cents)} recebidos na arena.`,
      confirmLabel: 'Registrar',
    })
    if (ok) run(() => markRentalPaidOnSite(r.id, method), 'Pagamento registrado.')
  }

  async function onCancel() {
    const { ok, text } = await confirm({
      title: 'Cancelar este aluguel?',
      message: 'O horário volta para a agenda e quem reservou é avisado. O que foi pago pelo app é devolvido.',
      confirmLabel: 'Cancelar aluguel',
      cancelLabel: 'Voltar',
      destructive: true,
      input: { label: 'Motivo (quem reservou lê)', placeholder: 'Ex.: quadra em manutenção', required: true },
    })
    if (ok) run(() => cancelRentalAsArena(r.id, text), 'Aluguel cancelado.')
  }

  const wa = (kind: 'cobranca' | 'confirmacao' | 'cancelamento' | 'comprovante_recebido') =>
    r.customer_phone
      ? whatsAppUrl(
          r.customer_phone,
          rentalWhatsAppText({
            customerName: r.customer_name,
            spaceName,
            date: r.date,
            start: r.start_time,
            end: r.end_time,
            totalCents: r.total_cents,
            kind,
            reason: r.cancel_reason ?? undefined,
            link: kind === 'cobranca' && orgSlug ? `${getSiteUrl()}/reservar/${orgSlug}/r/${r.id}` : undefined,
          }),
        )
      : null
  // Comprovante em análise não é cobrança (o cliente já pagou) nem confirmação (ainda não conferiu).
  const waKind =
    r.status === 'cancelled' ? 'cancelamento'
      : receiptToCheck ? 'comprovante_recebido'
      : payOnSite || r.status === 'holding' ? 'cobranca'
      : 'confirmacao'
  const waUrl = wa(waKind)

  return (
    <div className="space-y-3">
      {dialog}
      <div className="flex flex-col gap-2 xs:flex-row xs:flex-wrap">
        {receiptToCheck && (
          <>
            <Button size="sm" disabled={pending} onClick={onConfirmReceipt}>Confirmar pagamento</Button>
            <Button size="sm" variant="danger" disabled={pending} onClick={onReject}>Recusar comprovante</Button>
          </>
        )}
        {payOnSite && (['dinheiro', 'pix', 'maquininha'] as PaidMethod[]).map((m) => (
          <Button key={m} size="sm" variant="secondary" disabled={pending} onClick={() => onPaid(m)}>
            Recebi em {METHOD_LABEL[m].toLowerCase()}
          </Button>
        ))}
        {redoRefund && (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => run(() => cancelRentalAsArena(r.id, ''), 'Estorno conferido.')}
          >
            Refazer estorno
          </Button>
        )}
        {open && !receiptToCheck && (
          <Button size="sm" variant="danger" disabled={pending} onClick={onCancel}>Cancelar aluguel</Button>
        )}
        {receiptToCheck && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={onCancel}>Cancelar sem recusar</Button>
        )}
        {waUrl && <WhatsAppButton href={waUrl}>WhatsApp</WhatsAppButton>}
      </div>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {notice && <p role="status" className="text-sm text-green-400">{notice}</p>}
    </div>
  )
}
