// app/(admin)/admin/aluguel/[id]/page.tsx
// Ficha de UM aluguel: cliente, valores, pagamento, comprovante e as ações da dona.
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { createAdminClient, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { RentalAdminActions } from '@/features/aluguel/RentalAdminActions'
import { expireStaleRentals } from '@/features/aluguel/expire'
import { getRentalForAdmin } from '@/features/aluguel/queries'
import { formatDate } from '@/lib/utils/dateHelpers'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { rentalStatusLabel } from '@/lib/aluguel/messages'
import { RefundQueueRow } from '../../financeiro/day-use/RefundQueueRow'

const METHOD: Record<string, string> = {
  free: 'Sem cobrança',
  wallet: 'Carteira',
  mercadopago: 'Mercado Pago',
  pix_manual: 'PIX com comprovante',
  on_site: 'Pagar na arena',
}
const PAID_METHOD: Record<string, string> = {
  dinheiro: 'dinheiro', pix: 'PIX', maquininha: 'maquininha', online: 'online', carteira: 'carteira',
}
const SOURCE: Record<string, string> = { student: 'Desconto de aluno', coupon: 'Cupom', admin: 'Desconto da arena' }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 xs:flex-row xs:items-baseline xs:justify-between xs:gap-3">
      <dt className="shrink-0 text-xs text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-white xs:text-right">{children}</dd>
    </div>
  )
}

export default async function AluguelFichaPage({ params }: { params: { id: string } }) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const ctx = await requireOwner()
  const admin = createAdminClient()
  try {
    await expireStaleRentals(admin, { orgId: ctx.organizationId })
  } catch (e) {
    console.error('[aluguel] varredura de holds falhou', String(e))
  }

  const r = await getRentalForAdmin(admin, ctx.organizationId, params.id)
  if (!r) notFound()

  const paidOnline = Math.max(0, r.total_cents - r.wallet_cents)
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="min-w-0">
        <Link href="/admin/aluguel" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
          <ChevronLeft className="h-4 w-4" /> Aluguel
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-white">{r.spaceName}</h1>
          <Badge variant={r.status === 'confirmed' ? 'success' : r.status === 'holding' ? 'warning' : 'default'}>
            {rentalStatusLabel(r)}
          </Badge>
        </div>
        <p className="text-sm text-slate-400 first-letter:uppercase">
          {formatDate(r.date, 'EEEE, dd/MM/yyyy')} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}
        </p>
      </div>

      <Card>
        <RentalAdminActions rental={r} spaceName={r.spaceName} hasRefund={!!r.refund} orgSlug={r.orgSlug} />
      </Card>

      <Card>
        <dl className="divide-y divide-white/[0.06]">
          <Row label="Cliente">{r.bookerName ?? r.customer_name}{r.bookerName ? '' : ' (balcão)'}</Row>
          <Row label="WhatsApp">{r.customer_phone ?? 'Não informado'}</Row>
          <Row label="Valor base">{formatBRL(r.base_cents)}</Row>
          {r.discount_cents > 0 && (
            <Row label={r.discount_source ? SOURCE[r.discount_source] : 'Desconto'}>
              − {formatBRL(r.discount_cents)}{r.discount_reason ? ` (${r.discount_reason})` : ''}
            </Row>
          )}
          {r.wallet_cents > 0 && <Row label="Pago com a carteira">{formatBRL(r.wallet_cents)}</Row>}
          <Row label="Total">{formatBRL(r.total_cents)}</Row>
          <Row label="Valor fora da carteira">{formatBRL(paidOnline)}</Row>
          <Row label="Forma de pagamento">{METHOD[r.payment_method] ?? r.payment_method}</Row>
          <Row label="Pagamento">
            {r.payment_status === 'paid'
              ? `Pago${r.paid_method ? ` (${PAID_METHOD[r.paid_method] ?? r.paid_method})` : ''}`
              : r.payment_status === 'pending' ? 'Pendente' : 'Sem cobrança'}
          </Row>
          {r.cancel_reason && <Row label="Motivo do cancelamento">{r.cancel_reason}</Row>}
        </dl>
      </Card>

      {r.receiptSignedUrl && (
        <Card>
          <p className="mb-2 text-sm font-semibold text-white">Comprovante do PIX</p>
          <a href={r.receiptSignedUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-400 hover:text-brand-300">
            Abrir comprovante
          </a>
        </Card>
      )}

      {r.refund && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Estorno</h2>
          <Card>
            <ul><RefundQueueRow refund={r.refund} courtLabel="" /></ul>
          </Card>
        </section>
      )}
    </div>
  )
}
