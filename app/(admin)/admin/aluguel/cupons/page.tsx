import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createAdminClient, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'
import { CourtsAddonLocked } from '@/features/aluguel/CourtsAddonLocked'
import { CouponsPanel } from '@/features/aluguel/CouponsPanel'
import { listRentalCoupons } from '@/features/aluguel/settingsQuery'

export default async function CuponsAluguelPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const ctx = await requireOwner()
  const locked = !(await hasCourtsAddon(ctx.organizationId))
  const coupons = locked ? [] : await listRentalCoupons(createAdminClient(), ctx.organizationId)

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="min-w-0">
        <Link href="/admin/aluguel" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
          <ChevronLeft className="h-4 w-4" /> Aluguel
        </Link>
        <h1 className="text-2xl font-bold text-white">Cupons de desconto</h1>
        <p className="text-sm text-slate-400">
          O desconto não acumula: vale o maior entre aluno com plano e cupom.
        </p>
      </div>
      {locked ? <CourtsAddonLocked /> : <CouponsPanel coupons={coupons} />}
    </div>
  )
}
