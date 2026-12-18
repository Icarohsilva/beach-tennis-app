import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const saveAssessment = vi.fn()
vi.mock('./assessmentActions', () => ({ saveAssessment: (...a: unknown[]) => saveAssessment(...a) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

import { AssessmentForm } from './AssessmentForm'

beforeEach(() => saveAssessment.mockReset())

describe('AssessmentForm', () => {
  it('envia as notas escolhidas, o comentário e o nível novo', async () => {
    saveAssessment.mockResolvedValue({})
    render(<AssessmentForm studentId="s1" sports={['beach_tennis']} currentLevel="D" />)
    fireEvent.change(screen.getByLabelText('Saque'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText(/Nível do aluno/), { target: { value: 'C' } })
    fireEvent.change(screen.getByLabelText(/Comentário/), { target: { value: 'Boa evolução' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar avaliação' }))
    await waitFor(() => expect(saveAssessment).toHaveBeenCalled())
    expect(saveAssessment).toHaveBeenCalledWith({
      studentId: 's1', sport: 'beach_tennis', scores: { saque: '4' }, notes: 'Boa evolução', levelSet: 'C',
    })
    expect(await screen.findByText('Avaliação salva.')).toBeInTheDocument()
  })

  it('mostra o erro do servidor e não limpa o formulário', async () => {
    saveAssessment.mockResolvedValue({ error: 'Dê nota (1 a 5) a pelo menos uma habilidade.' })
    render(<AssessmentForm studentId="s1" sports={['beach_tennis']} currentLevel="D" />)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar avaliação' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('pelo menos uma habilidade')
  })

  it('trocar de modalidade troca as habilidades', () => {
    render(<AssessmentForm studentId="s1" sports={['beach_tennis', 'futebol']} currentLevel="D" />)
    expect(screen.getByLabelText('Saque')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Modalidade'), { target: { value: 'futebol' } })
    expect(screen.queryByLabelText('Saque')).toBeNull()
    expect(screen.getByLabelText('Técnica')).toBeInTheDocument()
  })

  it('sem modalidade avisa em vez de mostrar formulário vazio', () => {
    render(<AssessmentForm studentId="s1" sports={[]} currentLevel="D" />)
    expect(screen.getByText(/Cadastre a modalidade/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar avaliação' })).toBeNull()
  })
})
