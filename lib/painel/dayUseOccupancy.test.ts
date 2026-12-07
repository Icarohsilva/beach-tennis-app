import { describe, it, expect } from 'vitest'
import { countOccupiedBySlot } from './dayUseOccupancy'

describe('countOccupiedBySlot', () => {
  const now = new Date('2026-12-03T12:00:00-03:00').getTime()

  it('conta reserva confirmada', () => {
    const result = countOccupiedBySlot(
      [{ slot_id: 'a', status: 'confirmed', hold_until: null }],
      now,
    )
    expect(result.get('a')).toBe(1)
  })

  it('conta pendente de pagamento só se o prazo ainda não venceu', () => {
    const result = countOccupiedBySlot(
      [
        { slot_id: 'a', status: 'pending_payment', hold_until: '2026-12-03T13:00:00-03:00' },
        { slot_id: 'b', status: 'pending_payment', hold_until: '2026-12-03T11:00:00-03:00' },
      ],
      now,
    )
    expect(result.get('a')).toBe(1)
    expect(result.has('b')).toBe(false)
  })

  it('não conta reserva cancelada', () => {
    const result = countOccupiedBySlot(
      [{ slot_id: 'a', status: 'cancelled', hold_until: null }],
      now,
    )
    expect(result.has('a')).toBe(false)
  })

  it('soma mais de uma reserva no mesmo slot', () => {
    const result = countOccupiedBySlot(
      [
        { slot_id: 'a', status: 'confirmed', hold_until: null },
        { slot_id: 'a', status: 'confirmed', hold_until: null },
      ],
      now,
    )
    expect(result.get('a')).toBe(2)
  })
})
