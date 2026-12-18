import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createAdminClient, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'
import { CollapsibleCard } from '@/components/ui/CollapsibleCard'
import { CourtsAddonLocked } from '@/features/aluguel/CourtsAddonLocked'
import { SpaceRentalForm } from '@/features/aluguel/SpaceRentalForm'
import { RentalOrgSettingsForm } from '@/features/aluguel/RentalOrgSettingsForm'
import { getRentalOrgSettings, listCourtSpacesWithBands } from '@/features/aluguel/settingsQuery'

export default async function PrecosAluguelPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const ctx = await requireOwner()

  const back = (
    <Link href="/admin/aluguel" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white">
      <ChevronLeft className="h-4 w-4" /> Aluguel
    </Link>
  )

  if (!(await hasCourtsAddon(ctx.organizationId))) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {back}
        <CourtsAddonLocked />
      </div>
    )
  }

  const admin = createAdminClient()
  const [spaces, org] = await Promise.all([
    listCourtSpacesWithBands(admin, ctx.organizationId),
    getRentalOrgSettings(admin, ctx.organizationId),
  ])
  const canCharge = !!org.mpToken || !!org.pixKey
  const needsSetup = !canCharge && spaces.some((s) => s.rental_payment_timing === 'on_booking')

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="min-w-0">
        {back}
        <h1 className="text-2xl font-bold text-white">Preços do aluguel</h1>
        <p className="text-sm text-slate-400">
          Abra cada quadra para reserva, defina as durações e o preço por hora em cada faixa de horário.
        </p>
      </div>

      {needsSetup && (
        <p role="alert" className="rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 text-sm text-yellow-200">
          Sem forma de receber online, as reservas ficam para pagar na arena. Configure em{' '}
          <Link href="/admin/financeiro" className="underline">Financeiro</Link>.
        </p>
      )}

      <CollapsibleCard title="Na arena toda" subtitle="Desconto de aluno e antecedência da reserva">
        <RentalOrgSettingsForm studentDiscountPct={org.studentDiscountPct} horizonDays={org.horizonDays} />
      </CollapsibleCard>

      {spaces.length === 0 ? (
        <p className="text-sm text-slate-400">
          Nenhuma quadra ativa. Cadastre em{' '}
          <Link href="/admin/agenda/espacos" className="underline">Espaços</Link>.
        </p>
      ) : (
        spaces.map((s) => (
          <CollapsibleCard
            key={s.id}
            title={s.name}
            meta={s.rental_enabled ? 'Aberta' : 'Fechada'}
            subtitle={s.bands.length === 0 ? 'Sem preço cadastrado' : `${s.bands.length} faixa(s) de preço`}
          >
            <SpaceRentalForm space={s} bands={s.bands} />
          </CollapsibleCard>
        ))
      )}
    </div>
  )
}
