// features/retrospectiva/RetroEntryCard.test.tsx
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { RetroEntryCard } from './RetroEntryCard'

afterEach(() => {
  cleanup()
})

describe('RetroEntryCard', () => {
  it('mostra o título "Sua retrospectiva 2026" e o número de treinos', () => {
    render(<RetroEntryCard treinos={12} />)
    expect(screen.getByText('Sua retrospectiva 2026')).toBeInTheDocument()
    expect(screen.getByText('12 treinos')).toBeInTheDocument()
  })

  it('usa o singular com um treino só', () => {
    render(<RetroEntryCard treinos={1} />)
    expect(screen.getByText('1 treino')).toBeInTheDocument()
    expect(screen.queryByText('1 treinos')).not.toBeInTheDocument()
  })

  it('agrupa o milhar em pt-BR (formatInt), sem número cru', () => {
    render(<RetroEntryCard treinos={1234} />)
    expect(screen.getByText('1.234 treinos')).toBeInTheDocument()
  })

  it('o link aponta para /retrospectiva e o <a> CONTÉM o <button> "Ver minha retrospectiva"', () => {
    const { container } = render(<RetroEntryCard treinos={12} />)
    const link = screen.getByRole('link', { name: 'Ver minha retrospectiva' })
    expect(link).toHaveAttribute('href', '/retrospectiva')

    const button = screen.getByRole('button', { name: 'Ver minha retrospectiva' })
    expect(link).toContainElement(button)
    // Um só link no card: a ação é uma, e dois alvos para o mesmo lugar confundem o leitor de tela.
    expect(container.querySelectorAll('a')).toHaveLength(1)
  })

  it('traz o convite em uma linha e não cita marca de terceiros', () => {
    const { container } = render(<RetroEntryCard treinos={5} />)
    expect(screen.getByText('Veja o seu 2026 na arena e compartilhe.')).toBeInTheDocument()
    expect(container.textContent ?? '').not.toMatch(/spotify|wrapped|instagram|strava/i)
  })

  // A base confiável começa em 22/07 (ATTENDANCE_TRACKING_START): o título dos cartões é "Seu 2026
  // na {arena}" e nunca "seu ano". O card da home é a primeira coisa que o aluno lê, então a mesma
  // regra vale aqui: nenhuma frase do card promete o ano inteiro.
  it('não promete o ano inteiro: nada no card diz "ano"', () => {
    const { container } = render(<RetroEntryCard treinos={5} />)
    expect(container.textContent ?? '').not.toMatch(/\bano\b/i)
  })

  it('usa o gradiente de marca de destaque (a cor da arena vem das variáveis brand-*)', () => {
    const { container } = render(<RetroEntryCard treinos={12} />)
    const card = container.firstElementChild as HTMLElement
    expect(card).toHaveClass('bg-gradient-to-br', 'from-brand-600', 'to-brand-800')
  })

  it('segura em 320px: o texto quebra (min-w-0 / break-words) e nada usa justify-between', () => {
    const { container } = render(<RetroEntryCard treinos={12} />)
    expect(container.querySelector('.justify-between')).toBeNull()
    expect(container.querySelector('.truncate')).toBeNull()
    // O botão ocupa a largura do cartão: no celular pequeno não sobra o que estourar.
    const button = screen.getByRole('button', { name: 'Ver minha retrospectiva' })
    expect(button).toHaveClass('w-full')
  })
})
