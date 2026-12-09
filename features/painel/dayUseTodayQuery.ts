// features/painel/dayUseTodayQuery.ts
import type { createAdminClient } from '@/lib/supabase/server'
import type { TimelineSession } from './DayTimeline'
import { getSpaceNames } from '@/features/espacos/queries'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import { countOccupiedBySlot } from '@/lib/painel/dayUseOccupancy'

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

  const bookedBySlot = countOccupiedBySlot(bookingsRaw ?? [])
  const spaceNames = await getSpaceNames(client, input.orgId)

  return slots.map((s) => ({
    id: s.id,
    className: `Day use · ${spaceLabel(spaceNames, s.court)}`,
    start: s.start_time,
    end: s.end_time,
    booked: bookedBySlot.get(s.id) ?? 0,
    capacity: s.capacity,
    kids: false,
    kind: 'day_use' as const,
    href: `/admin/grade/dayuse/${s.id}`,
  }))
}
