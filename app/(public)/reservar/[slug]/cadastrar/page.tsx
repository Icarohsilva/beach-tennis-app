// app/(public)/reservar/[slug]/cadastrar/page.tsx
// Conta rápida para reservar quadra. Mesma decisão do day use: conta do APLICATIVO, sem
// `org_invite_code`, portanto sem vínculo (membership) com a arena.
import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/server'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'
import { resolveOrgBySlug } from '@/features/aluguel/quote'
import { isArenaPublic } from '@/features/aluguel/queries'
import { AppOnlySignupForm } from '@/components/auth/AppOnlySignupForm'
import { safeNext } from '@/lib/utils/safeNext'

interface PageProps {
  params: { slug: string }
  searchParams: { next?: string | string[] }
}

export default async function ReservarCadastroPage({ params, searchParams }: PageProps) {
  const admin = createAdminClient()
  const org = await resolveOrgBySlug(admin, params.slug)
  if (!org || !(await isArenaPublic(admin, org.id)) || !(await hasCourtsAddon(org.id))) notFound()
  const raw = Array.isArray(searchParams.next) ? searchParams.next[0] : searchParams.next
  const next = safeNext(raw, `/reservar/${org.slug}`)
  return <AppOnlySignupForm next={next} subtitle={`Reserva de quadra na ${org.name}`} />
}
