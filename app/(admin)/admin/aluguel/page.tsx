// app/(admin)/admin/aluguel/page.tsx
// Painel do aluguel de quadras: o que precisa de uma ação da dona (comprovantes e
// pagamentos na arena), o que vem aí e os estornos. Só dono/co-dono.
import Link from 'next/link'
import { createAdminClient, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { CourtsAddonLocked } from '@/features/aluguel/CourtsAddonLocked'
import { RentalAdminList } from '@/features/aluguel/RentalAdminList'
import { expireStaleRentals } from '@/features/aluguel/expire'
import { listOrgRentals } from '@/features/aluguel/queries'
import { getOrgRefunds } from '@/features/dayuse/refundQueries'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { formatDayUsePrice } from '@/lib/dayuse/dayUseKind'
import { RefundQueueRow } from '../financeiro/day-use/RefundQueueRow'

const UPCOMING_DAYS = 14
// A baixa pendente mais antiga que a dona ainda quer ver: três meses para trás.
const LOOKBACK_DAYS = 90

export default async function AluguelPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const ctx = await requireOwner()
  const orgId = ctx.organizationId
  const admin = createAdminClient()

  // A ocupação vencida já não conta em leitura nenhuma; varrer só devolve cupom e saldo.
  // Falhar aqui não pode derrubar a tela.
  try {
    await expireStaleRentals(admin, { orgId })
  } catch (e) {
    console.error('[aluguel] varredura de holds falhou', String(e))
  }

  const today = brtToday(new Date())
  const [addon, rentals, refunds] = await Promise.all([
    hasCourtsAddon(orgId),
    listOrgRentals(admin, orgId, { from: addDaysStr(today, -LOOKBACK_DAYS), to: addDaysStr(today, 120) }),
    getOrgRefunds(admin, orgId, { kind: 'rental' }),
  ])

  const nowMs = Date.now()
  const active = rentals.filter(
    (r) =>
      (r.status === 'confirmed' || r.status === 'holding') &&
      !(r.status === 'holding' && r.hold_until && new Date(r.hold_until).getTime() <= nowMs),
  )
  const receipts = active.filter((r) => r.status === 'holding' && r.payment_method === 'pix_manual' && r.receipt_uploaded_at)
  const toReceive = active.filter((r) => r.payment_status === 'pending' && r.payment_method === 'on_site')
  const upcomingEnd = addDaysStr(today, UPCOMING_DAYS)
  const upcoming = active.filter((r) => r.date >= today && r.date <= upcomingEnd)

  const aPagar = refunds.filter((r) => r.status === 'pendente')
  const aguardando = refunds.filter((r) => r.status === 'pago')
  const encerrados = refunds.filter((r) => r.status === 'confirmado' || r.status === 'creditado')
  const totalDevido = aPagar.reduce((sum, r) => sum + r.amount_cents, 0)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 xs:flex-row xs:items-start xs:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white">Aluguel de quadras</h1>
          <p className="text-sm text-slate-400">Reservas, pagamentos e estornos do aluguel avulso.</p>
        </div>
        {addon && (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/admin/aluguel/precos"><Button size="sm" variant="secondary">Preços</Button></Link>
            <Link href="/admin/aluguel/cupons"><Button size="sm" variant="secondary">Cupons</Button></Link>
          </div>
        )}
      </div>

      {!addon && <CourtsAddonLocked />}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Comprovantes para conferir</h2>
        <Card>
          <RentalAdminList items={receipts} empty="Nenhum comprovante aguardando conferência." />
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">A receber na arena</h2>
        <Card>
          <RentalAdminList items={toReceive} empty="Nada a receber na arena." />
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
          Próximos aluguéis ({UPCOMING_DAYS} dias)
        </h2>
        <Card>
          <RentalAdminList items={upcoming} empty="Nenhum aluguel nos próximos dias." />
        </Card>
      </section>

      <section>
        <div className="mb-2 flex flex-col gap-1 xs:flex-row xs:items-baseline xs:justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Estornos a pagar</h2>
          <p className="shrink-0 text-xs text-slate-400">
            {aPagar.length > 0 ? `${formatDayUsePrice(totalDevido)} a devolver` : 'Nada a devolver'}
          </p>
        </div>
        <Card>
          {aPagar.length === 0 ? (
            <p className="text-sm text-slate-400">Cancelamento de aluguel pago entra aqui automaticamente.</p>
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {aPagar.map((r) => <RefundQueueRow key={r.id} refund={r} courtLabel="" />)}
            </ul>
          )}
        </Card>
      </section>

      {aguardando.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Aguardando confirmação do cliente</h2>
          <Card>
            <ul className="divide-y divide-white/[0.06]">
              {aguardando.map((r) => <RefundQueueRow key={r.id} refund={r} courtLabel="" />)}
            </ul>
          </Card>
        </section>
      )}

      {encerrados.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">Encerrados</h2>
          <Card>
            <ul className="divide-y divide-white/[0.06]">
              {encerrados.slice(0, 20).map((r) => <RefundQueueRow key={r.id} refund={r} courtLabel="" />)}
            </ul>
          </Card>
        </section>
      )}
    </div>
  )
}
