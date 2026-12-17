// O "Entrar" só habilita com aceite, ao menos um esporte e data válida; a idade nunca aparece.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@/components/ui/NavigationProgress', () => ({ startNavigation: vi.fn() }))
vi.mock('@/features/duelos/profileActions', () => ({ enterDuelos: vi.fn() }))

import { EnterDuelosForm } from './EnterDuelosForm'
import { enterDuelos } from '@/features/duelos/profileActions'
import { DUEL_PUBLIC_FIELDS, DUEL_TERMS_VERSION } from '@/lib/duelos/consent'

const birth = () => screen.getByLabelText('Data de nascimento')
const submit = () => screen.getByRole('button', { name: /entrar/i })

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('EnterDuelosForm', () => {
  it('lista os campos públicos e a versão dos termos', () => {
    render(<EnterDuelosForm state="never" initialSports={[]} />)
    for (const f of DUEL_PUBLIC_FIELDS) expect(screen.getByText(f)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(DUEL_TERMS_VERSION))).toBeInTheDocument()
  })

  it('só habilita com aceite, esporte e data', () => {
    render(<EnterDuelosForm state="never" initialSports={[]} />)
    expect(submit()).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /padel/i }))
    expect(submit()).toBeDisabled()
    fireEvent.change(birth(), { target: { value: '1990-05-01' } })
    expect(submit()).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(submit()).toBeEnabled()
    // sem esporte volta a travar
    fireEvent.click(screen.getByRole('button', { name: /padel/i }))
    expect(submit()).toBeDisabled()
  })

  it('data no futuro trava e explica, sem mostrar idade', () => {
    render(<EnterDuelosForm state="never" initialSports={['padel']} />)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(birth(), { target: { value: '2999-01-01' } })
    expect(submit()).toBeDisabled()
    expect(screen.getByText(/passado/i)).toBeInTheDocument()
    fireEvent.change(birth(), { target: { value: '1990-05-01' } })
    expect(screen.queryByText(/\banos\b/i)).toBeNull()
  })

  it('envia a versão corrente e vai para a home dos Duelos', async () => {
    vi.mocked(enterDuelos).mockResolvedValue({})
    render(<EnterDuelosForm state="left" initialSports={['beach_tennis']} />)
    fireEvent.change(birth(), { target: { value: '1990-05-01' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(submit())
    await waitFor(() => expect(push).toHaveBeenCalledWith('/liga/duelos'))
    expect(enterDuelos).toHaveBeenCalledWith({
      sports: ['beach_tennis'],
      birthDate: '1990-05-01',
      acceptedTermsVersion: DUEL_TERMS_VERSION,
    })
  })

  it('mostra o erro do servidor', async () => {
    vi.mocked(enterDuelos).mockResolvedValue({ error: 'Cadastros de dependentes não entram nos Duelos.' })
    render(<EnterDuelosForm state="never" initialSports={['padel']} />)
    fireEvent.change(birth(), { target: { value: '1990-05-01' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(submit())
    expect(await screen.findByRole('alert')).toHaveTextContent('dependentes')
    expect(push).not.toHaveBeenCalled()
  })
})
