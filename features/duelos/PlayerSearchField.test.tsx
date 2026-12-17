// A busca só consulta com 3+ caracteres e o cartão nunca mostra dado privado.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react'

vi.mock('@/features/duelos/duelActions', () => ({ searchPlayers: vi.fn() }))

import { PlayerSearchField } from './PlayerSearchField'
import { searchPlayers } from '@/features/duelos/duelActions'

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

const type = (v: string) => fireEvent.change(screen.getByLabelText(/buscar jogador/i), { target: { value: v } })

describe('PlayerSearchField', () => {
  it('menos de 3 caracteres não busca', async () => {
    render(<PlayerSearchField sport="padel" onPick={vi.fn()} />)
    type('an')
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(searchPlayers).not.toHaveBeenCalled()
  })

  it('busca com espera e mostra só os campos públicos; escolher devolve o cartão', async () => {
    const card = {
      id: 'p1',
      name: 'Ana Souza',
      avatarUrl: null,
      city: 'Recife',
      sports: ['padel'],
      arenas: ['Arena Sul'],
      rank: { position: 4, points: 36 },
      // dado que nunca deveria vir, para provar que a tela não o imprime
      phone: '81999998888',
      email: 'ana@x.com',
    }
    vi.mocked(searchPlayers).mockResolvedValue({ players: [card] })
    const onPick = vi.fn()
    render(<PlayerSearchField sport="padel" onPick={onPick} />)
    type('ana')
    expect(searchPlayers).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(searchPlayers).toHaveBeenCalledWith({ sport: 'padel', format: 'singles', term: 'ana' })
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByText(/Recife/)).toBeInTheDocument()
    expect(screen.getByText(/Arena Sul/)).toBeInTheDocument()
    expect(screen.getByText(/4º/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/81999998888|ana@x\.com/)
    fireEvent.click(screen.getByRole('button', { name: /escolher ana souza/i }))
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it('erro da busca aparece', async () => {
    vi.mocked(searchPlayers).mockResolvedValue({ error: 'Não foi possível buscar agora. Tente de novo.' })
    render(<PlayerSearchField sport="padel" onPick={vi.fn()} />)
    type('ana')
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(screen.getByRole('alert')).toHaveTextContent('buscar agora')
  })
})
