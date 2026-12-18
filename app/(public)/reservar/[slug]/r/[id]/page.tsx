// app/(public)/reservar/[slug]/r/[id]/page.tsx
// A reserva de quem alugou: pagar, mandar comprovante, cancelar e acompanhar o estorno.
// É para onde o Mercado Pago devolve o cliente (`back_urls`). NÃO exige o adicional de
// quadras ativo: reserva já feita é honrada mesmo se a arena desligou o recurso depois.
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { getRefundWindowHours } from '@/features/dayuse/refunds'
import { expireStaleRentals } from '@/features/aluguel/expire'
import { getRentalForBooker } from '@/features/aluguel/queries'
import { RentalStatusCard } from '@/features/aluguel/RentalStatusCard'

interface PageProps {
  params: { slug: string; id: string }
}

export const metadata: Metadata = { title: 'Sua reserva' }
export const dynamic = 'force-dynamic'

export default async function ReservaPage({ params }: PageProps) {
  const user = await getAuthUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/reservar/${params.slug}/r/${params.id}`)}`)

  const admin = createAdminClient()
  const first = await getRentalForBooker(admin, params.id, user.id)
  if (!first || first.orgSlug !== params.slug) notFound()

  // Derruba o hold vencido (cupom e carteira voltam) antes de mostrar o estado. Falhar
  // não derruba a página: a ocupação vencida já não conta em leitura nenhuma.
  let rental = first
  try {
    await expireStaleRentals(admin, { orgId: first.organization_id })
    rental = (await getRentalForBooker(admin, params.id, user.id)) ?? first
  } catch (e) {
    console.error('[reservar] expireStaleRentals falhou', { orgId: first.organization_id, error: String(e) })
  }

  const windowHours = await getRefundWindowHours(admin, rental.organization_id)

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-6">
      <Link href={`/reservar/${rental.orgSlug}`} className="text-sm text-slate-400 hover:text-white">
        ← Voltar para reservas
      </Link>
      <RentalStatusCard rental={rental} windowHours={windowHours} nowIso={new Date().toISOString()} />
    </main>
  )
}
