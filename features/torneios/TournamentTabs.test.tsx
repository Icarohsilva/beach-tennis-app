import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TournamentTabs } from './TournamentTabs'

describe('TournamentTabs', () => {
  it('três links com ?aba= e só o ativo marcado', () => {
    render(<TournamentTabs active="jogos" />)
    const nav = screen.getByRole('navigation', { name: 'Seções do torneio' })
    const links = Array.from(nav.querySelectorAll('a'))
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Sobre', '?aba=sobre'],
      ['Classificação', '?aba=classificacao'],
      ['Jogos', '?aba=jogos'],
    ])
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, null, 'page'])
  })
})
