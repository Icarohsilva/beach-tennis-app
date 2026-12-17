// Desafiar na leva 1: só simples; por busca convida pela vaga do adversário, por link mostra o link.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@/components/ui/NavigationProgress', () => ({ startNavigation: vi.fn() }))
vi.mock('@/features/duelos/duelActions', () => ({
  createDuel: vi.fn(),
  createSeatLink: vi.fn(),
  inviteSeatBySearch: vi.fn(),
  searchPlayers: vi.fn(),
}))

import { NewDuelForm } from './NewDuelForm'
import { createDuel, createSeatLink } from '@/features/duelos/duelActions'

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('NewDuelForm', () => {
  it('não oferece Dupla nem Mista', () => {
    render(<NewDuelForm sports={['beach_tennis', 'padel']} />)
    expect(screen.queryByRole('button', { name: /dupla/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /mista/i })).toBeNull()
    expect(screen.queryByRole('radio', { name: /dupla|mista/i })).toBeNull()
    expect(screen.getAllByText(/simples/i).length).toBeGreaterThan(0)
  })

  it('só os esportes de duelo da pessoa', () => {
    render(<NewDuelForm sports={['padel']} />)
    expect(screen.getByRole('button', { name: /padel/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /tênis$/i })).toBeNull()
  })

  it('por link: cria o duelo, gera o link da vaga e mostra WhatsApp e copiar', async () => {
    vi.mocked(createDuel).mockResolvedValue({ duelId: 'd1', opponentSeatId: 's2' })
    vi.mocked(createSeatLink).mockResolvedValue({ url: 'https://x/duelo/abc', whatsappUrl: 'https://wa.me/?text=oi' })
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /convidar por whatsapp/i }))
    fireEvent.click(screen.getByRole('button', { name: /criar duelo/i }))
    await waitFor(() => expect(createSeatLink).toHaveBeenCalledWith({ duelId: 'd1', seatId: 's2' }))
    expect(createDuel).toHaveBeenCalledWith(expect.objectContaining({ format: 'singles', sport: 'padel', ranked: true }))
    expect(await screen.findByText('https://x/duelo/abc')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /enviar por whatsapp/i })).toHaveAttribute('href', 'https://wa.me/?text=oi')
    expect(screen.getByRole('button', { name: /copiar/i })).toBeInTheDocument()
  })

  it('mostra o erro de limite do servidor', async () => {
    vi.mocked(createDuel).mockResolvedValue({ error: 'Você já tem 5 duelos em aberto.' })
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /convidar por whatsapp/i }))
    fireEvent.click(screen.getByRole('button', { name: /criar duelo/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('5 duelos')
  })

  it('sem escolher adversário não cria', () => {
    render(<NewDuelForm sports={['padel']} />)
    expect(screen.getByRole('button', { name: /criar duelo/i })).toBeDisabled()
  })
})
