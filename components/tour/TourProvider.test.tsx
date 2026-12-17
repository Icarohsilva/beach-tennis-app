import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { TourProvider } from './TourProvider'

type Cfg = {
  steps: { element?: () => HTMLElement | undefined }[]
  onDestroyed: () => void
}
const tour = vi.hoisted(() => ({ cfg: null as unknown, mobile: true }))

vi.mock('driver.js', () => ({
  driver: (cfg: unknown) => {
    tour.cfg = cfg
    return { drive: vi.fn() }
  },
}))
vi.mock('driver.js/dist/driver.css', () => ({}))
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/dashboard' }))
vi.mock('@/lib/tour/actions', () => ({ markTourSeen: vi.fn() }))

const cfg = () => tour.cfg as Cfg

const onOpen = vi.fn()
const onClose = vi.fn()

function startReplay(mobile: boolean) {
  tour.mobile = mobile
  render(<TourProvider variant="admin" seenAt="2026-01-01" />)
  act(() => {
    window.dispatchEvent(new Event('tour:replay'))
  })
}

beforeEach(() => {
  tour.cfg = null
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: tour.mobile,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
  window.addEventListener('tour:admin-menu-open', onOpen)
  window.addEventListener('tour:admin-menu-close', onClose)
})

afterEach(() => {
  window.removeEventListener('tour:admin-menu-open', onOpen)
  window.removeEventListener('tour:admin-menu-close', onClose)
  onOpen.mockClear()
  onClose.mockClear()
  document.body.innerHTML = ''
})

describe('TourProvider (admin)', () => {
  it('celular: o passo da barra fecha a folha e o do Mais a abre antes de resolver o alvo', () => {
    startReplay(true)
    // O tour começa na hora: o atraso de 150 ms existia só para a lista do hambúrguer abrir.
    expect(cfg()).not.toBeNull()
    expect(onOpen).not.toHaveBeenCalled()

    cfg().steps[0].element!()
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()

    document.body.innerHTML = '<a data-tour="tour-admin-torneios">Torneios</a>'
    const alvo = cfg().steps[2].element!()
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(alvo).toBe(document.querySelector('[data-tour="tour-admin-torneios"]'))
  })

  it('computador: nenhum evento de menu', () => {
    startReplay(false)
    for (const step of cfg().steps) step.element?.()
    expect(onOpen).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('alvo ausente não quebra (professor não tem Financeiro)', () => {
    startReplay(true)
    document.body.innerHTML = ''
    expect(() => cfg().steps[3].element!()).not.toThrow()
  })

  it('ao encerrar no celular, fecha a folha', () => {
    startReplay(true)
    cfg().onDestroyed()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
