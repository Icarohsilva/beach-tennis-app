import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { InviteDecision } from './InviteDecision'

afterEach(cleanup)

describe('InviteDecision', () => {
  it('mostra o conteúdo com Recusar e Decidir depois', () => {
    render(<InviteDecision><button>Aceitar o desafio</button></InviteDecision>)
    expect(screen.getByText('Aceitar o desafio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recusar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decidir depois' })).toBeInTheDocument()
  })

  it('recusar diz que ninguém é avisado e dá a volta', () => {
    render(<InviteDecision><button>Aceitar o desafio</button></InviteDecision>)
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(screen.getByText('Desafio recusado')).toBeInTheDocument()
    expect(screen.getByText(/não é avisado/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para o início' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mudei de ideia' }))
    expect(screen.getByText('Aceitar o desafio')).toBeInTheDocument()
  })

  it('decidir depois lembra que o link vale 72 horas', () => {
    render(<InviteDecision><button>Aceitar o desafio</button></InviteDecision>)
    fireEvent.click(screen.getByRole('button', { name: 'Decidir depois' }))
    expect(screen.getByText(/vale por 72 horas/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir para o início' })).toHaveAttribute('href', '/')
  })
})
