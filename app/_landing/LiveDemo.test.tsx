import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { LiveDemo } from './LiveDemo'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const passo = (n: number) => screen.getByRole('button', { name: new RegExp(`^Passo ${n}:`) })

describe('demo clicável da landing', () => {
  it('começa no passo 1 pedindo a ação do dono: criar a turma', () => {
    render(<LiveDemo />)
    expect(screen.getByRole('button', { name: /Criar turma/ })).toBeTruthy()
  })

  it('não anda sozinha: sem clique, continua no passo 1', () => {
    vi.useFakeTimers()
    render(<LiveDemo />)
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByRole('button', { name: /Criar turma/ })).toBeTruthy()
  })

  it('o aluno só agenda depois de a turma existir', () => {
    render(<LiveDemo />)
    fireEvent.click(passo(2))
    expect(screen.queryByRole('button', { name: /^Agendar/ })).toBeNull()
    expect(screen.getByText(/Crie a turma no passo 1/)).toBeTruthy()
  })

  it('percorre o fluxo inteiro: turma, agendamento, check-in Wellhub e Pix', () => {
    render(<LiveDemo />)

    fireEvent.click(screen.getByRole('button', { name: /Criar turma/ }))
    expect(screen.getByText(/Turma criada/)).toBeTruthy()

    fireEvent.click(passo(2))
    fireEvent.click(screen.getByRole('button', { name: /^Agendar Funcional/ }))
    expect(screen.getByText(/Agendado/)).toBeTruthy()
    expect(screen.getByText(/restam 7 vagas/)).toBeTruthy()

    fireEvent.click(passo(3))
    fireEvent.click(screen.getByRole('button', { name: /Simular check-in Wellhub/ }))
    expect(screen.getByText(/Presença confirmada/)).toBeTruthy()

    fireEvent.click(passo(4))
    fireEvent.click(screen.getByRole('button', { name: /Receber Pix/ }))
    expect(screen.getByText(/entrou hoje/)).toBeTruthy()
  })

  it('o check-in exige o agendamento, e o Pix exige a presença', () => {
    render(<LiveDemo />)
    fireEvent.click(screen.getByRole('button', { name: /Criar turma/ }))
    fireEvent.click(passo(3))
    expect(screen.queryByRole('button', { name: /Simular check-in Wellhub/ })).toBeNull()
    fireEvent.click(passo(4))
    expect(screen.queryByRole('button', { name: /Receber Pix/ })).toBeNull()
  })

  it('Recomeçar volta ao início', () => {
    render(<LiveDemo />)
    fireEvent.click(screen.getByRole('button', { name: /Criar turma/ }))
    fireEvent.click(screen.getByRole('button', { name: /Recomeçar/ }))
    expect(screen.getByRole('button', { name: /Criar turma/ })).toBeTruthy()
  })

  it('avisa que os dados são de exemplo', () => {
    render(<LiveDemo />)
    expect(screen.getByText(/dados de exemplo/i)).toBeTruthy()
  })
})
