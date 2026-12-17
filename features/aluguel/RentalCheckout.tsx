'use client'
// features/aluguel/RentalCheckout.tsx
// Resumo e pagamento da reserva de quadra. Preço, desconto e método vêm SEMPRE da cotação
// do servidor (`quoteRental`), a mesma conta que `bookRental` refaz ao gravar.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { formatDate, formatTime } from '@/lib/utils/dateHelpers'
import { formatWhatsApp } from '@/lib/utils/phone'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { bookRental, quoteRental } from './bookActions'
import type { RentalQuote } from './quote'

export const RENTAL_REFUND_PROMISE =
  'Se a reserva for cancelada pela arena, o valor volta pelo PIX que você informar '
  + '(ou vira crédito no app, se preferir).'

const DISCOUNT_SOURCE_LABEL = {
  student: 'desconto de aluno',
  coupon: 'cupom',
  admin: 'desconto da arena',
} as const

interface Props {
  slug: string
  spaceId: string
  spaceName: string
  date: string
  start: string
  end: string
  durationMin: number
  loggedIn: boolean
  /** Caminho de volta a este mesmo ponto, para o login e o cadastro. */
  returnTo: string
  /** Só da bancada responsiva (app/dev/responsivo): cotação fixa, sem consultar o servidor. */
  previewQuote?: RentalQuote
}

export function RentalCheckout(p: Props) {
  const router = useRouter()
  const [quote, setQuote] = useState<RentalQuote | null>(null)
  const [quoteError, setQuoteError] = useState('')
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState<string | null>(null)
  const [useWallet, setUseWallet] = useState(true)
  const [phone, setPhone] = useState('')
  const [pixKey, setPixKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    const mine = ++seq.current
    if (p.previewQuote) { setQuote(p.previewQuote); setQuoteError(''); return }
    setQuote(null)
    setQuoteError('')
    quoteRental({
      slug: p.slug, spaceId: p.spaceId, date: p.date, start: p.start,
      durationMin: p.durationMin, couponCode: coupon, useWallet,
    }).then((r) => {
      if (mine !== seq.current) return
      if ('error' in r) setQuoteError(r.error)
      else setQuote(r)
    }).catch(() => {
      if (mine === seq.current) setQuoteError('Não foi possível calcular o preço. Tente novamente.')
    })
  }, [p.slug, p.spaceId, p.date, p.start, p.durationMin, coupon, useWallet, p.previewQuote])

  const q = quote
  const online = q ? q.method === 'mercadopago' || q.method === 'pix_manual' : false
  const payLabel = !q ? 'Reservar'
    : q.payNowCents > 0 ? `Pagar agora ${formatBRL(q.payNowCents)}`
    : q.timing === 'on_site' && q.totalCents > q.walletCents ? 'Pagar na arena'
    : 'Confirmar reserva'

  async function submit() {
    if (!q) return
    setBusy(true)
    setError('')
    const r = await bookRental({
      slug: p.slug, spaceId: p.spaceId, date: p.date, start: p.start,
      durationMin: p.durationMin, couponCode: coupon, useWallet,
      phone: q.needsPhone ? phone : null,
      refundPixKey: online && pixKey.trim() ? pixKey.trim() : null,
    })
    if ('error' in r) {
      setError(r.error)
      setBusy(false)
      return
    }
    startNavigation()
    router.push(r.checkoutUrl ?? `/reservar/${p.slug}/r/${r.rentalId}`)
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-white">{p.spaceName}</h2>
        <p className="text-sm text-slate-400">
          {formatDate(p.date, "EEEE, dd 'de' MMMM")} · {formatTime(p.start)}–{formatTime(p.end)}
        </p>
      </div>

      {quoteError && <p role="alert" className="text-sm text-red-400">{quoteError}</p>}
      {!q && !quoteError && <p className="text-sm text-slate-400">Calculando…</p>}

      {q && (
        <dl className="flex flex-col gap-1.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-slate-400">Preço</dt>
            <dd className="shrink-0 text-white">{formatBRL(q.baseCents)}</dd>
          </div>
          {q.discountCents > 0 && q.discountSource && (
            <div className="flex justify-between gap-3 text-emerald-400">
              <dt className="min-w-0 break-words">Desconto ({q.discountLabel ?? DISCOUNT_SOURCE_LABEL[q.discountSource]})</dt>
              <dd className="shrink-0">−{formatBRL(q.discountCents)}</dd>
            </div>
          )}
          {q.walletCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Saldo da carteira</dt>
              <dd className="shrink-0 text-white">−{formatBRL(q.walletCents)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-surface-border pt-2 font-semibold">
            <dt className="text-white">Total</dt>
            <dd className="shrink-0 text-white">{formatBRL(q.totalCents)}</dd>
          </div>
        </dl>
      )}

      {p.loggedIn ? (
        <div className="flex flex-col gap-2 xs:flex-row xs:items-end">
          <div className="min-w-0 flex-1">
            <Input
              label="Cupom"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Código do cupom"
              autoCapitalize="characters"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setCoupon(couponInput.trim() || null)}
            disabled={couponInput.trim() === (coupon ?? '')}
          >
            Aplicar
          </Button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">Entre na sua conta para usar um cupom.</p>
      )}
      {q?.couponNotice && <p role="status" className="text-sm text-yellow-300">{q.couponNotice}</p>}

      {p.loggedIn && q && q.walletBalanceCents > 0 && (
        <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
          <span className="min-w-0">Usar saldo da carteira ({formatBRL(q.walletBalanceCents)})</span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-brand-500"
            checked={useWallet}
            onChange={(e) => setUseWallet(e.target.checked)}
          />
        </label>
      )}

      {p.loggedIn && q?.needsPhone && (
        <Input
          label="WhatsApp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(formatWhatsApp(e.target.value))}
          placeholder="(31) 99999-9999"
          hint="Com DDD. É por ele que a arena fala com você sobre a reserva."
        />
      )}

      {p.loggedIn && online && (
        <>
          <Input
            label="Chave PIX para estorno (opcional)"
            value={pixKey}
            onChange={(e) => setPixKey(e.target.value)}
            hint="Só usada se a reserva for devolvida."
          />
          <p className="text-xs text-slate-400">{RENTAL_REFUND_PROMISE}</p>
        </>
      )}

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      {p.loggedIn ? (
        <Button type="button" size="lg" className="w-full" loading={busy} disabled={!q || busy} onClick={submit}>
          {payLabel}
        </Button>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-slate-400">Entre ou crie uma conta para reservar este horário.</p>
          <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
            <Link href={`/login?next=${encodeURIComponent(p.returnTo)}`}>
              <Button type="button" className="w-full">Entrar</Button>
            </Link>
            <Link href={`/reservar/${p.slug}/cadastrar?next=${encodeURIComponent(p.returnTo)}`}>
              <Button type="button" variant="secondary" className="w-full">Criar conta</Button>
            </Link>
          </div>
        </div>
      )}
    </Card>
  )
}
