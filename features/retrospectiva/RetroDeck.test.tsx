// features/retrospectiva/RetroDeck.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react'
import type { RetroCard } from '@/lib/retrospectiva/cards'

vi.mock('@/lib/retrospectiva/share', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/retrospectiva/share')>()),
  shareCardImage: vi.fn(),
}))

import { shareCardImage } from '@/lib/retrospectiva/share'
import { RetroDeck } from './RetroDeck'

const shareMock = vi.mocked(shareCardImage)
const fetchMock = vi.fn()

const CARDS: RetroCard[] = [
  { kind: 'abertura', eyebrow: 'Olá, Ana', headline: 'Seu 2026 na Arena Sol', stats: [], note: '22 jul a 8 dez' },
  {
    kind: 'treinos',
    eyebrow: 'Seus treinos',
    headline: 'Dias em que você treinou',
    stats: [{ value: '1.234', label: 'treinos' }],
  },
  {
    kind: 'resumo',
    eyebrow: 'Resumo',
    headline: 'Meu 2026 na Arena Sol',
    stats: [
      { value: '1.234', label: 'treinos' },
      { value: 'terça-feira', label: 'dia favorito' },
    ],
  },
]

/** `matchMedia` de mentira, com um botão para o teste mudar a preferência e avisar quem ouve. */
function mockMotionPreference(reduced: boolean) {
  const state = { reduced }
  const listeners = new Set<() => void>()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? state.reduced : false,
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })),
  })
  return {
    set(next: boolean) {
      state.reduced = next
      act(() => listeners.forEach((listener) => listener()))
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  shareMock.mockReset()
  shareMock.mockResolvedValue('shared')
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', fetchMock)
  mockMotionPreference(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(window, 'matchMedia')
})

const proximo = () => screen.getByRole('button', { name: 'Próximo cartão' })
const anterior = () => screen.getByRole('button', { name: 'Cartão anterior' })
const heading = () => screen.getByRole('heading', { level: 2 }).textContent
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

/** Toque rápido: o dedo desce, sobe e o navegador dispara o click. */
function tap(zone: HTMLElement, heldMs = 80) {
  fireEvent.pointerDown(zone)
  advance(heldMs)
  fireEvent.pointerUp(zone)
  fireEvent.click(zone)
}

describe('RetroDeck: estrutura', () => {
  it('mostra a manchete do primeiro cartão e um segmento de progresso por cartão', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    const progress = screen.getByTestId('retro-progress')
    expect(progress.children).toHaveLength(CARDS.length)
    // Decorativo: quem usa leitor de tela ouve o texto, não as barras.
    expect(progress).toHaveAttribute('aria-hidden', 'true')
  })

  it('anuncia a posição por texto: "Cartão 1 de 3", e atualiza ao navegar', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(screen.getByText('Cartão 1 de 3')).toBeTruthy()
    fireEvent.click(proximo())
    expect(screen.getByText('Cartão 2 de 3')).toBeTruthy()
  })

  it('sem cartões não desenha nada (e não quebra)', () => {
    const { container } = render(<RetroDeck cards={[]} scope="aluno" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('o deck é uma região nomeada', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(screen.getByRole('region', { name: 'Retrospectiva 2026' })).toBeTruthy()
  })
})

describe('RetroDeck: navegação por toque', () => {
  it('"Próximo cartão" avança e "Cartão anterior" volta', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
    fireEvent.click(proximo())
    expect(heading()).toBe('Meu 2026 na Arena Sol')
    fireEvent.click(anterior())
    expect(heading()).toBe('Dias em que você treinou')
  })

  it('no primeiro cartão "anterior" não faz nada, e no último "próximo" também não', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(anterior()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(anterior())
    expect(heading()).toBe('Seu 2026 na Arena Sol')

    fireEvent.click(proximo())
    fireEvent.click(proximo())
    expect(proximo()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(proximo())
    expect(heading()).toBe('Meu 2026 na Arena Sol')
    expect(screen.getByText('Cartão 3 de 3')).toBeTruthy()
  })

  it('as setas do teclado navegam pelo deck', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const deck = screen.getByRole('region', { name: 'Retrospectiva 2026' })
    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(heading()).toBe('Dias em que você treinou')
    fireEvent.keyDown(deck, { key: 'ArrowLeft' })
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    fireEvent.keyDown(deck, { key: 'ArrowLeft' })
    expect(heading()).toBe('Seu 2026 na Arena Sol')
  })

  it('um toque rápido (soltar em até 250 ms) navega', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    tap(proximo(), 100)
    expect(heading()).toBe('Dias em que você treinou')
    tap(anterior(), 250)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
  })
})

describe('RetroDeck: avanço automático e pausa', () => {
  it('avança sozinho aos 6000 ms, para no último cartão e não volta ao começo', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(5999)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    advance(1)
    expect(heading()).toBe('Dias em que você treinou')
    advance(6000)
    expect(heading()).toBe('Meu 2026 na Arena Sol')
    advance(120_000)
    expect(heading()).toBe('Meu 2026 na Arena Sol')
    expect(screen.getByText('Cartão 3 de 3')).toBeTruthy()
  })

  it('navegar à mão reinicia os 6000 ms do cartão novo', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(4000)
    fireEvent.click(proximo())
    advance(5999)
    expect(heading()).toBe('Dias em que você treinou')
    advance(1)
    expect(heading()).toBe('Meu 2026 na Arena Sol')
  })

  it('segurar o ponteiro pausa; soltar depois de um toque longo retoma de onde parou, sem navegar', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(4000)
    fireEvent.pointerDown(proximo())
    advance(30_000)
    expect(heading()).toBe('Seu 2026 na Arena Sol')

    fireEvent.pointerUp(proximo())
    // O click que o navegador dispara depois de segurar não pode virar navegação.
    fireEvent.click(proximo())
    expect(heading()).toBe('Seu 2026 na Arena Sol')

    // Sobravam 2000 ms dos 6000: o tempo parado não contou.
    advance(1999)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    advance(1)
    expect(heading()).toBe('Dias em que você treinou')
  })

  it('um "segurei" que ficou sem click não engole a ativação seguinte pelo teclado', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.pointerDown(proximo())
    advance(600)
    fireEvent.pointerUp(proximo())
    // Sem click (alguns navegadores não o disparam depois de um gesto longo).
    fireEvent.keyDown(proximo(), { key: 'Enter' })
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
  })

  it('um toque longo no "anterior" também só pausa', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    fireEvent.pointerDown(anterior())
    advance(600)
    fireEvent.pointerUp(anterior())
    fireEvent.click(anterior())
    expect(heading()).toBe('Dias em que você treinou')
  })

  it.each(['pointerCancel', 'pointerLeave'] as const)(
    '%s retoma o tempo sem navegar',
    (evento) => {
      render(<RetroDeck cards={CARDS} scope="aluno" />)
      fireEvent.pointerDown(proximo())
      advance(20_000)
      expect(heading()).toBe('Seu 2026 na Arena Sol')
      fireEvent[evento](proximo())
      expect(heading()).toBe('Seu 2026 na Arena Sol')
      advance(5999)
      expect(heading()).toBe('Seu 2026 na Arena Sol')
      advance(1)
      expect(heading()).toBe('Dias em que você treinou')
    },
  )

  it('com a aba em segundo plano o tempo não corre', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    let hidden = true
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    advance(60_000)
    expect(heading()).toBe('Seu 2026 na Arena Sol')

    hidden = false
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    advance(6000)
    expect(heading()).toBe('Dias em que você treinou')
    Reflect.deleteProperty(document, 'hidden')
  })

  it('o segmento do cartão atual anima e pausa junto com o tempo', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const [first, second] = Array.from(screen.getByTestId('retro-progress').children).map(
      (segment) => segment.firstElementChild as HTMLElement,
    )
    expect(first.style.animationName).toBe('retro-progress')
    expect(first.style.animationPlayState).toBe('running')
    expect(second.style.animationName).toBe('')

    fireEvent.pointerDown(proximo())
    expect(first.style.animationPlayState).toBe('paused')
    fireEvent.pointerLeave(proximo())
    expect(first.style.animationPlayState).toBe('running')
  })

  it('cartões já vistos ficam cheios, e o último cheio (nada mais avança)', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const fills = () =>
      Array.from(screen.getByTestId('retro-progress').children).map(
        (segment) => (segment.firstElementChild as HTMLElement).style.transform,
      )
    fireEvent.click(proximo())
    expect(fills()[0]).toBe('scaleX(1)')
    fireEvent.click(proximo())
    expect(fills()).toEqual(['scaleX(1)', 'scaleX(1)', 'scaleX(1)'])
  })
})

describe('RetroDeck: movimento reduzido', () => {
  it('sem animação: não avança sozinho e o segmento atual já aparece cheio', () => {
    mockMotionPreference(true)
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(120_000)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    const first = screen.getByTestId('retro-progress').children[0].firstElementChild as HTMLElement
    expect(first.style.animationName).toBe('')
    expect(first.style.transform).toBe('scaleX(1)')
  })

  it('os números já aparecem finais, sem contagem', () => {
    mockMotionPreference(true)
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    expect(screen.getAllByText('1.234')).toHaveLength(1)
    expect(screen.queryByText('0')).toBeNull()
  })

  it('a navegação por toque continua funcionando', () => {
    mockMotionPreference(true)
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
  })

  it('mudar a preferência no meio do uso para o avanço automático', () => {
    const motion = mockMotionPreference(false)
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(3000)
    motion.set(true)
    advance(120_000)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
  })

  it('sem matchMedia (ambiente que não o tem) o deck monta e anima', () => {
    Reflect.deleteProperty(window, 'matchMedia')
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(6000)
    expect(heading()).toBe('Dias em que você treinou')
  })
})

describe('RetroDeck: contagem dos números', () => {
  it('o cartão novo conta de 0 e termina no valor, mesmo agrupado ("1.234")', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    const item = screen.getByRole('listitem')
    expect(within(item).getByText('1.234')).toHaveClass('sr-only')
    expect(item.querySelector('[aria-hidden="true"]')?.textContent).toBe('0')
    advance(1000)
    expect(screen.getAllByText('1.234')).toHaveLength(1)
  })

  it('valor que não é número aparece como veio desde o primeiro quadro', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    fireEvent.click(proximo())
    expect(screen.getAllByText('terça-feira')).toHaveLength(1)
  })
})

describe('RetroDeck: compartilhar', () => {
  it('o botão compartilha a imagem do cartão atual', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar este cartão' }))
    expect(shareMock).toHaveBeenCalledWith('/api/retrospectiva/card/abertura', 'retrospectiva-2026-abertura.png')

    fireEvent.click(proximo())
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar este cartão' }))
    expect(shareMock).toHaveBeenLastCalledWith('/api/retrospectiva/card/treinos', 'retrospectiva-2026-treinos.png')
  })

  it('no escopo da arena a URL leva ?escopo=arena', () => {
    render(<RetroDeck cards={CARDS} scope="arena" />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar este cartão' }))
    expect(shareMock).toHaveBeenCalledWith(
      '/api/retrospectiva/card/abertura?escopo=arena',
      'retrospectiva-2026-abertura.png',
    )
  })

  it('apertar "Compartilhar" não navega pelo deck', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const share = screen.getByRole('button', { name: 'Compartilhar este cartão' })
    fireEvent.pointerDown(share)
    fireEvent.pointerUp(share)
    fireEvent.click(share)
    expect(heading()).toBe('Seu 2026 na Arena Sol')
    expect(screen.getByText('Cartão 1 de 3')).toBeTruthy()
  })
})

describe('RetroDeck: cache da imagem', () => {
  const urls = () => fetchMock.mock.calls.map((call) => call[0])

  it('ao abrir, aquece a imagem do cartão atual e a do próximo', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(urls()).toEqual(['/api/retrospectiva/card/abertura', '/api/retrospectiva/card/treinos'])
    expect(fetchMock).toHaveBeenCalledWith('/api/retrospectiva/card/abertura', { credentials: 'same-origin' })
  })

  it('cada URL é aquecida uma vez só, mesmo indo e voltando', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(proximo())
    expect(urls()).toEqual([
      '/api/retrospectiva/card/abertura',
      '/api/retrospectiva/card/treinos',
      '/api/retrospectiva/card/resumo',
    ])
    fireEvent.click(anterior())
    fireEvent.click(proximo())
    fireEvent.click(proximo())
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('no escopo da arena aquece a URL da arena, nunca a do aluno', () => {
    render(<RetroDeck cards={CARDS} scope="arena" />)
    expect(urls()).toEqual([
      '/api/retrospectiva/card/abertura?escopo=arena',
      '/api/retrospectiva/card/treinos?escopo=arena',
    ])
  })

  it('falha ao aquecer (rede, 401, fetch que lança) não derruba o deck nem vira erro solto', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(heading()).toBe('Seu 2026 na Arena Sol')

    fetchMock.mockImplementation(() => {
      throw new TypeError('fetch quebrado')
    })
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
  })
})
