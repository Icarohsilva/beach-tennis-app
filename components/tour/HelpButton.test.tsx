import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { HelpButton } from './HelpButton'

// Os dois modais abrem a partir do menu; aqui só importa onde o MENU nasce.
vi.mock('./FaqModal', () => ({ FaqModal: () => null }))
vi.mock('@/components/feedback/FeedbackModal', () => ({ FeedbackModal: () => null }))

describe('HelpButton', () => {
  it('sem label: botão redondo com aria-label e menu para baixo, à direita', () => {
    render(<HelpButton variant="admin" inline />)
    fireEvent.click(screen.getByRole('button', { name: 'Central de Ajuda' }))
    const menu = screen.getByText('Perguntas frequentes').closest('div.absolute')!
    expect(menu.className).toContain('top-full')
    expect(menu.className).toContain('right-0')
  })

  it('com label: mostra o texto e o menu abre para cima, à esquerda', () => {
    render(<HelpButton variant="admin" inline label="Ajuda" />)
    fireEvent.click(screen.getByRole('button', { name: 'Ajuda' }))
    const menu = screen.getByText('Perguntas frequentes').closest('div.absolute')!
    expect(menu.className).toContain('bottom-full')
    expect(menu.className).toContain('left-0')
    expect(menu.className).not.toContain('right-0')
  })
})
