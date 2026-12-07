import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

export interface TeacherOption {
  id: string
  fullName: string
}

export async function getTeacherOptions(
  client: AdminClient,
  input: { orgId: string; ownerId: string | null },
): Promise<TeacherOption[]> {
  const { data } = await client
    .from('memberships')
    .select('user_id, profiles:profiles!memberships_user_id_fkey!inner(full_name)')
    .eq('organization_id', input.orgId)
    .eq('role', 'admin')

  type Row = {
    user_id: string
    profiles: { full_name: string } | { full_name: string }[] | null
  }
  return ((data ?? []) as unknown as Row[])
    .map((m) => {
      const prof = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
      return { id: m.user_id, fullName: prof?.full_name ?? '' }
    })
    .filter((p) => p.id !== input.ownerId)
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'))
}
