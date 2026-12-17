// Confirmar/contestar só para quem é do lado OPOSTO a quem lançou; quem lançou espera.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/features/duelos/resultActions', () => ({
  submitDuelResult: vi.fn(),
  confirmDuelResult: vi.fn(),
  contestDuelResult: vi.fn(),
}))

import { ResultPanel } from './ResultPanel'
import { confirmDuelResult, submitDuelResult } from '@/features/duelos/resultActions'
import type { DuelInfo } from '@/lib/duelos/duelView'

const NOW = new Date('2026-12-17T12:00:00Z')
const inH = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString()

function duel(p: Partial<DuelInfo> = {}): DuelInfo {
  return {
    id: 'd1',
    sport: 'padel',
    format: 'singles',
    ranked: true,
    scoringMode: 'tiebreak',
    scoringTarget: 10,
    whenWhere: null,
    createdBy: 'ana',
    status: 'awaiting_confirmation',
    expiresAt: inH(10),
    createdAt: inH(-10),
    seats: [
      { id: 's1', side: 'A', seat: 1, status: 'accepted', expiresAt: null, profileId: 'ana', name: 'Ana', avatarUrl: null, invitedAt: null, hasLink: false },
      { id: 's2', side: 'B', seat: 1, status: 'accepted', expiresAt: null, profileId: 'bia', name: 'Bia', avatarUrl: null, invitedAt: null, hasLink: false },
    ],
    result: { submittedBy: 'ana', scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(69) },
    myPoints: null,
    ...p,
  }
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('ResultPanel', () => {
  it('o adversário de quem lançou confirma ou contesta', () => {
    render(<ResultPanel duel={duel()} viewerId="bia" now={NOW} />)
    expect(screen.getByRole('button', { name: /^confirmar/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /contestar/i })).toBeInTheDocument()
    expect(screen.getByText(/vence em 69h/)).toBeInTheDocument()
  })

  it('quem lançou só espera o adversário', () => {
    render(<ResultPanel duel={duel()} viewerId="ana" now={NOW} />)
    expect(screen.queryByRole('button', { name: /^confirmar/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /contestar/i })).toBeNull()
    expect(screen.getByText(/aguardando confirmação do adversário/i)).toBeInTheDocument()
  })

  it('confirmar mostra os pontos ganhos', async () => {
    vi.mocked(confirmDuelResult).mockResolvedValue({ points: 3 })
    render(<ResultPanel duel={duel()} viewerId="bia" now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /^confirmar/i }))
    expect(await screen.findByText(/\+3 pontos/)).toBeInTheDocument()
  })

  it('duelo agendado: dois campos e a dica do modo; envia o placar', async () => {
    vi.mocked(submitDuelResult).mockResolvedValue({})
    render(<ResultPanel duel={duel({ status: 'scheduled', result: null })} viewerId="bia" now={NOW} />)
    expect(screen.getByText(/Tie-break até 10 pontos/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Ana/), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText(/Você/), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: /enviar para confirmação/i }))
    await waitFor(() => expect(submitDuelResult).toHaveBeenCalledWith('d1', 8, 10))
  })

  it('placar inválido nem chega ao servidor', async () => {
    render(<ResultPanel duel={duel({ status: 'scheduled', result: null })} viewerId="ana" now={NOW} />)
    fireEvent.change(screen.getByLabelText(/Você/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText(/Bia/), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: /enviar para confirmação/i }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(submitDuelResult).not.toHaveBeenCalled()
  })

  it('finalizado mostra os pontos do extrato', () => {
    render(
      <ResultPanel
        duel={duel({ status: 'finished', result: { submittedBy: 'ana', scoreA: 10, scoreB: 8, status: 'confirmed', confirmBy: inH(1) }, myPoints: { points: 12, capped: false } })}
        viewerId="ana"
        now={NOW}
      />,
    )
    expect(screen.getByText(/\+12 pontos/)).toBeInTheDocument()
  })

  it('confirmar no teto do par não diz "+0 pontos"', async () => {
    vi.mocked(confirmDuelResult).mockResolvedValue({ points: 0 })
    render(<ResultPanel duel={duel()} viewerId="bia" now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /^confirmar/i }))
    expect(await screen.findByText(/não somou pontos/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/\+0 pontos/)
  })

  it('depois do refresh o estado novo do duelo aparece (o aviso de "feito" não gruda)', async () => {
    vi.mocked(submitDuelResult).mockResolvedValue({})
    const scheduled = duel({ status: 'scheduled', result: null })
    const { rerender } = render(<ResultPanel duel={scheduled} viewerId="bia" now={NOW} />)
    fireEvent.change(screen.getByLabelText(/Ana/), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText(/Você/), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: /enviar para confirmação/i }))
    expect(await screen.findByText(/placar enviado/i)).toBeInTheDocument()
    // o servidor devolve o duelo já com o placar pendente lançado pela Bia
    rerender(
      <ResultPanel
        duel={duel({ result: { submittedBy: 'bia', scoreA: 8, scoreB: 10, status: 'pending', confirmBy: inH(72) } })}
        viewerId="bia"
        now={NOW}
      />,
    )
    expect(screen.queryByText(/placar enviado/i)).toBeNull()
    expect(screen.getByText(/aguardando confirmação do adversário/i)).toBeInTheDocument()
    expect(screen.getByText(/8/)).toBeInTheDocument()
  })

  it('dupla: cada lado com os dois nomes', () => {
    const seats = [
      ...duel().seats,
      { id: 's3', side: 'A' as const, seat: 2 as const, status: 'accepted' as const, expiresAt: null, profileId: 'davi', name: 'Davi', avatarUrl: null, invitedAt: null, hasLink: false },
      { id: 's4', side: 'B' as const, seat: 2 as const, status: 'accepted' as const, expiresAt: null, profileId: 'caio', name: 'Caio', avatarUrl: null, invitedAt: null, hasLink: false },
    ]
    render(<ResultPanel duel={duel({ format: 'doubles', seats })} viewerId="bia" now={NOW} />)
    expect(screen.getByText('Ana + Davi')).toBeInTheDocument()
    expect(screen.getByText('Você + Caio')).toBeInTheDocument()
  })
})
