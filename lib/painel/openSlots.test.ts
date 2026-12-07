import { describe, it, expect } from 'vitest'
import { totalFreeSpots } from './openSlots'

describe('totalFreeSpots', () => {
  it('é zero sem nenhum slot', () => {
    expect(totalFreeSpots([])).toBe(0)
  })

  it('soma a capacidade livre de cada slot', () => {
    const slots = [
      { slotId: 'a', capacity: 8, occupied: 3 },
      { slotId: 'b', capacity: 4, occupied: 4 },
      { slotId: 'c', capacity: 6, occupied: 0 },
    ]
    expect(totalFreeSpots(slots)).toBe(5 + 0 + 6)
  })

  it('nunca soma negativo mesmo se ocupado passar da capacidade', () => {
    const slots = [{ slotId: 'a', capacity: 4, occupied: 6 }]
    expect(totalFreeSpots(slots)).toBe(0)
  })
})
