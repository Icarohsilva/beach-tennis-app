import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

// Os dois pesam server actions e têm cobertura própria; aqui se prova qual vista aparece.
vi.mock('@/features/home/ArenaWeek', () => ({ ArenaWeek: () => <div data-testid="semana" /> }))
vi.mock('@/features/home/ArenaCalendar', () => ({ ArenaCalendar: () => <div data-testid="mes" /> }))

import { AgendaView } from './AgendaView'

const base = {
  todayISO: '2026-12-16',
  sessions: [],
  weekEvents: [],
  weekHolidays: {},
  monthEvents: [],
  currentMonth: '2026-12',
  orgHolidays: [],
  hub: [],
}
const evento = { id: 'e1' } as never
const aula = { id: 's1' } as never

describe('AgendaView', () => {
  it('abre em Semana, com título e abas', () => {
    render(<AgendaView {...base} sessions={[aula]} monthEvents={[evento]} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Agenda' })).toBeInTheDocument()
    expect(screen.getByRole('tablist')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Semana' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Mês' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByTestId('semana')).toBeInTheDocument()
    expect(screen.queryByTestId('mes')).toBeNull()
  })

  it('Mês troca a vista e volta', () => {
    render(<AgendaView {...base} sessions={[aula]} monthEvents={[evento]} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Mês' }))
    expect(screen.getByTestId('mes')).toBeInTheDocument()
    expect(screen.queryByTestId('semana')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Mês' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Semana' }))
    expect(screen.getByTestId('semana')).toBeInTheDocument()
  })

  it('vistas vazias mostram o vazio de cada uma', () => {
    render(<AgendaView {...base} />)
    expect(screen.getByText('Nada marcado nesta semana')).toBeInTheDocument()
    expect(screen.queryByTestId('semana')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Mês' }))
    expect(screen.getByText('Nada marcado neste mês')).toBeInTheDocument()
  })
})
