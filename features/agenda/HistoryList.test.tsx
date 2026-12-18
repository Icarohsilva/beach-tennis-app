import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HistoryList } from './HistoryList'
import type { HistoryItem } from '@/lib/agenda/history'

const base: HistoryItem = {
  id: 'x', kind: 'aula', date: '2026-12-10', start: '08:00:00', title: 'Beach tennis',
  subtitle: null, sport: null, outcome: 'Presente', href: null,
}

describe('HistoryList', () => {
  it('lista vazia explica o que aparece ali', () => {
    render(<HistoryList items={[]} />)
    expect(screen.getByText('Nada por aqui ainda')).toBeInTheDocument()
  })

  it('agrupa por mês e mostra o desfecho de cada item', () => {
    render(
      <HistoryList
        items={[
          base,
          { ...base, id: 'y', kind: 'torneio', date: '2026-11-20', start: null, title: 'Super 4', outcome: 'Campeão', href: '/torneios/t1' },
        ]}
      />,
    )
    expect(screen.getByRole('region', { name: 'Dezembro de 2026' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Novembro de 2026' })).toBeInTheDocument()
    expect(screen.getByText('Campeão')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Super 4/ })).toHaveAttribute('href', '/torneios/t1')
    expect(screen.queryByRole('link', { name: /Beach tennis/ })).toBeNull()
  })
})
