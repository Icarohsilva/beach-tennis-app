import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LivePlan } from './LivePlan'
import type { AgendaBlock } from '@/lib/espacos/agendaLayout'

const aluguel: AgendaBlock = {
  id: 'o1', spaceNumber: 1, start: '19:00', end: '21:00', kind: 'aluguel', source: 'rental', sourceId: 'r1',
  title: 'Carlos', detail: 'Confirmada', href: '/admin/aluguel/r1', forced: false, forcedReason: null, draggable: false,
}

beforeEach(() => {
  vi.useFakeTimers()
  // 20:10 em Brasília (UTC-3) no dia da agenda.
  vi.setSystemTime(new Date('2026-12-14T23:10:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('LivePlan', () => {
  it('relógio dentro de um aluguel: "Aluguel · até 21:00"', () => {
    render(<LivePlan spaces={[{ number: 1, name: 'Quadra 1' }]} blocks={[aluguel]} range={['17:00', '22:00']} date="2026-12-14" />)
    expect(screen.getByText('Aluguel · até 21:00')).toBeTruthy()
    expect(screen.getByText('Carlos')).toBeTruthy()
  })

  it('espaço alugado não tem a cor do livre', () => {
    const { container } = render(
      <LivePlan spaces={[{ number: 1, name: 'Quadra 1' }, { number: 2, name: 'Quadra 2' }]} blocks={[aluguel]} range={['17:00', '22:00']} date="2026-12-14" />,
    )
    const rented = container.querySelector('[data-space="1"]')!.className
    const free = container.querySelector('[data-space="2"]')!.className
    expect(rented).not.toContain('emerald')
    expect(free).toContain('emerald')
  })
})
