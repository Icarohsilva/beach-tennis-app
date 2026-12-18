// Ranking: os filtros oferecem Simples, Dupla e Mista e cada link guarda os outros filtros.
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { DuelRankingFilters } from './DuelRankingList'

afterEach(cleanup)

describe('DuelRankingFilters', () => {
  it('oferece Simples, Dupla e Mista, com o atual marcado', () => {
    render(<DuelRankingFilters sport="padel" format="doubles" scopeKey="cidade" city="Recife" arenas={[]} />)
    const simples = screen.getByRole('link', { name: /^simples$/i })
    const dupla = screen.getByRole('link', { name: /^dupla$/i })
    const mista = screen.getByRole('link', { name: /^mista$/i })
    expect(simples).toHaveAttribute('href', '/liga/duelos?esporte=padel&recorte=cidade')
    expect(dupla).toHaveAttribute('href', '/liga/duelos?esporte=padel&formato=dupla&recorte=cidade')
    expect(mista).toHaveAttribute('href', '/liga/duelos?esporte=padel&formato=mista&recorte=cidade')
    expect(dupla).toHaveAttribute('aria-current', 'page')
    expect(simples).not.toHaveAttribute('aria-current')
    expect(screen.queryByText(/em breve/i)).toBeNull()
  })

  it('trocar de esporte ou recorte mantém o formato', () => {
    render(<DuelRankingFilters sport="padel" format="mixed" scopeKey="br" city="Recife" arenas={[]} />)
    expect(screen.getByRole('link', { name: /tênis$/i })).toHaveAttribute('href', '/liga/duelos?esporte=tenis&formato=mista')
    expect(screen.getByRole('link', { name: 'Recife' })).toHaveAttribute(
      'href',
      '/liga/duelos?esporte=padel&formato=mista&recorte=cidade',
    )
  })
})
