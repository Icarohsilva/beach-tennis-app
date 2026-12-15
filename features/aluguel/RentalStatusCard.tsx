'use client'
// features/aluguel/RentalStatusCard.tsx
// A reserva de quadra vista por quem reservou: o que falta (pagar, mandar comprovante),
// o estado do horário, o cancelamento e o estorno. Os textos de prazo e cancelamento saem
// de `lib/aluguel/messages.ts`, os mesmos que a ficha da arena usa.
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { formatDate, formatTime } from '@/lib/utils/dateHelpers'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { rentalCancelNotice, rentalStatusLabel } from '@/lib/aluguel/messages'
import { RefundCard } from '@/features/dayuse/RefundCard'
import { RENTAL_REFUND_PROMISE } from './RentalCheckout'
import { resumeRentalCheckout } from './bookActions'
import { cancelRentalAsBooker, setRentalRefundPixKey, uploadRentalReceipt } from './bookerActions'
import type { RentalForBooker } from './queries'

interface Props {
  rental: RentalForBooker
  /** Janela de cancelamento com devolução, em horas (a mesma do day use). */
  windowHours: number
  /** Relógio do servidor: o aviso de cancelamento depende de "agora". */
  nowIso: string
}

function deadlineLabel(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso))
}

export function RentalStatusCard({ rental, windowHours, nowIso }: Props) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [refundKey, setRefundKey] = useState('')
  const [refundOwner, setRefundOwner] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const r = rental
  const payNowCents = Math.max(0, r.total_cents - r.wallet_cents)
  const holding = r.status === 'holding'
  const open = r.status === 'holding' || r.status === 'confirmed'
  const hasReceipt = Boolean(r.receipt_uploaded_at)
  const started = Date.parse(`${r.date}T${r.start_time.slice(0, 5)}:00-03:00`) <= Date.parse(nowIso)
  const deadline = r.hold_until ? deadlineLabel(r.hold_until) : null
  const paidCents = r.payment_status === 'paid' ? r.total_cents : r.wallet_cents

  function run(fn: () => Promise<{ error?: string } | void>, ok?: string) {
    setError('')
    setNotice('')
    startTransition(async () => {
      const res = await fn()
      if (res && res.error) { setError(res.error); return }
      if (ok) setNotice(ok)
      router.refresh()
    })
  }

  function payNow() {
    setError('')
    startTransition(async () => {
      const res = await resumeRentalCheckout(r.id)
      if ('error' in res) { setError(res.error); return }
      window.location.href = res.checkoutUrl
    })
  }

  async function copyPix() {
    if (!r.pixKey) return
    try {
      await navigator.clipboard.writeText(r.pixKey)
      setCopied(true)
    } catch {
      setError('Não foi possível copiar. Selecione a chave e copie.')
    }
  }

  function sendReceipt(file: File | undefined) {
    if (!file) return
    const fd = new FormData()
    fd.set('rentalId', r.id)
    fd.set('file', file)
    run(() => uploadRentalReceipt(fd), 'Comprovante enviado.')
  }

  async function cancel() {
    const { ok } = await confirm({
      title: 'Cancelar reserva?',
      message: rentalCancelNotice(r, paidCents, windowHours, nowIso),
      confirmLabel: 'Sim, cancelar',
      cancelLabel: 'Voltar',
      destructive: true,
    })
    if (!ok) return
    run(async () => {
      const res = await cancelRentalAsBooker(r.id)
      return res.error ? { error: res.error } : undefined
    }, 'Reserva cancelada.')
  }

  const refundNeedsKey = r.refund && r.refund.status === 'pendente' && !r.refund.pix_key

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 xs:flex-row xs:items-start xs:justify-between">
          <div className="min-w-0">
            <p className="truncate text-xs text-slate-400">{r.orgName}</p>
            <h1 className="text-lg font-semibold text-white">{r.spaceName}</h1>
            <p className="text-sm text-slate-400 first-letter:uppercase">
              {formatDate(r.date, "EEEE, dd 'de' MMMM")} · {formatTime(r.start_time)}–{formatTime(r.end_time)}
            </p>
          </div>
          <Badge className="shrink-0 self-start">{rentalStatusLabel(r)}</Badge>
        </div>
        <dl className="flex flex-col gap-1.5 text-sm">
          {r.discount_cents > 0 && (
            <div className="flex justify-between gap-3 text-emerald-400">
              <dt className="min-w-0">Desconto</dt>
              <dd className="shrink-0">−{formatBRL(r.discount_cents)}</dd>
            </div>
          )}
          {r.wallet_cents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Saldo da carteira</dt>
              <dd className="shrink-0 text-white">−{formatBRL(r.wallet_cents)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-surface-border pt-2 font-semibold">
            <dt className="text-white">Total</dt>
            <dd className="shrink-0 text-white">{formatBRL(r.total_cents)}</dd>
          </div>
        </dl>
      </Card>

      {holding && r.payment_method === 'mercadopago' && (
        <Card className="flex flex-col gap-3">
          <p className="text-sm text-slate-200">
            {deadline ? `Pague até ${deadline} para garantir o horário.` : 'Pague para garantir o horário.'}
          </p>
          <Button type="button" size="lg" className="w-full" loading={pending} onClick={payNow}>
            Pagar agora
          </Button>
          <p className="text-xs text-slate-400">{RENTAL_REFUND_PROMISE}</p>
        </Card>
      )}

      {holding && r.payment_method === 'pix_manual' && !hasReceipt && (
        <Card className="flex flex-col gap-3">
          <p className="text-sm text-slate-200">
            {deadline ? `Pague por PIX até ${deadline} e envie o comprovante.` : 'Pague por PIX e envie o comprovante.'}
          </p>
          <div className="flex flex-col gap-1 rounded-xl border border-surface-border p-3">
            <p className="text-xs text-slate-400">Valor</p>
            <p className="text-base font-semibold text-white">{formatBRL(payNowCents)}</p>
            {r.pixKey ? (
              <>
                <p className="mt-1 text-xs text-slate-400">Chave PIX{r.pixOwner ? ` · ${r.pixOwner}` : ''}</p>
                <p className="break-all text-sm text-white">{r.pixKey}</p>
                <Button type="button" variant="secondary" size="sm" className="mt-1 self-start" onClick={copyPix}>
                  {copied ? 'Copiado' : 'Copiar'}
                </Button>
              </>
            ) : (
              <p className="text-sm text-yellow-300">A arena ainda não informou a chave PIX. Fale com ela.</p>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Comprovante do PIX"
            className="block w-full min-w-0 text-sm text-slate-300 file:mr-3 file:rounded-lg file:border file:border-surface-border file:bg-surface-card file:px-3 file:py-2 file:text-sm file:text-white"
            disabled={pending}
            onChange={(e) => sendReceipt(e.target.files?.[0])}
          />
        </Card>
      )}

      {holding && r.payment_method === 'pix_manual' && hasReceipt && (
        <Card>
          <p className="text-sm text-slate-200">
            Comprovante em análise. O horário fica seu até a arena conferir.
          </p>
        </Card>
      )}

      {r.status === 'confirmed' && r.payment_method === 'on_site' && r.payment_status === 'pending' && (
        <Card>
          <p className="text-sm font-medium text-white">Pagar na arena</p>
          <p className="mt-1 text-sm text-slate-300">
            Horário garantido. O pagamento de {formatBRL(payNowCents)} é feito na arena.
          </p>
        </Card>
      )}

      {r.status === 'confirmed' && r.payment_status !== 'pending' && (
        <Card>
          <p className="text-sm text-slate-200">Reserva confirmada. Bom jogo!</p>
        </Card>
      )}

      {r.status === 'expired' && (
        <Card>
          <p className="text-sm text-slate-200">O prazo para pagar acabou e o horário foi liberado.</p>
        </Card>
      )}

      {refundNeedsKey && (
        <Card className="flex flex-col gap-2">
          <p className="text-sm text-slate-200">
            Você tem {formatBRL(r.refund!.amount_cents)} a receber. Informe onde a arena deve devolver.
          </p>
          <Input
            label="Chave PIX para receber a devolução"
            aria-label="Chave PIX para receber a devolução"
            value={refundKey}
            onChange={(e) => setRefundKey(e.target.value)}
          />
          <Input
            label="Nome do titular (opcional)"
            aria-label="Nome do titular (opcional)"
            value={refundOwner}
            onChange={(e) => setRefundOwner(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            className="self-start"
            loading={pending}
            onClick={() => run(
              () => setRentalRefundPixKey({ rentalId: r.id, pixKey: refundKey, pixOwner: refundOwner || null }),
              'Chave salva. A arena já pode enviar o PIX.',
            )}
          >
            Salvar chave PIX
          </Button>
        </Card>
      )}
      {r.refund && !refundNeedsKey && <RefundCard refund={r.refund} />}

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-400">{notice}</p>}

      {open && !started && !(holding && r.payment_method === 'pix_manual' && hasReceipt) && (
        <Button type="button" variant="danger" className="w-full" disabled={pending} onClick={cancel}>
          Cancelar reserva
        </Button>
      )}
      {dialog}
    </div>
  )
}
