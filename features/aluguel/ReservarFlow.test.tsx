import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const replace = vi.fn()
const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push }) }))
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: (p: { src: string; alt: string }) => <img src={p.src} alt={p.alt} />,
}))
vi.mock('@/components/ui/NavigationProgress', () => ({ startNavigation: vi.fn() }))

const getAvailabilityAction = vi.fn()
const quoteRental = vi.fn()
const bookRental = vi.fn()
vi.mock('./bookActions', () => ({
  getAvailabilityAction: (...a: unknown[]) => getAvailabilityAction(...a),
  quoteRental: (...a: unknown[]) => quoteRental(...a),
  bookRental: (...a: unknown[]) => bookRental(...a),
}))

import { ReservarFlow } from './ReservarFlow'
import { startNavigation } from '@/components/ui/NavigationProgress'

const space = (id: string, name: string, priceCents = 8000) => ({
  spaceId: id, number: 1, name, priceCents, photoUrl: null, covered: true, lighting: false,
})
const OPTIONS = [
  { start: '18:00', end: '19:30', spaces: [space('s1', 'Quadra 1'), space('s2', 'Quadra 2', 9000)] },
  { start: '19:30', end: '21:00', spaces: [] },
]
const QUOTE = {
  baseCents: 8000, discountCents: 0, discountSource: null, discountLabel: null, couponNotice: null,
  totalCents: 8000, walletBalanceCents: 0, walletCents: 0, payNowCents: 8000,
  timing: 'on_booking', method: 'mercadopago', needsPhone: false,
}

const base = {
  slug: 'arena', orgName: 'Arena X', sports: [], durations: [60, 90],
  initial: { sport: null, date: '2026-12-14', durationMin: 60, start: null, spaceId: null },
  today: '2026-12-11', horizonDays: 30, loggedIn: false,
}

beforeEach(() => {
  vi.clearAllMocks()
  getAvailabilityAction.mockResolvedValue({ options: OPTIONS })
  quoteRental.mockResolvedValue(QUOTE)
})

describe('ReservarFlow', () => {
  it('escolher duração 90 busca de novo com durationMin 90', async () => {
    render(<ReservarFlow {...base} />)
    await waitFor(() => expect(getAvailabilityAction).toHaveBeenCalledTimes(1))
    expect(getAvailabilityAction.mock.calls[0][0]).toMatchObject({ durationMin: 60, date: '2026-12-14' })
    fireEvent.click(screen.getByRole('button', { name: '90 min' }))
    await waitFor(() => expect(getAvailabilityAction).toHaveBeenCalledTimes(2))
    expect(getAvailabilityAction.mock.calls[1][0]).toMatchObject({ durationMin: 90 })
  })

  it('horário sem espaço livre não aparece', async () => {
    render(<ReservarFlow {...base} />)
    await screen.findByText('18:00')
    expect(screen.queryByText('19:30')).toBeNull()
  })

  it('horário e espaço levam ao checkout com a cotação do servidor', async () => {
    render(<ReservarFlow {...base} loggedIn />)
    fireEvent.click(await screen.findByText('18:00'))
    fireEvent.click(await screen.findByText('Quadra 2'))
    expect(await screen.findByRole('button', { name: /Pagar agora R\$ 80,00/ })).toBeTruthy()
    await waitFor(() => expect(quoteRental).toHaveBeenCalled())
    expect(quoteRental.mock.calls[0][0]).toMatchObject({ spaceId: 's2', start: '18:00', useWallet: true })
  })

  it('reservar manda useWallet explícito, avisa a navegação e vai ao checkout do MP', async () => {
    bookRental.mockResolvedValue({ rentalId: 'r1', checkoutUrl: 'https://mp/x' })
    render(<ReservarFlow {...base} loggedIn />)
    fireEvent.click(await screen.findByText('18:00'))
    fireEvent.click(await screen.findByText('Quadra 1'))
    fireEvent.click(await screen.findByRole('button', { name: /Pagar agora/ }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('https://mp/x'))
    expect(bookRental.mock.calls[0][0]).toMatchObject({ useWallet: true, spaceId: 's1' })
    expect(startNavigation).toHaveBeenCalled()
  })

  it('mostra o aviso do cupom quando o servidor o devolve', async () => {
    quoteRental.mockResolvedValue({ ...QUOTE, couponNotice: 'Entre na sua conta para usar o cupom.' })
    render(<ReservarFlow {...base} />)
    fireEvent.click(await screen.findByText('18:00'))
    fireEvent.click(await screen.findByText('Quadra 1'))
    expect((await screen.findAllByText('Entre na sua conta para usar o cupom.')).length).toBeGreaterThan(0)
  })

  it('sem login aparecem Entrar e Criar conta com a seleção no next', async () => {
    render(<ReservarFlow {...base} />)
    fireEvent.click(await screen.findByText('18:00'))
    fireEvent.click(await screen.findByText('Quadra 1'))
    const entrar = (await screen.findByRole('link', { name: 'Entrar' })).getAttribute('href') ?? ''
    const criar = screen.getByRole('link', { name: 'Criar conta' }).getAttribute('href') ?? ''
    for (const [href, path] of [[entrar, '/login'], [criar, '/reservar/arena/cadastrar']]) {
      expect(href.startsWith(`${path}?next=`)).toBe(true)
      const next = decodeURIComponent(href.split('next=')[1])
      expect(next).toContain('inicio=18%3A00')
      expect(next).toContain('espaco=s1')
    }
  })
})
