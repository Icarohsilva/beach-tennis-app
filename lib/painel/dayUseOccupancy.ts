// Quantas reservas de day use contam como "ocupando" cada slot agora. Puro:
// quem chama já trouxe as linhas de dayuse_bookings (slot_id/status/hold_until).
// Regra única pra não as duas telas que usam isso divergirem se ela mudar:
// confirmada sempre conta; pendente de pagamento só conta enquanto o prazo de
// retenção (hold_until) ainda não venceu.

export interface DayUseBookingRow {
  slot_id: string
  status: string
  hold_until: string | null
}

export function countOccupiedBySlot(
  bookings: DayUseBookingRow[],
  now: number = Date.now(),
): Map<string, number> {
  const occupiedBySlot = new Map<string, number>()
  for (const b of bookings) {
    const holdValid = b.hold_until ? new Date(b.hold_until).getTime() > now : false
    if (b.status === 'confirmed' || (b.status === 'pending_payment' && holdValid)) {
      occupiedBySlot.set(b.slot_id, (occupiedBySlot.get(b.slot_id) ?? 0) + 1)
    }
  }
  return occupiedBySlot
}
