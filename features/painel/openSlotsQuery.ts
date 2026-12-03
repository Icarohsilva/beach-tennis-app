import type { createAdminClient } from '@/lib/supabase/server'
import { totalFreeSpots, type SlotOccupancy } from '@/lib/painel/openSlots'
import { buildWhatsAppShareUrl } from '@/lib/utils/whatsappLink'

type AdminClient = ReturnType<typeof createAdminClient>

export interface OpenSlotsData {
  freeSpots: number
  shareUrl: string
}

/**
 * `null` quando não há o que oferecer: sem slot ativo hoje (academia não usa
 * day use, ou não tem nada marcado hoje) ou sem vaga livre nenhuma. Não
 * precisa checar nenhuma flag de `system_settings` à parte — se não há slot,
 * não há o que compartilhar, ponto.
 */
export async function getOpenSlotsToday(
  client: AdminClient,
  input: { orgId: string; today: string },
): Promise<OpenSlotsData | null> {
  const { data: slotsRaw } = await client
    .from('dayuse_slots')
    .select('id, capacity, page_id')
    .eq('organization_id', input.orgId)
    .eq('date', input.today)
    .eq('is_active', true)
  const slots = (slotsRaw ?? []) as { id: string; capacity: number; page_id: string | null }[]
  if (slots.length === 0) return null

  const slotIds = slots.map((s) => s.id)
  const { data: bookingsRaw } = await client
    .from('dayuse_bookings')
    .select('slot_id, status, hold_until')
    .in('slot_id', slotIds)

  const now = Date.now()
  const occupiedBySlot = new Map<string, number>()
  for (const b of (bookingsRaw ?? []) as { slot_id: string; status: string; hold_until: string | null }[]) {
    const holdValid = b.hold_until ? new Date(b.hold_until).getTime() > now : false
    if (b.status === 'confirmed' || (b.status === 'pending_payment' && holdValid)) {
      occupiedBySlot.set(b.slot_id, (occupiedBySlot.get(b.slot_id) ?? 0) + 1)
    }
  }

  const occupancy: SlotOccupancy[] = slots.map((s) => ({
    slotId: s.id,
    capacity: s.capacity,
    occupied: occupiedBySlot.get(s.id) ?? 0,
  }))
  const freeSpots = totalFreeSpots(occupancy)
  if (freeSpots === 0) return null

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://arenahub.website'
  const pageId = slots.find((s) => s.page_id)?.page_id ?? null

  let link = `${baseUrl}/d/${slots[0].id}`
  if (pageId) {
    const { data: page } = await client
      .from('dayuse_pages')
      .select('slug')
      .eq('id', pageId)
      .maybeSingle()
    if (page) link = `${baseUrl}/dayuse/${page.slug}`
  }

  const message = `Tem ${freeSpots} ${freeSpots === 1 ? 'vaga livre' : 'vagas livres'} de day use hoje! Reserve: ${link}`
  return { freeSpots, shareUrl: buildWhatsAppShareUrl(message) }
}
