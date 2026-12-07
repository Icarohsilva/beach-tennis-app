import type { createAdminClient } from '@/lib/supabase/server'
import { buildSetupChecklist, isSetupComplete, type SetupChecklistItem } from '@/lib/painel/setupChecklist'

type AdminClient = ReturnType<typeof createAdminClient>

export interface SetupChecklistData {
  items: SetupChecklistItem[]
  complete: boolean
}

export async function getSetupChecklist(
  client: AdminClient,
  orgId: string,
): Promise<SetupChecklistData> {
  const [
    { count: activeClasses },
    { count: sessionsGenerated },
    { count: activeStudents },
    { count: billingOptions },
  ] = await Promise.all([
    client.from('classes').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('is_active', true),
    client.from('class_sessions').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId),
    client.from('memberships').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('role', 'student').is('archived_at', null),
    client.from('plan_billing_options').select('id', { count: 'exact', head: true })
      .eq('organization_id', orgId).eq('is_enabled', true),
  ])

  const items = buildSetupChecklist({
    activeClasses: activeClasses ?? 0,
    sessionsGenerated: sessionsGenerated ?? 0,
    activeStudents: activeStudents ?? 0,
    billingOptions: billingOptions ?? 0,
  })
  return { items, complete: isSetupComplete(items) }
}
