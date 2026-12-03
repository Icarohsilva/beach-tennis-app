// features/painel/dayUseTodayQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import type { TimelineSession } from './DayTimeline'

type AdminClient = ReturnType<typeof createAdminClient>

export async function getDayUseTimelineToday(
  client: AdminClient,
  input: { orgId: string; today: string },
): Promise<TimelineSession[]> {
  const { data: slotsRaw } = await client
    .from('dayuse_slots')
    .select('id, court, start_time, end_time, capacity')
    .eq('organization_id', input.orgId)
    .eq('date', input.today)
    .eq('is_active', true)
  const slots = (slotsRaw ?? []) as {
    id: string
    court: number
    start_time: string
    end_time: string
    capacity: number
  }[]
  if (slots.length === 0) return []

  const slotIds = slots.map((s) => s.id)
  const { data: bookingsRaw } = await client
    .from('dayuse_bookings')
    .select('slot_id, status, hold_until')
    .in('slot_id', slotIds)

  const now = Date.now()
  const bookedBySlot = new Map<string, number>()
  for (const b of (bookingsRaw ?? []) as { slot_id: string; status: string; hold_until: string | null }[]) {
    const holdValid = b.hold_until ? new Date(b.hold_until).getTime() > now : false
    if (b.status === 'confirmed' || (b.status === 'pending_payment' && holdValid)) {
      bookedBySlot.set(b.slot_id, (bookedBySlot.get(b.slot_id) ?? 0) + 1)
    }
  }

  return slots.map((s) => ({
    id: s.id,
    className: `Day use · Quadra ${s.court}`,
    start: s.start_time,
    end: s.end_time,
    booked: bookedBySlot.get(s.id) ?? 0,
    capacity: s.capacity,
    kids: false,
    kind: 'day_use' as const,
    href: `/admin/grade/dayuse/${s.id}`,
  }))
}
