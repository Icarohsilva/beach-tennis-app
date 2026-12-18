// features/aluguel/owners.ts
// Quem recebe os avisos do aluguel: a dona e os co-donos (o painel do aluguel é só deles;
// o professor vê a agenda, mas não mexe em aluguel).
//
// Sem 'use server': tudo exportado de um arquivo 'use server' vira endpoint público.
import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

export async function rentalOwnerIds(admin: AdminClient, orgId: string): Promise<string[]> {
  const [{ data: org }, { data: coOwners }] = await Promise.all([
    admin.from('organizations').select('owner_id').eq('id', orgId).maybeSingle(),
    admin.from('memberships').select('user_id')
      .eq('organization_id', orgId).eq('is_co_owner', true).is('archived_at', null),
  ])
  const ids = new Set<string>()
  const owner = (org as { owner_id?: string | null } | null)?.owner_id
  if (owner) ids.add(owner)
  for (const m of (coOwners ?? []) as { user_id: string }[]) ids.add(m.user_id)
  return Array.from(ids)
}
