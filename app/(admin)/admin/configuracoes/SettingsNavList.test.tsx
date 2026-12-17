import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

let pathname = '/admin/configuracoes'
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))

import { SettingsNavList } from './SettingsNavList'

describe('SettingsNavList', () => {
  it('lista os 6 itens sob 3 títulos', () => {
    render(<SettingsNavList />)
    expect(screen.getAllByRole('link')).toHaveLength(6)
    for (const t of ['Academia', 'Aulas e presença', 'Conta']) {
      expect(screen.getByText(t)).toBeTruthy()
    }
  })

  it('todos os links apontam para /admin/configuracoes/<slug>', () => {
    render(<SettingsNavList />)
    for (const a of screen.getAllByRole('link')) {
      expect(a.getAttribute('href')).toMatch(/^\/admin\/configuracoes\/[a-z]+$/)
    }
  })

  it('marca a seção da rota como página atual', () => {
    pathname = '/admin/configuracoes/grade'
    render(<SettingsNavList />)
    const atual = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')
    expect(atual).toHaveLength(1)
    expect(atual[0].getAttribute('href')).toBe('/admin/configuracoes/grade')
  })

  it('no índice só destaca o padrão quando pedido (computador)', () => {
    pathname = '/admin/configuracoes'
    const { unmount } = render(<SettingsNavList />)
    expect(screen.queryAllByRole('link').some((a) => a.getAttribute('aria-current') === 'page')).toBe(false)
    unmount()
    render(<SettingsNavList highlightDefault />)
    const atual = screen.getAllByRole('link').find((a) => a.getAttribute('aria-current') === 'page')
    expect(atual?.getAttribute('href')).toBe('/admin/configuracoes/personalizacao')
  })
})
