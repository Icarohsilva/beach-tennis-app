// Caminho de erro do cadastro por convite: a data inválida barra ANTES do signUp, e um aceite
// que falha depois da conta criada mostra o motivo no próprio componente (sem depender de refresh).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const signUp = vi.fn()
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signUp } }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/features/duelos/inviteActions', () => ({ acceptInvite: vi.fn() }))

import { DuelSignupForm } from './DuelSignupForm'
import { acceptInvite } from '@/features/duelos/inviteActions'

const field = (label: string) =>
  screen.getByText(label).parentElement!.querySelector('input,select') as HTMLElement

function fill(birth: string) {
  fireEvent.change(field('Nome completo'), { target: { value: 'Ana Souza' } })
  fireEvent.change(field('E-mail'), { target: { value: 'a@b.com' } })
  fireEvent.change(field('WhatsApp'), { target: { value: '31999998888' } })
  fireEvent.change(field('Sexo'), { target: { value: 'F' } })
  fireEvent.change(field('Senha'), { target: { value: 'segredo1' } })
  fireEvent.change(field('Data de nascimento'), { target: { value: birth } })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: /criar conta e aceitar/i }))
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('DuelSignupForm', () => {
  it('data de nascimento no futuro barra antes de criar a conta', async () => {
    render(<DuelSignupForm token="t" sport="padel" />)
    fill('2999-01-01')
    expect(await screen.findByRole('alert')).toHaveTextContent(/passado/i)
    expect(signUp).not.toHaveBeenCalled()
  })

  it('aceite que falha depois do signUp mostra o erro e deixa tentar de novo', async () => {
    signUp.mockResolvedValue({ data: { session: {} }, error: null })
    vi.mocked(acceptInvite).mockResolvedValue({ error: 'Outra pessoa já aceitou este desafio.' })
    render(<DuelSignupForm token="t" sport="padel" />)
    fill('1990-01-01')
    expect(await screen.findByRole('alert')).toHaveTextContent('Outra pessoa já aceitou este desafio.')
    expect(screen.getByRole('button', { name: /aceitar o desafio/i })).toBeInTheDocument()
    await waitFor(() => expect(signUp).toHaveBeenCalledTimes(1))
  })
})
