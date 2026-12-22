// features/checkin/partnerPageQueries.ts
// Leituras da página Parceiros (/admin/wellhub) que não são por aluno: a situação
// da integração do parceiro e a fila "Check-ins sem aluno".
import type { createAdminClient } from '@/lib/supabase/server'
import { partnerMemberName } from '@/lib/checkin/partnerMemberName'
import type { CheckinPartner } from '@/types'

type AdminClient = ReturnType<typeof createAdminClient>

export interface PartnerIntegrationStatus {
  connected: boolean
  environment: 'sandbox' | 'production' | null
  /** Instante do check-in mais recente recebido do parceiro, casado ou não. */
  lastCheckinAt: string | null
}

export interface UnmatchedCheckin {
  id: string
  checkinDate: string
  memberId: string
  memberName: string | null
  validated: boolean
}

export async function getPartnerIntegrationStatus(
  client: AdminClient,
  orgId: string,
  partner: CheckinPartner,
): Promise<PartnerIntegrationStatus> {
  const [{ data: integ }, { data: lastChk }, { data: lastPend }] = await Promise.all([
    client
      .from('org_integrations')
      .select('status, environment')
      .eq('organization_id', orgId)
      .eq('partner', partner)
      .maybeSingle(),
    client
      .from('checkins')
      .select('created_at')
      .eq('organization_id', orgId)
      .eq('partner', partner)
      .eq('validation', partner)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    client
      .from('pending_checkins')
      .select('created_at')
      .eq('organization_id', orgId)
      .eq('partner', partner)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const row = integ as { status: string; environment: 'sandbox' | 'production' | null } | null
  const times = [lastChk, lastPend]
    .map((r) => (r as { created_at: string } | null)?.created_at)
    .filter((t): t is string => !!t)
    .sort()
  return {
    connected: row?.status === 'connected',
    environment: row?.environment ?? null,
    lastCheckinAt: times.length ? times[times.length - 1] : null,
  }
}

export async function getUnmatchedCheckins(
  client: AdminClient,
  orgId: string,
  partner: CheckinPartner,
): Promise<{ rows: UnmatchedCheckin[]; students: { id: string; full_name: string }[] }> {
  const [{ data: pendRaw }, { data: studentsRaw }] = await Promise.all([
    client
      .from('pending_checkins')
      .select('id, partner_member_id, checkin_date, payload, partner_validated')
      .eq('organization_id', orgId)
      .eq('partner', partner)
      .eq('resolved', false)
      .order('created_at', { ascending: false }),
    client
      .from('memberships')
      .select('user_id, profiles:profiles!memberships_user_id_fkey!inner(full_name)')
      .eq('organization_id', orgId)
      .eq('role', 'student')
      .is('archived_at', null),
  ])

  const rows = ((pendRaw ?? []) as {
    id: string
    partner_member_id: string
    checkin_date: string
    payload: unknown
    partner_validated: boolean
  }[]).map((p) => ({
    id: p.id,
    checkinDate: p.checkin_date,
    memberId: p.partner_member_id,
    memberName: partnerMemberName(p.payload, partner),
    validated: p.partner_validated,
  }))

  const students = ((studentsRaw ?? []) as unknown as {
    user_id: string
    profiles: { full_name: string } | { full_name: string }[] | null
  }[])
    .map((m) => {
      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles
      return { id: m.user_id, full_name: p?.full_name ?? '' }
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'))

  return { rows, students }
}
