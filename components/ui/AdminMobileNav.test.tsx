import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

// O Sair puxa o cliente do Supabase e o roteador: nada disso importa para a rolagem.
vi.mock('./LogoutButton', () => ({
  LogoutButton: ({ children }: { children?: React.ReactNode }) => <button>{children}</button>,
}))

import { AdminMobileNav } from './AdminMobileNav'

afterEach(() => {
  cleanup()
})

/** O menu do dono: 13 itens, mais o Sair e os links legais embaixo. */
const LINKS = Array.from({ length: 14 }, (_, i) => ({ href: `/admin/p${i}`, label: `Item ${i}` }))

function openMenu() {
  render(<AdminMobileNav links={LINKS} />)
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
  return screen.getByRole('navigation').parentElement as HTMLElement
}

describe('AdminMobileNav: lista aberta no celular', () => {
  it('fechada não monta a lista', () => {
    render(<AdminMobileNav links={LINKS} />)

    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('rola quando não cabe: altura máxima = tela menos a barra do topo, com overflow-y', () => {
    // Sem teto, a lista com 13 itens + Sair + links legais passa de 750 px e, em celular
    // baixo, o fim (Equipe, Configurações, Sair) caía fora da tela sem como alcançar.
    const dropdown = openMenu()

    expect(dropdown.className).toContain('max-h-[calc(100dvh-3rem)]')
    expect(dropdown.className).toContain('overflow-y-auto')
    expect(dropdown.className).toContain('overscroll-contain')
  })

  it('o 3rem do teto é a altura da barra do topo e o `top` da lista (h-12 = top-12)', () => {
    const dropdown = openMenu()
    const topbar = screen.getByRole('button', { name: 'Menu' }).closest('div.fixed') as HTMLElement

    expect(topbar.className).toContain('h-12')
    expect(dropdown.className).toContain('top-12')
    expect(dropdown.className).toContain('-3rem)')
  })

  it('todos os itens, o Sair e os links legais estão dentro do contêiner que rola', () => {
    const dropdown = openMenu()

    for (const link of LINKS) {
      expect(dropdown.contains(screen.getByRole('link', { name: link.label }))).toBe(true)
    }
    expect(dropdown.contains(screen.getByRole('button', { name: 'Sair' }))).toBe(true)
    expect(dropdown.contains(screen.getByRole('link', { name: 'Termos de Uso' }))).toBe(true)
  })

  it('o tour continua abrindo e fechando a lista pelos eventos', () => {
    render(<AdminMobileNav links={LINKS} />)

    act(() => {
      window.dispatchEvent(new Event('tour:admin-menu-open'))
    })
    expect(screen.getByRole('navigation')).toBeTruthy()

    act(() => {
      window.dispatchEvent(new Event('tour:admin-menu-close'))
    })
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})
