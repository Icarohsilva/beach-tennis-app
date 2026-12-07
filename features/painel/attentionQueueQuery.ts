import type { createAdminClient } from '@/lib/supabase/server'
import { buildAttentionSignals, totalAttentionCount, type AttentionSignal } from '@/lib/painel/attentionQueue'

type AdminClient = ReturnType<typeof createAdminClient>

export interface AttentionQueueData {
  signals: AttentionSignal[]
  total: number
}

/**
 * `input.trialsPending` vem de fora (o dashboard já busca `trial_bookings`
 * pendentes para os cards com Confirmar/Excluir) — não refaz a consulta aqui,
 * só soma no total.
 */
export async function getAttentionQueue(
  client: AdminClient,
  input: { orgId: string; trialsPending: number },
): Promise<AttentionQueueData> {
  const [
    { count: dayUseReceiptsToReview },
    { count: wellhubChecksToReview },
    { count: dayUseUnpaid },
  ] = await Promise.all([
    client.from('dayuse_bookings')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('status', 'pending_payment')
      .not('receipt_uploaded_at', 'is', null),
    client.from('checkins')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('validation', 'app')
      .eq('receipt_status', 'review'),
    client.from('payments')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', input.orgId)
      .eq('status', 'pending')
      .eq('gateway', 'on_site')
      .not('dayuse_booking_id', 'is', null),
  ])

  const counts = {
    trialsPending: input.trialsPending,
    dayUseReceiptsToReview: dayUseReceiptsToReview ?? 0,
    wellhubChecksToReview: wellhubChecksToReview ?? 0,
    dayUseUnpaid: dayUseUnpaid ?? 0,
  }
  return {
    signals: buildAttentionSignals(counts),
    total: totalAttentionCount(counts),
  }
}
