// app/(public)/reservar/[slug]/page.tsx
// Reserva pública de quadra: o link que a arena divulga. Ler a página não exige conta;
// reservar exige (conta do app, sem vínculo com a academia).
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'
import { addDaysStr, brtToday } from '@/lib/utils/gridSchedule'
import { parseSelection } from '@/lib/aluguel/reservarView'
import { resolveOrgBySlug } from '@/features/aluguel/quote'
import { expireStaleRentals } from '@/features/aluguel/expire'
import { getRentalHorizonDays, listRentableSpaces } from '@/features/aluguel/settingsQuery'
import { isArenaPublic, listBookerRentals } from '@/features/aluguel/queries'
import { ReservarFlow } from '@/features/aluguel/ReservarFlow'
import { MyRentalsList } from '@/features/aluguel/MyRentalsList'

interface PageProps {
  params: { slug: string }
  searchParams: Record<string, string | string[] | undefined>
}

export const metadata: Metadata = { title: 'Reservar quadra' }

export default async function ReservarPage({ params, searchParams }: PageProps) {
  const admin = createAdminClient()
  const org = await resolveOrgBySlug(admin, params.slug)
  if (!org || !(await isArenaPublic(admin, org.id)) || !(await hasCourtsAddon(org.id))) notFound()

  // A varredura devolve cupom e carteira de holds vencidos; falhar não pode derrubar a
  // página (a ocupação vencida já não conta em leitura nenhuma).
  try {
    await expireStaleRentals(admin, { orgId: org.id })
  } catch (e) {
    console.error('[reservar] expireStaleRentals falhou', { orgId: org.id, error: String(e) })
  }

  const [spaces, horizonDays, user] = await Promise.all([
    listRentableSpaces(admin, org.id),
    getRentalHorizonDays(admin, org.id),
    getAuthUser(),
  ])
  if (spaces.length === 0) notFound()

  const sports = Array.from(new Set(spaces.flatMap((s) => s.sports))).sort()
  const durations = Array.from(new Set(spaces.flatMap((s) => s.rental_durations))).sort((a, b) => a - b)
  if (durations.length === 0) notFound()

  const today = brtToday(new Date())
  const initial = parseSelection(searchParams, { today, durations, sports, lastDay: addDaysStr(today, horizonDays) })
  const rentals = user ? await listBookerRentals(admin, org.id, user.id) : []

  return (
    <>
      {rentals.length > 0 && (
        <div className="mx-auto max-w-xl px-4 pt-6">
          <MyRentalsList slug={org.slug} rentals={rentals} />
        </div>
      )}
      <ReservarFlow
        slug={org.slug}
        orgName={org.name}
        sports={sports}
        durations={durations}
        initial={initial}
        today={today}
        horizonDays={horizonDays}
        loggedIn={!!user}
      />
    </>
  )
}
