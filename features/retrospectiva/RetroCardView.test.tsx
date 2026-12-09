// features/retrospectiva/RetroCardView.test.tsx
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, act, within } from '@testing-library/react'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import { parseCountable, RetroCardView } from './RetroCardView'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const cardWith = (stats: RetroCard['stats'], extra: Partial<RetroCard> = {}): RetroCard => ({
  kind: 'treinos',
  eyebrow: 'Seus treinos',
  headline: 'Dias em que você treinou',
  stats,
  ...extra,
})

/** O número que a pessoa VÊ: o texto do item, sem o duplicado só para leitor de tela. */
function visibleValue(item: HTMLElement): string {
  const hidden = item.querySelector('[aria-hidden="true"]')
  return (hidden ?? item.querySelector('div'))?.textContent ?? ''
}

describe('parseCountable', () => {
  it('lê inteiro puro e inteiro agrupado em pt-BR', () => {
    expect(parseCountable('34')).toBe(34)
    expect(parseCountable('1.234')).toBe(1234)
    expect(parseCountable('1.234.567')).toBe(1234567)
  })

  it('não conta o que não é inteiro: nomes, horas, decimais e agrupamento malformado', () => {
    for (const value of ['terça-feira', '19h', 'setembro', '3,5', '12.34', '1.2345', '.123', '', '1 234']) {
      expect(parseCountable(value)).toBeNull()
    }
  })
})

describe('RetroCardView: degrau de celular baixo', () => {
  it('o deck passa ao degrau compacto a 720 px de altura (nenhum 700 sobra)', () => {
    // 701 a 717 px, com a arena de 50 letras, o resumo invadia a faixa do Compartilhar.
    // Cada degrau de manchete (até 26, até 46 e mais letras) e de número (1, 2 e 3+
    // estatísticas, curto e longo) escreve as próprias classes: rende todos.
    const manchetes = ['Dias que você treinou', 'Meu 2026 na Arena Beach Tennis Sol', 'Meu 2026 na Arena Beach Tennis e Vôlei de Praia Costa Azul']
    const valores = [['34'], ['34', 'quarta-feira'], ['34', '12', '5'], ['quarta-feira', 'setembro', '19h', '1']]
    let html = ''
    for (const headline of manchetes) {
      for (const values of valores) {
        const stats = values.map((value) => ({ value, label: 'treinos' }))
        const { container, unmount } = render(
          <RetroCardView animate={false} card={cardWith(stats, { headline, note: '22 jul a 8 dez' })} />,
        )
        html += container.innerHTML
        unmount()
      }
    }

    expect(html).toContain('[@media(max-height:720px)]')
    expect(html).not.toContain('max-height:700px')
    // Todo o degrau compacto mudou junto: nenhum limite de altura diferente de 720.
    const limites = Array.from(html.matchAll(/max-height:(\d+)px/g), (m) => m[1])
    expect(limites.length).toBeGreaterThan(50)
    expect(new Set(limites)).toEqual(new Set(['720']))
  })

  it('a grade do dono não usa a altura da janela (mede pela largura da própria caixa)', () => {
    const { container } = render(
      <RetroCardView
        animate={false}
        layout="grid"
        card={cardWith([{ value: '34', label: 'treinos' }], { note: '22 jul a 8 dez' })}
      />,
    )

    expect(container.innerHTML).not.toContain('max-height')
  })
})

describe('RetroCardView: conteúdo', () => {
  it('mostra eyebrow, manchete, estatísticas e nota', () => {
    render(
      <RetroCardView
        animate={false}
        card={cardWith([{ value: '34', label: 'treinos' }], { note: '22 jul a 8 dez' })}
      />,
    )
    expect(screen.getByText('Seus treinos')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Dias em que você treinou' })).toBeTruthy()
    expect(screen.getByText('34')).toBeTruthy()
    expect(screen.getByText('treinos')).toBeTruthy()
    expect(screen.getByText('22 jul a 8 dez')).toBeTruthy()
  })

  it('cartão sem estatísticas (a abertura) não desenha lista', () => {
    render(<RetroCardView animate card={cardWith([])} />)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('quatro estatísticas viram quatro itens da lista, na ordem', () => {
    const stats = [
      { value: '10', label: 'treinos' },
      { value: '20', label: 'presenças confirmadas' },
      { value: '30', label: 'check-ins realizados' },
      { value: 'março', label: 'mês mais forte' },
    ]
    render(<RetroCardView animate={false} card={cardWith(stats)} />)
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual([
      '10treinos',
      '20presenças confirmadas',
      '30check-ins realizados',
      'marçomês mais forte',
    ])
  })
})

describe('RetroCardView: contagem dos números', () => {
  it('sem animate, o valor final aparece de uma vez, sem duplicar o texto', () => {
    vi.useFakeTimers()
    render(<RetroCardView animate={false} card={cardWith([{ value: '1.234', label: 'treinos' }])} />)
    expect(screen.getAllByText('1.234')).toHaveLength(1)
  })

  it('com animate, o inteiro agrupado ("1.234") conta de 0 e termina no valor exato', () => {
    vi.useFakeTimers()
    render(<RetroCardView animate card={cardWith([{ value: '1.234', label: 'treinos' }])} />)
    const item = screen.getByRole('listitem')

    // Começa em zero, mas o valor final já está disponível para o leitor de tela.
    expect(visibleValue(item)).toBe('0')
    expect(within(item).getByText('1.234')).toHaveClass('sr-only')

    // No meio do caminho o número visível sobe e já usa o separador de milhar.
    act(() => {
      vi.advanceTimersByTime(450)
    })
    const mid = Number(visibleValue(item).replace(/\./g, ''))
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(1234)

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    // Acabou: um único "1.234", já sem o par de leitor de tela.
    expect(screen.getAllByText('1.234')).toHaveLength(1)
    expect(visibleValue(item)).toBe('1.234')
  })

  it('o inteiro simples também conta, e a ordem é crescente', () => {
    vi.useFakeTimers()
    render(<RetroCardView animate card={cardWith([{ value: '120', label: 'treinos' }])} />)
    const item = screen.getByRole('listitem')
    const seen: number[] = []
    for (let i = 0; i < 6; i++) {
      act(() => {
        vi.advanceTimersByTime(150)
      })
      seen.push(Number(visibleValue(item).replace(/\./g, '')))
    }
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    expect(seen[seen.length - 1]).toBe(120)
  })

  it('valor que não é número ("terça-feira", "19h") aparece como veio, sem contagem', () => {
    vi.useFakeTimers()
    render(
      <RetroCardView
        animate
        card={cardWith([
          { value: 'terça-feira', label: 'dia favorito' },
          { value: '19h', label: 'horário favorito' },
        ])}
      />,
    )
    expect(screen.getAllByText('terça-feira')).toHaveLength(1)
    expect(screen.getAllByText('19h')).toHaveLength(1)
    expect(screen.queryByText('0')).toBeNull()
  })

  it('trocar animate para falso no meio da contagem mostra o valor final na hora', () => {
    vi.useFakeTimers()
    const card = cardWith([{ value: '1.234', label: 'treinos' }])
    const { rerender } = render(<RetroCardView animate card={card} />)
    act(() => {
      vi.advanceTimersByTime(200)
    })
    rerender(<RetroCardView animate={false} card={card} />)
    expect(screen.getAllByText('1.234')).toHaveLength(1)
  })

  it('desmontar no meio da contagem cancela o quadro pendente', () => {
    vi.useFakeTimers()
    const cancel = vi.spyOn(window, 'cancelAnimationFrame')
    const { unmount } = render(<RetroCardView animate card={cardWith([{ value: '50', label: 'treinos' }])} />)
    act(() => {
      vi.advanceTimersByTime(100)
    })
    unmount()
    expect(cancel).toHaveBeenCalled()
  })
})
