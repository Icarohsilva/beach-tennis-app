import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { HeadToHeadList } from './HeadToHeadList'
import { MyConfrontosCard } from './MyConfrontosCard'
import { HeadToHeadDetail } from './HeadToHeadDetail'

afterEach(cleanup)

const OPP = [
  { opponentId: 'a1', name: 'Rafa', wins: 5, losses: 2 },
  { opponentId: 'b1', name: 'Bia', wins: 1, losses: 3 },
  { opponentId: null, name: 'Jogador removido', wins: 1, losses: 0 },
]

describe('HeadToHeadList', () => {
  it('uma linha por adversário com placar e quem lidera; só quem tem id vira link', () => {
    render(<HeadToHeadList opponents={OPP} />)
    expect(screen.getByText('5 x 2')).toBeInTheDocument()
    expect(screen.getAllByText('Você lidera')).toHaveLength(2) // Rafa e o agregado removido
    expect(screen.getByText('Ele lidera')).toBeInTheDocument()
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual([
      '/liga/duelos/confrontos/a1',
      '/liga/duelos/confrontos/b1',
    ])
  })

  it('sem duelo confirmado explica quando aparece', () => {
    render(<HeadToHeadList opponents={[]} />)
    expect(screen.getByText(/ainda não tem duelo confirmado/)).toBeInTheDocument()
  })
})

describe('MyConfrontosCard', () => {
  it('não aparece sem confrontos', () => {
    const { container } = render(<MyConfrontosCard opponents={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('mostra os 3 primeiros com id e o atalho para todos', () => {
    render(<MyConfrontosCard opponents={[...OPP, { opponentId: 'c1', name: 'Cadu', wins: 0, losses: 1 }, { opponentId: 'd1', name: 'Dani', wins: 0, losses: 1 }]} />)
    expect(screen.getByText('Meus confrontos')).toBeInTheDocument()
    expect(screen.queryByText('Dani')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver todos os confrontos' })).toHaveAttribute('href', '/liga/duelos/confrontos')
  })
})

describe('HeadToHeadDetail', () => {
  it('placar geral e jogos com V/D e amistoso', () => {
    render(
      <HeadToHeadDetail
        h2h={{
          opponent: { id: 'a1', name: 'Rafa', avatarUrl: null },
          wins: 1,
          losses: 1,
          games: [
            { duelId: 'd2', won: false, mine: 2, theirs: 6, ranked: true, sport: 'beach_tennis', format: 'singles', playedAt: '2026-11-08T10:00:00Z' },
            { duelId: 'd1', won: true, mine: 6, theirs: 0, ranked: false, sport: 'beach_tennis', format: 'singles', playedAt: '2026-11-01T10:00:00Z' },
          ],
        }}
      />,
    )
    expect(screen.getByText('Empatados')).toBeInTheDocument()
    expect(screen.getByLabelText('Derrota')).toBeInTheDocument()
    expect(screen.getByLabelText('Vitória')).toBeInTheDocument()
    expect(screen.getByText(/Amistoso/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Novo duelo/ })).toHaveAttribute('href', '/liga/duelos/novo?adversario=a1')
  })
})
