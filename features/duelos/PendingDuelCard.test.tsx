import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/features/duelos/duelActions', () => ({ respondToSeat: vi.fn() }))
vi.mock('@/features/duelos/resultActions', () => ({ confirmDuelResult: vi.fn(), contestDuelResult: vi.fn() }))

import { PendingDuelCard } from './PendingDuelCard'
import type { DuelInfo } from '@/lib/duelos/duelView'

const NOW = new Date('2026-12-17T12:00:00Z')
const inH = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString()

const duel: DuelInfo = {
  id: 'd1',
  sport: 'beach_tennis',
  format: 'singles',
  ranked: true,
  scoringMode: 'set',
  scoringTarget: 6,
  whenWhere: 'Sábado 18h',
  createdBy: 'lucas',
  status: 'pending_seats',
  expiresAt: inH(70),
  createdAt: inH(-2),
  seats: [],
  result: null,
  myPoints: null,
}

afterEach(cleanup)

describe('PendingDuelCard', () => {
  it('convite: quem desafiou, o prazo real e aceitar/recusar', () => {
    render(<PendingDuelCard item={{ kind: 'invite', duel, seatId: 's', deadline: inH(69), opponentName: 'Lucas', asPartner: false }} now={NOW} />)
    expect(screen.getByText(/Lucas/)).toBeInTheDocument()
    expect(screen.getByText(/vence em 69h/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /aceitar/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /recusar/i })).toBeInTheDocument()
  })

  it('placar: meu placar primeiro, prazo e confirmar/contestar', () => {
    render(
      <PendingDuelCard
        item={{ kind: 'confirm', duel: { ...duel, status: 'awaiting_confirmation' }, deadline: inH(5.5), myScore: 4, theirScore: 6, opponentName: 'Marina' }}
        now={NOW}
      />,
    )
    expect(screen.getByText(/4 x 6/)).toBeInTheDocument()
    expect(screen.getByText(/vence em 6h/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /confirmar/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /contestar/i })).toBeInTheDocument()
  })

  it('convite de parceiro diz "fazer dupla"', () => {
    render(
      <PendingDuelCard
        item={{ kind: 'invite', duel: { ...duel, format: 'doubles' }, seatId: 's', deadline: inH(20), opponentName: 'Marina', asPartner: true }}
        now={NOW}
      />,
    )
    expect(screen.getByText(/te chamou para fazer dupla/i)).toBeInTheDocument()
    expect(screen.queryByText(/te desafiou/i)).toBeNull()
  })
})
