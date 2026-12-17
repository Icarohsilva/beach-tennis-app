import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LigaDuelosTabs } from './LigaDuelosTabs'

describe('LigaDuelosTabs', () => {
  it('duelos ativo: marca Duelos com aria-current e aponta os dois destinos', () => {
    render(<LigaDuelosTabs active="duelos" />)
    const duelos = screen.getByRole('link', { name: 'Duelos' })
    const liga = screen.getByRole('link', { name: 'Liga' })
    expect(duelos).toHaveAttribute('aria-current', 'page')
    expect(liga).not.toHaveAttribute('aria-current')
    expect(duelos).toHaveAttribute('href', '/liga/duelos')
    expect(liga).toHaveAttribute('href', '/liga')
  })

  it('liga ativa: marca Liga', () => {
    render(<LigaDuelosTabs active="liga" />)
    expect(screen.getByRole('link', { name: 'Liga' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Duelos' })).not.toHaveAttribute('aria-current')
  })

  it('alvo de toque de pelo menos 44px', () => {
    render(<LigaDuelosTabs active="liga" />)
    for (const a of screen.getAllByRole('link')) expect(a.className).toContain('min-h-[44px]')
  })
})
