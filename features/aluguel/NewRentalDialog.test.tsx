import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('./adminActions', () => ({ createCounterRental: vi.fn() }))

import { NewRentalDialog } from './NewRentalDialog'
import type { SpaceWithBands } from './settingsQuery'

const space = (over: Partial<SpaceWithBands> = {}): SpaceWithBands => ({
  id: 's2', organization_id: 'o1', number: 2, kind: 'court', name: 'Quadra 2', sports: [], covered: false,
  lighting: false, capacity_people: null, opening_hours: {}, photo_url: null, photo_360_url: null,
  sort_order: 1, is_active: true, created_at: '', rental_enabled: true, rental_durations: [60, 90, 120],
  rental_step_minutes: 30, rental_payment_timing: 'on_site',
  bands: [{ dayOfWeek: 1, start: '08:00', end: '23:00', pricePerHourCents: 12000 }],
  ...over,
})

// 2026-12-14 é segunda-feira.
const show = (spaces = [space()], onCreate = vi.fn().mockResolvedValue({ rentalId: 'r1' })) => {
  const onClose = vi.fn()
  render(<NewRentalDialog open spaceNumber={2} spaces={spaces} date="2026-12-14" start="19:00" onClose={onClose} onCreate={onCreate} />)
  return { onCreate, onClose }
}

beforeEach(() => vi.clearAllMocks())

describe('NewRentalDialog', () => {
  it('90 min a R$ 120/h com 10% de desconto mostra Total R$ 162,00', () => {
    show()
    fireEvent.change(screen.getByLabelText('Duração'), { target: { value: '90' } })
    expect(screen.getByTestId('rental-total').textContent).toBe('Total R$ 180,00')
    fireEvent.click(screen.getByLabelText('Dar um desconto'))
    fireEvent.change(screen.getByLabelText('Quantos %'), { target: { value: '10' } })
    expect(screen.getByText('Total R$ 162,00')).toBeTruthy()
  })

  it('o botão fica desabilitado sem nome', () => {
    show()
    const btn = screen.getByRole('button', { name: 'Criar aluguel' })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
    expect((btn as HTMLButtonElement).disabled).toBe(false)
  })

  it('desconto exige motivo para salvar', () => {
    show()
    fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
    fireEvent.click(screen.getByLabelText('Dar um desconto'))
    fireEvent.change(screen.getByLabelText('Quantos %'), { target: { value: '10' } })
    expect((screen.getByRole('button', { name: 'Criar aluguel' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Motivo do desconto'), { target: { value: 'Amigo' } })
    expect((screen.getByRole('button', { name: 'Criar aluguel' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('sem faixa cobrindo o horário pede o valor; com faixa não pede', () => {
    show([space({ bands: [] })])
    expect(screen.getByLabelText('Valor do aluguel (R$)')).toBeTruthy()
    expect(screen.getByTestId('rental-total').textContent).toBe('Total R$ --')
    fireEvent.change(screen.getByLabelText('Valor do aluguel (R$)'), { target: { value: '90' } })
    expect(screen.getByTestId('rental-total').textContent).toBe('Total R$ 90,00')
  })

  it('espaço que não aluga online oferece 60/90/120', () => {
    show([space({ rental_enabled: false, rental_durations: [30] })])
    const opts = Array.from((screen.getByLabelText('Duração') as HTMLSelectElement).options).map((o) => o.value)
    expect(opts).toEqual(['60', '90', '120'])
  })

  it('foco inicial no nome, rótulo do espaço ligado ao select e Escape fecha', () => {
    const { onClose } = show()
    expect(document.activeElement).toBe(screen.getByLabelText('Nome do cliente'))
    expect(screen.getByLabelText('Espaço').tagName).toBe('SELECT')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('salva com o que foi digitado e fecha', async () => {
    const { onCreate, onClose } = show()
    fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
    fireEvent.change(screen.getByLabelText('Pagamento'), { target: { value: 'pix' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar aluguel' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({
      spaceId: 's2', date: '2026-12-14', start: '19:00', durationMin: 60, customerName: 'Carlos',
      paid: { method: 'pix' }, discount: null, manualBaseCents: null,
    }))
  })

  it('mostra o erro do servidor e não fecha', async () => {
    const { onClose } = show([space()], vi.fn().mockResolvedValue({ error: 'Esse horário acabou de ser reservado. Escolha outro.' }))
    fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar aluguel' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/acabou de ser reservado/))
    expect(onClose).not.toHaveBeenCalled()
  })
})
