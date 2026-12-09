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
import { focusSilently } from './programmaticFocus'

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
  focusVisible = true
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':focus-visible' ? focusVisible : matchesOriginal.call(this, selector)
  })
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
  vi.mocked(Element.prototype.matches).mockRestore()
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

/** Deixa as promises pendentes (o `shareCardImage` mockado) terminarem dentro de `act`. */
const settle = () =>
  act(async () => {
    await Promise.resolve()
  })

/** O botão de compartilhar do deck. */
const compartilhar = () => screen.getByRole('button', { name: 'Compartilhar este cartão' })

/**
 * O `:focus-visible` do jsdom depende de estado interno (resultado diferente conforme o que
 * rodou antes), então o teste o controla: foco de teclado por padrão, e `focoPorPonteiro()`
 * simula o clique/toque que o Chrome também foca mas NÃO marca como `:focus-visible`.
 * Quem de fato decide isso é o navegador; a sonda em Chromium real cobre esse lado.
 */
let focusVisible = true
const matchesOriginal = Element.prototype.matches

/** Foca como o teclado faria. */
const focarPorTeclado = (el: HTMLElement) =>
  act(() => {
    el.focus()
  })

/** Daqui em diante o foco chega como se viesse de clique ou toque. */
function focoPorPonteiro() {
  focusVisible = false
}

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
  it('o botão compartilha a imagem do cartão atual', async () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(screen.getByRole('button', { name: 'Compartilhar este cartão' }))
    expect(shareMock).toHaveBeenCalledWith('/api/retrospectiva/card/abertura', 'retrospectiva-2026-abertura.png')
    // Deixa o primeiro compartilhamento terminar: com um em andamento o botão não aceita outro.
    await settle()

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

describe('RetroDeck: rodapé não engole toques', () => {
  // O jsdom não tem hit-testing: o que dá para travar aqui é a ESTRUTURA. Num navegador
  // real (Chromium, 320x568 e 375x812) o `elementFromPoint` da faixa de baixo cai nas zonas
  // de navegação, e é isso que esta estrutura garante.
  it('só o botão de compartilhar recebe toque: o rodapé e o contêiner de dentro ignoram', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const region = screen.getByRole('region', { name: 'Retrospectiva 2026' })
    const botao = compartilhar()
    expect(botao.className).toContain('pointer-events-auto')

    const ancestrais: HTMLElement[] = []
    for (let el = botao.parentElement; el && el !== region; el = el.parentElement) ancestrais.push(el)
    expect(ancestrais.length).toBeGreaterThanOrEqual(2)
    for (const el of ancestrais) expect(el.className).not.toContain('pointer-events-auto')

    // O rodapé (filho direto do deck) e o contêiner que centraliza o botão: ambos "none".
    const rodape = ancestrais[ancestrais.length - 1]
    expect(rodape.parentElement).toBe(region)
    expect(rodape.className).toContain('pointer-events-none')
    const centralizador = botao.parentElement?.parentElement
    expect(centralizador?.className).toContain('pointer-events-none')
    expect(centralizador?.className).toContain('justify-center')
  })

  it('a mensagem de status também não captura toque', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(screen.getByRole('status').className).not.toContain('pointer-events-auto')
  })
})

describe('RetroDeck: botão de compartilhar entre cartões', () => {
  it('é o MESMO elemento depois de trocar de cartão, à mão ou sozinho', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const antes = compartilhar()
    fireEvent.click(proximo())
    expect(compartilhar()).toBe(antes)
    advance(6000)
    expect(heading()).toBe('Meu 2026 na Arena Sol')
    expect(compartilhar()).toBe(antes)
  })

  it('mantém o foco depois de avançar à mão', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const botao = compartilhar()
    focarPorTeclado(botao)
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
    expect(document.activeElement).toBe(botao)
  })

  it('mantém o foco depois do avanço automático (foco de clique não pausa o deck)', () => {
    focoPorPonteiro()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const botao = compartilhar()
    focarPorTeclado(botao)
    advance(6000)
    expect(heading()).toBe('Dias em que você treinou')
    expect(document.activeElement).toBe(botao)
  })
})

describe('RetroDeck: pausa por foco de teclado', () => {
  const posicao = () => screen.getByText(/^Cartão \d de 3$/).textContent

  it('com o foco dentro do deck o avanço automático não dispara; ao sair, retoma de onde parou', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(4000)
    focarPorTeclado(compartilhar())
    advance(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')

    act(() => {
      compartilhar().blur()
    })
    // Sobravam 2000 ms: o tempo com foco não contou.
    advance(1999)
    expect(posicao()).toBe('Cartão 1 de 3')
    advance(1)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('passar o foco de um controle do deck para outro não retoma o relógio', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const fill = screen.getByTestId('retro-progress').children[0].firstElementChild as HTMLElement
    focarPorTeclado(compartilhar())
    fireEvent.focusOut(compartilhar(), { relatedTarget: proximo() })
    // Entre o blur e o foco seguinte o relógio não chega a retomar (o foco só trocou de lugar).
    expect(fill.style.animationPlayState).toBe('paused')
    focarPorTeclado(proximo())
    advance(60_000)
    expect(posicao()).toBe('Cartão 1 de 3')
  })

  it('foco que veio de clique ou toque não pausa (o Chrome foca o botão tocado)', () => {
    focoPorPonteiro()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    focarPorTeclado(proximo())
    advance(6000)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('apertar uma tecla dentro do deck pausa, mesmo com o foco vindo do clique', () => {
    focoPorPonteiro()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    focarPorTeclado(proximo())
    fireEvent.keyDown(proximo(), { key: 'ArrowRight' })
    expect(posicao()).toBe('Cartão 2 de 3')
    advance(120_000)
    expect(posicao()).toBe('Cartão 2 de 3')
    act(() => {
      proximo().blur()
    })
    advance(6000)
    expect(posicao()).toBe('Cartão 3 de 3')
  })

  it('compõe com o segurar: qualquer uma das razões basta para pausar', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    focarPorTeclado(compartilhar())
    fireEvent.pointerDown(proximo())
    fireEvent.pointerLeave(proximo())
    // Soltou o dedo, mas o foco continua dentro.
    advance(60_000)
    expect(posicao()).toBe('Cartão 1 de 3')

    fireEvent.pointerDown(proximo())
    act(() => {
      compartilhar().blur()
    })
    // Saiu o foco, mas o dedo continua segurando.
    advance(60_000)
    expect(posicao()).toBe('Cartão 1 de 3')

    fireEvent.pointerLeave(proximo())
    advance(5999)
    expect(posicao()).toBe('Cartão 1 de 3')
    advance(1)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('a barra de progresso para junto com o foco', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const fill = screen.getByTestId('retro-progress').children[0].firstElementChild as HTMLElement
    expect(fill.style.animationPlayState).toBe('running')
    focarPorTeclado(compartilhar())
    expect(fill.style.animationPlayState).toBe('paused')
    act(() => {
      compartilhar().blur()
    })
    expect(fill.style.animationPlayState).toBe('running')
  })
})

describe('RetroDeck: foco que o próprio palco põe ao abrir', () => {
  // Aqui `:focus-visible` responde SIM (o padrão do arquivo), que é o que o Chromium faz com um
  // `focus()` de script num documento novo, sem toque antes: o caso da carga direta. A marca do
  // `focusSilently` é o que impede o deck de ler aquilo como teclado.
  const posicao = () => screen.getByText(/^Cartão \d de 3$/).textContent
  const temAnel = (el: HTMLElement) => /focus-visible:ring/.test(el.className)
  const foco = (el: HTMLElement) =>
    act(() => {
      focusSilently(el)
    })

  it('não pausa: com o navegador dizendo :focus-visible, o cartão 1 avança no tempo normal', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    const fill = screen.getByTestId('retro-progress').children[0].firstElementChild as HTMLElement
    foco(anterior())
    expect(document.activeElement).toBe(anterior())
    expect(fill.style.animationPlayState).toBe('running')
    advance(5999)
    expect(posicao()).toBe('Cartão 1 de 3')
    advance(1)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('não desenha o anel: as zonas ficam sem as classes de anel (só o outline some), antes e depois do foco', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    expect(temAnel(anterior())).toBe(false)
    foco(anterior())
    expect(temAnel(anterior())).toBe(false)
    expect(temAnel(proximo())).toBe(false)
    expect(anterior().className).toContain('focus-visible:outline-none')
  })

  it('as setas já funcionam logo depois do foco silencioso', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    foco(anterior())
    fireEvent.keyDown(anterior(), { key: 'ArrowRight' })
    expect(posicao()).toBe('Cartão 2 de 3')
    fireEvent.keyDown(anterior(), { key: 'ArrowLeft' })
    expect(posicao()).toBe('Cartão 1 de 3')
  })

  it('um Tab de verdade depois do silencioso pausa e acende o anel, e sair do deck apaga e retoma', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    foco(anterior())
    // O Tab: keydown no controle que tem o foco, e o foco seguindo para o próximo (foco de teclado).
    fireEvent.keyDown(anterior(), { key: 'Tab' })
    focarPorTeclado(proximo())
    expect(temAnel(proximo())).toBe(true)
    advance(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')

    act(() => {
      proximo().blur()
    })
    expect(temAnel(proximo())).toBe(false)
    advance(6000)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('foco de teclado sem passar pelo silencioso (entrar no deck com Shift+Tab, por exemplo) pausa e acende o anel', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    focarPorTeclado(anterior())
    expect(temAnel(anterior())).toBe(true)
    advance(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')
  })

  it('foco que veio de clique ou toque também não acende o anel (o navegador não o marca como :focus-visible)', () => {
    focoPorPonteiro()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    focarPorTeclado(proximo())
    expect(temAnel(proximo())).toBe(false)
  })

  it('o silencioso não deixa marca para trás: o foco comum que vem depois (o mesmo botão, até) volta a contar', () => {
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    foco(anterior())
    act(() => {
      anterior().blur()
    })
    focarPorTeclado(anterior())
    expect(temAnel(anterior())).toBe(true)
    advance(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')
  })
})

describe('RetroDeck: pausa enquanto compartilha', () => {
  const posicao = () => screen.getByText(/^Cartão \d de 3$/).textContent

  function compartilhamentoPendente() {
    let terminar: (resultado: 'shared' | 'downloaded' | 'error' | 'cancelled') => void = () => {}
    shareMock.mockReturnValue(
      new Promise((resolve) => {
        terminar = resolve
      }),
    )
    return {
      terminar: (resultado: 'shared' | 'downloaded' | 'error' | 'cancelled') =>
        act(async () => {
          terminar(resultado)
        }),
    }
  }

  it('o relógio não corre com o compartilhamento em andamento e retoma quando ele termina', async () => {
    const pendente = compartilhamentoPendente()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    advance(4000)
    fireEvent.click(compartilhar())
    advance(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')

    await pendente.terminar('shared')
    // Sobravam 2000 ms dos 6000.
    advance(1999)
    expect(posicao()).toBe('Cartão 1 de 3')
    advance(1)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('o "Gerando…" sobrevive à troca de cartão à mão, e o resultado de um cartão que já saiu não vira mensagem', async () => {
    const pendente = compartilhamentoPendente()
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(compartilhar())
    fireEvent.click(proximo())
    expect(heading()).toBe('Dias em que você treinou')
    expect(compartilhar()).toHaveTextContent('Gerando…')
    expect(compartilhar()).toHaveAttribute('aria-disabled', 'true')

    await pendente.terminar('downloaded')
    expect(compartilhar()).not.toHaveAttribute('aria-disabled')
    expect(compartilhar()).toHaveTextContent('Compartilhar')
    // "Imagem baixada." falaria do cartão anterior.
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('terminando no mesmo cartão, a mensagem aparece e some ao trocar de cartão', async () => {
    shareMock.mockResolvedValue('downloaded')
    render(<RetroDeck cards={CARDS} scope="aluno" />)
    fireEvent.click(compartilhar())
    await settle()
    expect(screen.getByRole('status')).toHaveTextContent('Imagem baixada.')
    fireEvent.click(proximo())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
