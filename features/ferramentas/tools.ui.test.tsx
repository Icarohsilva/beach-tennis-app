import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToolsHub } from './ToolsHub'
import { ToolsLink } from './ToolsLink'
import { Scoreboard } from './Scoreboard'
import { CourtTimer } from './CourtTimer'

beforeEach(() => localStorage.clear())
afterEach(() => vi.useRealTimers())

describe('acesso pelo cabeçalho', () => {
  it('o ícone leva cada área à sua própria raiz', () => {
    const { rerender } = render(<ToolsLink area="aluno" />)
    expect(screen.getByRole('link', { name: /ferramentas/i }).getAttribute('href')).toBe('/ferramentas')
    rerender(<ToolsLink area="admin" />)
    expect(screen.getByRole('link', { name: /ferramentas/i }).getAttribute('href')).toBe('/admin/ferramentas')
  })

  it('o hub do painel linka as ferramentas dentro de /admin', () => {
    render(<ToolsHub area="admin" />)
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toHaveLength(4)
    for (const h of hrefs) expect(h).toMatch(/^\/admin\/ferramentas\//)
  })
})

describe('Scoreboard', () => {
  it('beach tennis: no 40-40 aparece ponto de ouro, nunca vantagem', () => {
    render(<Scoreboard />)
    const a = screen.getByRole('button', { name: 'Ponto para Dupla A' })
    const b = screen.getByRole('button', { name: 'Ponto para Dupla B' })
    for (let i = 0; i < 3; i++) {
      fireEvent.click(a)
      fireEvent.click(b)
    }
    expect(screen.getByText(/o próximo ponto decide o game/i)).toBeTruthy()
    expect(screen.queryByText('Van')).toBeNull()
  })

  it('desfazer devolve o ponto', () => {
    render(<Scoreboard />)
    fireEvent.click(screen.getByRole('button', { name: 'Ponto para Dupla A' }))
    expect(screen.getAllByText('15')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /desfazer/i }))
    expect(screen.queryByText('15')).toBeNull()
  })

  it('placar sobrevive a recarregar a página', () => {
    const first = render(<Scoreboard />)
    fireEvent.click(screen.getByRole('button', { name: 'Ponto para Dupla A' }))
    first.unmount()
    render(<Scoreboard />)
    expect(screen.getAllByText('15')).toHaveLength(1)
  })
})

describe('CourtTimer', () => {
  it('conta pelo relógio e avisa o rodízio mesmo sem tick na marca exata', () => {
    vi.useFakeTimers()
    const t0 = 1_700_000_000_000
    vi.setSystemTime(t0)
    render(<CourtTimer />)
    fireEvent.click(screen.getByRole('button', { name: /^iniciar/i }))
    // Tela bloqueada: o relógio salta direto para depois dos 20 min.
    act(() => {
      vi.setSystemTime(t0 + 20 * 60_000 + 7_000)
      vi.advanceTimersByTime(300)
    })
    expect(screen.getByLabelText('Tempo de jogo').textContent).toBe('20:07')
    expect(screen.getByRole('alert').textContent).toMatch(/rodízio/i)
  })
})
