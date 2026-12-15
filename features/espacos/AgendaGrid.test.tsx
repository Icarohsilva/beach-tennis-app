import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }))
vi.mock('./agendaActions', () => ({ moveSessionOnAgenda: vi.fn() }))

import { AgendaGrid } from './AgendaGrid'
import type { AgendaBlock } from '@/lib/espacos/agendaLayout'

const spaces = [
  { number: 1, name: 'Quadra 1', tappable: true },
  { number: 2, name: 'Quadra 2', tappable: true },
  { number: 7, name: 'Espaço 7' }, // coluna sintética (legacy-7): nunca tappable
]
const aluguel: AgendaBlock = {
  id: 'o1', spaceNumber: 1, start: '19:00', end: '20:00', kind: 'aluguel', source: 'rental', sourceId: 'r1',
  title: 'Carlos', detail: 'Pagar na arena', href: '/admin/aluguel/r1', forced: false, forcedReason: null, draggable: false,
}
const range: [string, string] = ['17:00', '22:00']

beforeEach(() => vi.clearAllMocks())

describe('AgendaGrid onEmptyTap', () => {
  it('tocar na célula vazia das 19:00 do espaço 2 chama (2, "19:00")', () => {
    const onEmptyTap = vi.fn()
    render(<AgendaGrid spaces={spaces} blocks={[aluguel]} range={range} canDrag onEmptyTap={onEmptyTap} />)
    fireEvent.click(screen.getByLabelText('Novo aluguel no Quadra 2 às 19:00'))
    expect(onEmptyTap).toHaveBeenCalledWith(2, '19:00')
  })

  it('não há célula sob um bloco; tocar no bloco abre o href e não chama', () => {
    const onEmptyTap = vi.fn()
    render(<AgendaGrid spaces={spaces} blocks={[aluguel]} range={range} canDrag onEmptyTap={onEmptyTap} />)
    expect(screen.queryByLabelText('Novo aluguel no Quadra 1 às 19:00')).toBeNull()
    expect(screen.queryByLabelText('Novo aluguel no Quadra 1 às 19:30')).toBeNull()
    expect(screen.getByLabelText('Novo aluguel no Quadra 1 às 20:00')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/19:00 às 20:00, Quadra 1, Carlos/))
    expect(push).toHaveBeenCalledWith('/admin/aluguel/r1')
    expect(onEmptyTap).not.toHaveBeenCalled()
  })

  it('sem a prop não existe célula clicável', () => {
    render(<AgendaGrid spaces={spaces} blocks={[aluguel]} range={range} canDrag />)
    expect(screen.queryByLabelText(/Novo aluguel no/)).toBeNull()
  })

  it('coluna sintética (legacy-N) nunca chama', () => {
    render(<AgendaGrid spaces={spaces} blocks={[]} range={range} canDrag onEmptyTap={vi.fn()} />)
    expect(screen.queryByLabelText(/Novo aluguel no Espaço 7/)).toBeNull()
    expect(screen.getAllByLabelText(/Novo aluguel no Quadra 1/).length).toBe(10)
  })
})
