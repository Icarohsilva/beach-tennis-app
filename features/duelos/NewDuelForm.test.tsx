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
import { createDuel, createSeatLink, inviteSeatBySearch, searchPlayers } from '@/features/duelos/duelActions'

const davi = { id: 'davi', name: 'Davi', avatarUrl: null, city: null, sports: ['padel'], arenas: [], rank: null }

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('NewDuelForm', () => {
  it('com adversário vindo do confronto: já abre marcado e cria convidando por busca', async () => {
    vi.mocked(createDuel).mockResolvedValue({ duelId: 'd1', opponentSeatId: 'sB1', partnerSeatId: undefined })
    vi.mocked(inviteSeatBySearch).mockResolvedValue({})
    render(<NewDuelForm sports={['padel']} initialOpponent={davi} />)
    expect(screen.getByText('Davi')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /criar duelo/i }))
    await waitFor(() => expect(inviteSeatBySearch).toHaveBeenCalledWith(expect.objectContaining({ duelId: 'd1', seatId: 'sB1', playerId: 'davi' })))
  })

  it('oferece Simples, Dupla e Mista; simples é o padrão', () => {
    render(<NewDuelForm sports={['beach_tennis', 'padel']} />)
    expect(screen.getByRole('button', { name: /^simples/i })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^dupla/i })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: /^mista/i })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/em breve/i)).toBeNull()
    expect(screen.queryByText(/seu parceiro/i)).toBeNull()
  })

  it('mista mostra as vagas "Seu parceiro" e "Adversário (traz o parceiro dele)"', () => {
    render(<NewDuelForm sports={['padel']} myGender="M" />)
    fireEvent.click(screen.getByRole('button', { name: /^mista/i }))
    expect(screen.getByText('Você')).toBeInTheDocument()
    expect(screen.getByText('Seu parceiro')).toBeInTheDocument()
    expect(screen.getByText(/traz o parceiro dele/i)).toBeInTheDocument()
    expect(screen.getByText(/cada lado leva um homem e uma mulher/i)).toBeInTheDocument()
  })

  it('mista sem gênero no perfil não cria e diz o que fazer', () => {
    render(<NewDuelForm sports={['padel']} myGender={null} />)
    fireEvent.click(screen.getByRole('button', { name: /^mista/i }))
    expect(screen.getByText(/preencha o gênero/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /perfil/i })).toHaveAttribute('href', '/perfil')
    fireEvent.click(screen.getByRole('button', { name: /convidar por whatsapp/i }))
    expect(screen.getByRole('button', { name: /criar duelo/i })).toBeDisabled()
  })

  it('na mista a busca do parceiro só lista o gênero que falta', async () => {
    vi.mocked(searchPlayers).mockResolvedValue({ players: [] })
    render(<NewDuelForm sports={['padel']} myGender="M" />)
    fireEvent.click(screen.getByRole('button', { name: /^mista/i }))
    fireEvent.click(screen.getByRole('button', { name: /buscar parceiro/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador/i), { target: { value: 'mar' } })
    await waitFor(() =>
      expect(searchPlayers).toHaveBeenCalledWith({ sport: 'padel', format: 'mixed', term: 'mar', needGender: 'F' }),
    )
  })

  it('dupla com parceiro escolhido: cria com o parceiro e convida o adversário por link', async () => {
    vi.mocked(searchPlayers).mockResolvedValue({ players: [davi] })
    vi.mocked(createDuel).mockResolvedValue({ duelId: 'd1', opponentSeatId: 'sB1', partnerSeatId: 'sA2' })
    vi.mocked(createSeatLink).mockResolvedValue({ url: 'https://x/duelo/abc', whatsappUrl: 'https://wa.me/?text=oi' })
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /^dupla/i }))
    fireEvent.click(screen.getByRole('button', { name: /buscar parceiro/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador/i), { target: { value: 'dav' } })
    fireEvent.click(await screen.findByRole('button', { name: /escolher davi/i }, { timeout: 2000 }))
    expect(searchPlayers).toHaveBeenCalledWith({ sport: 'padel', format: 'doubles', term: 'dav' })
    fireEvent.click(screen.getByRole('button', { name: /convidar por whatsapp/i }))
    fireEvent.click(screen.getByRole('button', { name: /criar duelo/i }))
    await waitFor(() => expect(createSeatLink).toHaveBeenCalledWith({ duelId: 'd1', seatId: 'sB1' }))
    expect(createDuel).toHaveBeenCalledWith(expect.objectContaining({ format: 'doubles', partnerId: 'davi' }))
    expect(inviteSeatBySearch).not.toHaveBeenCalled()
  })

  it('dupla sem parceiro também cria (o parceiro é convidado depois, no duelo)', async () => {
    vi.mocked(createDuel).mockResolvedValue({ duelId: 'd1', opponentSeatId: 'sB1', partnerSeatId: 'sA2' })
    vi.mocked(createSeatLink).mockResolvedValue({ url: 'https://x/duelo/abc', whatsappUrl: 'https://wa.me/?text=oi' })
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /^dupla/i }))
    expect(screen.getByText(/convidar depois/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /convidar por whatsapp/i }))
    fireEvent.click(screen.getByRole('button', { name: /criar duelo/i }))
    await waitFor(() => expect(createDuel).toHaveBeenCalled())
    expect(vi.mocked(createDuel).mock.calls[0][0].partnerId).toBeUndefined()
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

  it('dupla: o parceiro escolhido não aparece na busca do adversário', async () => {
    const bia = { ...davi, id: 'bia', name: 'Bia' }
    vi.mocked(searchPlayers).mockResolvedValue({ players: [davi, bia] })
    vi.mocked(createDuel).mockResolvedValue({ duelId: 'd1', opponentSeatId: 'sB1', partnerSeatId: 'sA2' })
    vi.mocked(inviteSeatBySearch).mockResolvedValue({})
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /^dupla/i }))
    fireEvent.click(screen.getByRole('button', { name: /buscar parceiro/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador/i), { target: { value: 'dav' } })
    fireEvent.click(await screen.findByRole('button', { name: /escolher davi/i }, { timeout: 2000 }))
    fireEvent.click(screen.getByRole('button', { name: /^buscar jogador$/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador pelo nome/i), { target: { value: 'dav' } })
    expect(await screen.findByRole('button', { name: /escolher bia/i }, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /escolher davi/i })).toBeNull()
  })

  it('dupla: o adversário escolhido não aparece na busca do parceiro', async () => {
    const bia = { ...davi, id: 'bia', name: 'Bia' }
    vi.mocked(searchPlayers).mockResolvedValue({ players: [davi, bia] })
    render(<NewDuelForm sports={['padel']} />)
    fireEvent.click(screen.getByRole('button', { name: /^dupla/i }))
    fireEvent.click(screen.getByRole('button', { name: /^buscar jogador$/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador pelo nome/i), { target: { value: 'dav' } })
    fireEvent.click(await screen.findByRole('button', { name: /escolher davi/i }, { timeout: 2000 }))
    fireEvent.click(screen.getByRole('button', { name: /buscar parceiro/i }))
    fireEvent.change(screen.getByLabelText(/buscar jogador pelo nome/i), { target: { value: 'dav' } })
    expect(await screen.findByRole('button', { name: /escolher bia/i }, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /escolher davi/i })).toBeNull()
  })
})
