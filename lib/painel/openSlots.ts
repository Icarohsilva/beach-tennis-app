// Quantas vagas de day use sobram hoje, pra oferecer "compartilhar o link".
// Puro: quem chama já trouxe capacidade e ocupação de cada slot.

export interface SlotOccupancy {
  slotId: string
  capacity: number
  occupied: number
}

export function totalFreeSpots(slots: SlotOccupancy[]): number {
  return slots.reduce((sum, slot) => sum + Math.max(0, slot.capacity - slot.occupied), 0)
}
