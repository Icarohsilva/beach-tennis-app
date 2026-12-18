import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AssessmentList } from './AssessmentList'
import type { AssessmentView } from './queries'

const a = (over: Partial<AssessmentView> & { id: string }): AssessmentView => ({
  sport: 'beach_tennis', assessedOn: '2026-12-10', scores: { saque: 4, forehand: 3 },
  notes: null, levelSet: null, evaluatorName: null, ...over,
})

describe('AssessmentList', () => {
  it('sem avaliação mostra o texto recebido', () => {
    render(<AssessmentList items={[]} emptyText="Você ainda não foi avaliado." />)
    expect(screen.getByText('Você ainda não foi avaliado.')).toBeInTheDocument()
  })

  it('mostra notas por habilidade, média, nível definido, comentário e quem avaliou', () => {
    render(
      <AssessmentList
        emptyText="-"
        items={[a({ id: '1', levelSet: 'C', notes: 'Evoluiu no voleio', evaluatorName: 'Prof. Ana' })]}
      />,
    )
    expect(screen.getByRole('meter', { name: 'Saque' })).toHaveAttribute('aria-valuenow', '4')
    expect(screen.getByRole('meter', { name: 'Forehand' })).toHaveAttribute('aria-valuenow', '3')
    expect(screen.getByText('3,5')).toBeInTheDocument()
    expect(screen.getByText(/Nível definido: Nível C/)).toBeInTheDocument()
    expect(screen.getByText('Evoluiu no voleio')).toBeInTheDocument()
    expect(screen.getByText(/Prof\. Ana/)).toBeInTheDocument()
  })

  it('só a mais recente de cada modalidade leva o selo', () => {
    render(
      <AssessmentList
        emptyText="-"
        items={[a({ id: 'novo', assessedOn: '2026-12-10' }), a({ id: 'velho', assessedOn: '2026-09-01' }), a({ id: 'outra', sport: 'futebol', scores: { tecnica: 5 } })]}
      />,
    )
    expect(screen.getAllByText('Mais recente')).toHaveLength(2)
  })

  it('habilidade fora da lista da modalidade não aparece', () => {
    render(<AssessmentList emptyText="-" items={[a({ id: '1', scores: { saque: 5, invasora: 1 } })]} />)
    expect(screen.queryByRole('meter', { name: 'invasora' })).toBeNull()
    expect(screen.getAllByRole('meter')).toHaveLength(1)
  })
})
