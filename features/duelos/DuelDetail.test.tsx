// Detalhe do duelo: só oferece o que o servidor aceitaria.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/features/duelos/duelActions', () => ({
  cancelDuel: vi.fn(),
  createSeatLink: vi.fn(),
  inviteSeatBySearch: vi.fn(),
  respondToSeat: vi.fn(),
  searchPlayers: vi.fn(),
}))
vi.mock('@/features/duelos/resultActions', () => ({
  submitDuelResult: vi.fn(),
  confirmDuelResult: vi.fn(),
  contestDuelResult: vi.fn(),
}))
vi.mock('@/features/duelos/safetyActions', () => ({ blockPlayer: vi.fn(), reportDuelPlayer: vi.fn() }))

import { DuelDetail } from './DuelDetail'
import { cancelDuel, createSeatLink, searchPlayers } from '@/features/duelos/duelActions'
import { blockPlayer, reportDuelPlayer } from '@/features/duelos/safetyActions'
import type { DuelInfo, DuelSeatInfo } from '@/lib/duelos/duelView'

const NOW = '2026-12-17T12:00:00.000Z'
const inH = (h: number) => new Date(Date.parse(NOW) + h * 3600_000).toISOString()

const seatA: DuelSeatInfo = { id: 'sA', side: 'A', seat: 1, status: 'accepted', expiresAt: null, profileId: 'ana', name: 'Ana', avatarUrl: null, invitedAt: null, hasLink: false }
const seatB: DuelSeatInfo = { id: 'sB', side: 'B', seat: 1, status: 'accepted', expiresAt: null, profileId: 'bia', name: 'Bia', avatarUrl: null, invitedAt: null, hasLink: false }

function duel(p: Partial<DuelInfo> = {}): DuelInfo {
  return {
    id: 'd1',
    sport: 'padel',
    format: 'singles',
    ranked: true,
    scoringMode: 'tiebreak',
    scoringTarget: 10,
    whenWhere: 'Sábado 18h',
    createdBy: 'ana',
    status: 'scheduled',
    expiresAt: inH(40),
    createdAt: inH(-5),
    seats: [seatA, seatB],
    result: null,
    myPoints: null,
    ...p,
  }
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('DuelDetail', () => {
  it('cancelar aparece no agendado e passa pela confirmação', async () => {
    vi.mocked(cancelDuel).mockResolvedValue({})
    render(<DuelDetail duel={duel()} viewerId="bia" nowIso={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /cancelar duelo/i }))
    expect(cancelDuel).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: /cancelar duelo/i }).at(-1)!)
    await waitFor(() => expect(cancelDuel).toHaveBeenCalledWith('d1'))
  })

  it('placar lançado: sem cancelar', () => {
    render(
      <DuelDetail
        duel={duel({ status: 'awaiting_confirmation', result: { submittedBy: 'ana', scoreA: 10, scoreB: 6, status: 'pending', confirmBy: inH(50) } })}
        viewerId="ana"
        nowIso={NOW}
      />,
    )
    expect(screen.queryByRole('button', { name: /cancelar duelo/i })).toBeNull()
    expect(screen.getByText(/aguardando confirmação do adversário/i)).toBeInTheDocument()
  })

  it('bloquear e denunciar no cartão do adversário', async () => {
    vi.mocked(blockPlayer).mockResolvedValue({})
    vi.mocked(reportDuelPlayer).mockResolvedValue({})
    render(<DuelDetail duel={duel()} viewerId="ana" nowIso={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /^bloquear$/i }))
    fireEvent.click(screen.getAllByRole('button', { name: /^bloquear$/i }).at(-1)!)
    await waitFor(() => expect(blockPlayer).toHaveBeenCalledWith('bia'))

    cleanup()
    render(<DuelDetail duel={duel()} viewerId="ana" nowIso={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /denunciar/i }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Combinou placar' } })
    fireEvent.click(screen.getByRole('button', { name: /enviar denúncia/i }))
    await waitFor(() =>
      expect(reportDuelPlayer).toHaveBeenCalledWith({ playerId: 'bia', duelId: 'd1', reason: 'Combinou placar' }),
    )
  })

  it('vaga com link: o criador reenvia; o outro não vê o botão', async () => {
    vi.mocked(createSeatLink).mockResolvedValue({ url: 'https://x/duelo/t', whatsappUrl: 'https://wa.me/?text=t' })
    const open: DuelSeatInfo = { ...seatB, status: 'open', profileId: null, name: null, hasLink: true, expiresAt: inH(30) }
    render(<DuelDetail duel={duel({ status: 'pending_seats', seats: [seatA, open] })} viewerId="ana" nowIso={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /reenviar link por whatsapp/i }))
    expect(await screen.findByRole('link', { name: /enviar por whatsapp/i })).toHaveAttribute('href', 'https://wa.me/?text=t')
  })

  it('convidado responde ao convite e não cancela', () => {
    const invited: DuelSeatInfo = { ...seatB, status: 'invited', expiresAt: inH(30) }
    render(<DuelDetail duel={duel({ status: 'pending_seats', seats: [seatA, invited] })} viewerId="bia" nowIso={NOW} />)
    expect(screen.getByRole('button', { name: /aceitar/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /recusar/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /cancelar duelo/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /reenviar link/i })).toBeNull()
  })

  describe('dupla e mista (4 vagas)', () => {
    const mk = (side: 'A' | 'B', seat: 1 | 2, p: Partial<DuelSeatInfo> = {}): DuelSeatInfo => ({
      id: `${side}${seat}`,
      side,
      seat,
      status: 'open',
      expiresAt: null,
      profileId: null,
      name: null,
      avatarUrl: null,
      invitedAt: null,
      hasLink: false,
      ...p,
    })
    const four = (p: Partial<Record<'A2' | 'B1' | 'B2', Partial<DuelSeatInfo>>> = {}, d: Partial<DuelInfo> = {}) =>
      duel({
        format: 'doubles',
        status: 'pending_seats',
        seats: [
          mk('A', 1, { status: 'accepted', profileId: 'ana', name: 'Ana' }),
          mk('A', 2, p.A2),
          mk('B', 1, p.B1),
          mk('B', 2, p.B2),
        ],
        ...d,
      })
    const row = (name: RegExp) => screen.getByText(name).closest('div.space-y-2') as HTMLElement

    it('mostra as 4 vagas; a B2 fica "aguardando o parceiro do adversário" até a B1 aceitar', () => {
      render(<DuelDetail duel={four({ B1: { status: 'invited', profileId: 'bia', name: 'Bia', expiresAt: inH(20) } })} viewerId="ana" nowIso={NOW} />)
      expect(screen.getByText('Você')).toBeInTheDocument()
      expect(screen.getByText('Seu parceiro')).toBeInTheDocument()
      expect(screen.getAllByText('Bia').length).toBeGreaterThan(0)
      expect(screen.getByText('Parceiro do adversário')).toBeInTheDocument()
      expect(screen.getByText(/aguardando o parceiro do adversário/i)).toBeInTheDocument()
      expect(screen.getByText('fechada')).toBeInTheDocument()
      expect(screen.getByText(/4 vagas estão aceitas/i)).toBeInTheDocument()
      // o criador convida o próprio parceiro, nunca a B2
      const b2 = row(/^Parceiro do adversário$/)
      expect(b2.querySelector('button')).toBeNull()
      expect(screen.getByRole('button', { name: /buscar parceiro/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /chamar parceiro por whatsapp/i })).toBeInTheDocument()
    })

    it('o capitão adversário, depois de aceitar, chama o parceiro dele para fazer dupla', async () => {
      vi.mocked(createSeatLink).mockResolvedValue({ url: 'https://x/duelo/t', whatsappUrl: 'https://wa.me/?text=t' })
      render(<DuelDetail duel={four({ B1: { status: 'accepted', profileId: 'bia', name: 'Bia' } })} viewerId="bia" nowIso={NOW} />)
      expect(screen.queryByText('fechada')).toBeNull()
      expect(screen.getByText(/fazer dupla com você/i)).toBeInTheDocument()
      // só a B2 é da Bia: a A2 é do criador
      expect(screen.getAllByRole('button', { name: /chamar parceiro por whatsapp/i })).toHaveLength(1)
      fireEvent.click(screen.getByRole('button', { name: /chamar parceiro por whatsapp/i }))
      await waitFor(() => expect(createSeatLink).toHaveBeenCalledWith({ duelId: 'd1', seatId: 'B2' }))
    })

    it('vaga de parceiro recusada ou vencida reabre para quem convida', () => {
      render(
        <DuelDetail
          duel={four({ B1: { status: 'accepted', profileId: 'bia', name: 'Bia' }, B2: { status: 'declined', profileId: 'caio', name: 'Caio' } })}
          viewerId="bia"
          nowIso={NOW}
        />,
      )
      expect(screen.getByText(/convide outra pessoa/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /chamar parceiro por whatsapp/i })).toBeInTheDocument()
      cleanup()
      render(<DuelDetail duel={four({ A2: { status: 'expired' } })} viewerId="ana" nowIso={NOW} />)
      expect(screen.getByText(/convite venceu/i)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /chamar parceiro por whatsapp/i })).toBeInTheDocument()
    })

    it('mista: a busca da vaga pede o gênero que falta', async () => {
      vi.mocked(searchPlayers).mockResolvedValue({ players: [] })
      render(
        <DuelDetail
          duel={four({ B1: { status: 'accepted', profileId: 'bia', name: 'Bia' }, B2: { needGender: 'M' } }, { format: 'mixed' })}
          viewerId="bia"
          nowIso={NOW}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: /buscar parceiro/i }))
      fireEvent.change(screen.getByLabelText(/buscar jogador/i), { target: { value: 'cai' } })
      await waitFor(() =>
        expect(searchPlayers).toHaveBeenCalledWith({ sport: 'padel', format: 'mixed', term: 'cai', needGender: 'M' }),
      )
    })
  })
})
