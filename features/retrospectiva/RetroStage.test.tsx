// features/retrospectiva/RetroStage.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import type { CSSProperties, ReactNode } from 'react'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}))
vi.mock('@/components/ui/NavigationProgress', () => ({
  startNavigation: vi.fn(),
}))

import { startNavigation } from '@/components/ui/NavigationProgress'
import { RetroStage } from './RetroStage'
import { RetroDeck } from './RetroDeck'
import type { RetroCard } from '@/lib/retrospectiva/cards'

const start = vi.mocked(startNavigation)

beforeEach(() => {
  push.mockReset()
  start.mockReset()
})

afterEach(() => {
  cleanup()
  document.body.style.overflow = ''
  document.documentElement.style.removeProperty('overscroll-behavior-y')
})

function renderStage() {
  return render(
    <RetroStage>
      <div data-testid="deck">deck</div>
    </RetroStage>,
  )
}

const raiz = () => screen.getByRole('region', { name: 'Retrospectiva 2026' })
const saida = () => screen.getByRole('link', { name: 'Sair da retrospectiva' })

describe('RetroStage: palco em tela cheia', () => {
  it('é uma <section> com o nome "Retrospectiva 2026" e mostra o deck', () => {
    renderStage()
    expect(raiz().tagName).toBe('SECTION')
    expect(raiz()).toContainElement(screen.getByTestId('deck'))
  })

  it('a raiz cobre a tela por cima do cabeçalho (z-40) e da BottomNav (z-50): fixed inset-0 z-[60] com o fundo do app', () => {
    renderStage()
    expect(raiz()).toHaveClass('fixed', 'inset-0', 'z-[60]', 'bg-surface')
  })

  it('sobe para o <body> por portal: um ancestral com transform (o PullToRefresh em modo instalado) prenderia o fixed', () => {
    // `transform: translateY(0px)` basta para o ancestral virar o bloco de contenção do
    // position:fixed: o palco ficaria do tamanho do conteúdo dele, e não da tela.
    const { container } = render(
      <div data-testid="pull" style={{ transform: 'translateY(0px)' }}>
        <RetroStage>
          <div data-testid="deck">deck</div>
        </RetroStage>
      </div>,
    )
    expect(container.contains(raiz())).toBe(false)
    expect(raiz().parentElement).toBe(document.body)
    expect(raiz()).toContainElement(screen.getByTestId('deck'))
  })

  it('no servidor só deixa o marcador escondido (não há document para o portal) e não quebra', () => {
    const html = renderToString(
      <RetroStage>
        <div>deck</div>
      </RetroStage>,
    )
    expect(html).toBe('<span hidden=""></span>')
    expect(html).not.toContain('Retrospectiva 2026')
  })
})

describe('RetroStage: hidratação', () => {
  it('na carga direta (HTML do servidor vazio) monta o palco depois de hidratar e contém os toques', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    container.innerHTML = renderToString(
      <RetroStage>
        <div data-testid="deck">deck</div>
      </RetroStage>,
    )
    expect(container.querySelector('section')).toBeNull()

    let root: Root | undefined
    await act(async () => {
      root = hydrateRoot(
        container,
        <RetroStage>
          <div data-testid="deck">deck</div>
        </RetroStage>,
      )
    })

    try {
      expect(raiz().parentElement).toBe(document.body)
      expect(document.body.style.overflow).toBe('hidden')
      // O efeito que contém os toques só acha a raiz no SEGUNDO render (o portal só existe
      // depois da hidratação): se rodasse só na primeira, o puxar-para-atualizar vazaria.
      const doDocument = vi.fn()
      document.addEventListener('touchmove', doDocument)
      screen.getByTestId('deck').dispatchEvent(new Event('touchmove', { bubbles: true, cancelable: true }))
      document.removeEventListener('touchmove', doDocument)
      expect(doDocument).not.toHaveBeenCalled()
    } finally {
      // Desmonta mesmo com asserção falha: um palco que sobra no body derruba os testes seguintes.
      await act(async () => root?.unmount())
      container.remove()
    }
  })
})

describe('RetroStage: saída', () => {
  it('o link "Sair da retrospectiva" vai para /home', () => {
    renderStage()
    expect(saida()).toHaveAttribute('href', '/home')
  })

  it('o link CONTÉM um Button visível (a superfície e a sombra de botão), fora do deck', () => {
    renderStage()
    const botao = saida().querySelector('button')
    expect(botao).not.toBeNull()
    // Button de verdade: o `shadow-md` e a borda vêm das variantes de components/ui/Button.
    expect(botao).toHaveClass('shadow-md', 'border')
    expect(screen.getByTestId('deck')).not.toContainElement(saida())
  })

  it('o botão é só o alvo do toque: o link é a parada do teclado (um foco só) e quem o nomeia', () => {
    renderStage()
    const botao = saida().querySelector('button') as HTMLButtonElement
    expect(botao).toHaveAttribute('tabindex', '-1')
    expect(botao).toHaveAttribute('aria-hidden', 'true')
    expect(saida()).toHaveAttribute('aria-label', 'Sair da retrospectiva')
  })

  it('o contêiner da saída ignora o toque e SÓ o Button o recebe (a faixa em volta continua navegando o deck)', () => {
    renderStage()
    const botao = saida().querySelector('button') as HTMLButtonElement
    expect(botao).toHaveClass('pointer-events-auto')
    expect(saida()).not.toHaveClass('pointer-events-auto')

    // Todo ancestral entre o link e a raiz é `pointer-events-none`: um só `auto` no meio
    // viraria uma faixa de largura total engolindo o toque que era do deck.
    let no = saida().parentElement
    let niveis = 0
    while (no && no !== raiz()) {
      expect(no).toHaveClass('pointer-events-none')
      expect(no).not.toHaveClass('pointer-events-auto')
      no = no.parentElement
      niveis += 1
    }
    expect(no).toBe(raiz())
    expect(niveis).toBeGreaterThan(0)
    // A própria raiz não é `none`: ela precisa receber o toque que o deck propaga a ela.
    expect(raiz()).not.toHaveClass('pointer-events-none')
  })

  it('a tecla Escape sai para /home (avisando a barra de navegação antes)', () => {
    renderStage()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(push).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/home')
    expect(start.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0])
  })

  it('outras teclas não saem (as setas são do deck)', () => {
    renderStage()
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    fireEvent.keyDown(document, { key: 'Enter' })
    fireEvent.keyDown(document, { key: 'a' })
    expect(push).not.toHaveBeenCalled()
  })

  it('depois de desmontar, o Escape não faz mais nada', () => {
    const { unmount } = renderStage()
    unmount()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(push).not.toHaveBeenCalled()
  })
})

describe('RetroStage: trava de rolagem', () => {
  it('trava o body enquanto montado e devolve o valor anterior ao desmontar', () => {
    document.body.style.overflow = 'auto'
    const { unmount } = renderStage()
    expect(document.body.style.overflow).toBe('hidden')
    unmount()
    expect(document.body.style.overflow).toBe('auto')
  })

  it('sem valor anterior, volta ao vazio (não deixa "hidden" para trás)', () => {
    document.body.style.overflow = ''
    const { unmount } = renderStage()
    expect(document.body.style.overflow).toBe('hidden')
    unmount()
    expect(document.body.style.overflow).toBe('')
  })

  it('segura o puxar-para-atualizar nativo do navegador na raiz do documento, e devolve ao sair', () => {
    document.documentElement.style.setProperty('overscroll-behavior-y', 'auto')
    const { unmount } = renderStage()
    expect(document.documentElement.style.getPropertyValue('overscroll-behavior-y')).toBe('contain')
    unmount()
    expect(document.documentElement.style.getPropertyValue('overscroll-behavior-y')).toBe('auto')
  })
})

describe('RetroStage: gesto de puxar para atualizar', () => {
  // O PullToRefresh do layout escuta touchstart/touchmove/touchend/touchcancel no
  // `document`; sem isto, arrastar para baixo sobre o deck armaria o refresh por baixo.
  const TOQUES = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const

  it.each(TOQUES)('%s dentro do palco não chega ao document', (tipo) => {
    renderStage()
    const doDocument = vi.fn()
    document.addEventListener(tipo, doDocument)
    screen.getByTestId('deck').dispatchEvent(new Event(tipo, { bubbles: true, cancelable: true }))
    document.removeEventListener(tipo, doDocument)
    expect(doDocument).not.toHaveBeenCalled()
  })

  it('o controle de verificação: o mesmo toque FORA do palco chega ao document', () => {
    renderStage()
    const doDocument = vi.fn()
    document.addEventListener('touchstart', doDocument)
    document.body.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }))
    document.removeEventListener('touchstart', doDocument)
    expect(doDocument).toHaveBeenCalledTimes(1)
  })

  it('só os toques são contidos: o ponteiro (que o deck usa para pausar e navegar) segue subindo', () => {
    renderStage()
    const doDocument = vi.fn()
    document.addEventListener('pointerdown', doDocument)
    screen.getByTestId('deck').dispatchEvent(new Event('pointerdown', { bubbles: true }))
    document.removeEventListener('pointerdown', doDocument)
    expect(doDocument).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------
// Foco e fundo: o palco é o último filho do <body>, então o resto da página tem de sair do
// teclado e do leitor de tela, e o foco precisa entrar nele. O layout real tem o cabeçalho, a
// BottomNav e o rodapé ANTES do portal, e o CookieBanner como outro filho do <body> (z-70, acima
// do palco): a bancada abaixo imita essa forma, com a raiz do layout direto no <body>.
// ---------------------------------------------------------------------------

const extras: HTMLElement[] = []
afterEach(() => {
  while (extras.length) extras.pop()?.remove()
})

function bodyChild(html = ''): HTMLElement {
  const el = document.createElement('div')
  el.innerHTML = html
  document.body.appendChild(el)
  extras.push(el)
  return el
}

interface PaginaProps {
  stage?: boolean
  deck?: ReactNode
  gate?: ReactNode
}

function Pagina({ stage = true, deck, gate }: PaginaProps) {
  return (
    <>
      <header>
        <button>menu</button>
        <a href="/perfil">perfil</a>
      </header>
      <main>
        <div data-testid="gate">{gate}</div>
        <p>conteúdo da página</p>
        {stage && (
          <RetroStage>
            {deck ?? (
              <div data-testid="deck">
                <button>anterior</button>
                <button>proximo</button>
              </div>
            )}
          </RetroStage>
        )}
      </main>
      <nav>
        <a href="/home">home</a>
      </nav>
    </>
  )
}

function renderLayout(ui: ReactNode) {
  const layout = bodyChild()
  const utils = render(ui, { container: layout })
  return { layout, ...utils }
}

const inertos = () => Array.from(document.querySelectorAll('[inert]'))

describe('RetroStage: foco na entrada e na saída', () => {
  it('leva o foco para o primeiro controle do deck (as setas já funcionam e um Tab alcança o resto), não para a saída', () => {
    renderLayout(<Pagina />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'anterior' }))
    expect(document.activeElement).not.toBe(saida())
    expect(raiz()).toContainElement(document.activeElement as HTMLElement)
  })

  it('deck sem nenhum controle: o foco vai para a própria raiz do palco', () => {
    renderLayout(<Pagina deck={<p>só texto</p>} />)
    expect(document.activeElement).toBe(raiz())
    expect(raiz()).toHaveAttribute('tabindex', '-1')
  })

  it('devolve o foco a quem o tinha antes, ao sair', () => {
    const { rerender } = renderLayout(<Pagina stage={false} />)
    const menu = screen.getByRole('button', { name: 'menu' })
    menu.focus()
    rerender(<Pagina stage />)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'anterior' }))
    rerender(<Pagina stage={false} />)
    expect(document.activeElement).toBe(menu)
  })

  it('não rouba o foco de novo em re-render', () => {
    const { rerender } = renderLayout(<Pagina />)
    saida().focus()
    rerender(<Pagina />)
    rerender(<Pagina />)
    expect(document.activeElement).toBe(saida())
  })

  it('ao sair, não tira o foco de quem já o levou a outro lugar (um CookieBanner, por exemplo)', () => {
    const cookie = bodyChild('<button>Entendi</button>')
    const { rerender } = renderLayout(<Pagina stage={false} />)
    screen.getByRole('button', { name: 'menu' }).focus()
    rerender(<Pagina stage />)
    const entendi = cookie.querySelector('button') as HTMLElement
    entendi.focus()
    rerender(<Pagina stage={false} />)
    expect(document.activeElement).toBe(entendi)
  })

  it('o foco anterior que já saiu do documento não quebra a saída', () => {
    const { rerender } = renderLayout(<Pagina stage={false} gate={<button>do gate</button>} />)
    screen.getByRole('button', { name: 'do gate' }).focus()
    rerender(<Pagina stage gate={<button>do gate</button>} />)
    expect(() => rerender(<Pagina stage={false} />)).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })
})

describe('RetroStage + RetroDeck: carga direta (foco de script num documento novo)', () => {
  // No Chromium, um `focus()` de script num documento novo, sem toque antes, casa com
  // `:focus-visible`. O stub reproduz isso (o jsdom não calcula `:focus-visible` direito).
  // O que o Chromium de verdade faz é coberto pela sonda do relatório; aqui se prova que o
  // PALCO e o DECK, juntos, não tratam esse foco como teclado.
  const CARTOES: RetroCard[] = [
    { kind: 'abertura', eyebrow: 'Olá', headline: 'Seu 2026', stats: [] },
    { kind: 'treinos', eyebrow: 'Treinos', headline: 'Seus dias', stats: [{ value: '10', label: 'treinos' }] },
    { kind: 'resumo', eyebrow: 'Resumo', headline: 'Meu 2026', stats: [{ value: '10', label: 'treinos' }] },
  ]
  const original = Element.prototype.matches
  const posicao = () => screen.getByText(/^Cartão \d de 3$/).textContent
  const temAnel = (el: HTMLElement) => /focus-visible:ring/.test(el.className)
  const avancar = (ms: number) =>
    act(() => {
      vi.advanceTimersByTime(ms)
    })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, seletor: string) {
      return seletor === ':focus-visible' ? true : original.call(this, seletor)
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('o foco de entrada cai na primeira zona, o cartão 1 avança sozinho e nenhuma zona ganha anel', () => {
    renderLayout(<Pagina deck={<RetroDeck cards={CARTOES} scope="aluno" />} />)
    const anterior = screen.getByRole('button', { name: 'Cartão anterior' })
    const proximo = screen.getByRole('button', { name: 'Próximo cartão' })
    expect(document.activeElement).toBe(anterior)
    expect(temAnel(anterior)).toBe(false)
    expect(temAnel(proximo)).toBe(false)
    avancar(6000)
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('as setas funcionam de imediato, com o foco já dentro do deck', () => {
    renderLayout(<Pagina deck={<RetroDeck cards={CARTOES} scope="aluno" />} />)
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowRight' })
    expect(posicao()).toBe('Cartão 2 de 3')
  })

  it('um Tab de verdade depois da entrada pausa e acende o anel (a pausa de teclado segue valendo)', () => {
    renderLayout(<Pagina deck={<RetroDeck cards={CARTOES} scope="aluno" />} />)
    const proximo = screen.getByRole('button', { name: 'Próximo cartão' })
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })
    act(() => {
      proximo.focus()
    })
    expect(temAnel(proximo)).toBe(true)
    avancar(120_000)
    expect(posicao()).toBe('Cartão 1 de 3')
  })
})

describe('RetroStage: o fundo sai do teclado e do leitor de tela', () => {
  it('a raiz do layout vira inert; o palco, o CookieBanner e quem nasce depois no body NÃO', async () => {
    const cookie = bodyChild('<button>Entendi</button>')
    const { layout } = renderLayout(<Pagina />)
    expect(layout).toHaveAttribute('inert')
    expect(raiz().closest('[inert]')).toBeNull()
    expect(cookie).not.toHaveAttribute('inert')
    expect(cookie.closest('[inert]')).toBeNull()

    // ConfirmDialog e modais sobem para o body DEPOIS: nada os marca, nem agora nem depois.
    const dialogo = bodyChild('<div role="dialog" aria-modal="true"><button>Confirmar</button></div>')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(dialogo.closest('[inert]')).toBeNull()
  })

  it('todo controle do layout que era focável antes passa a ficar sob um ancestral inert', () => {
    const { layout, rerender } = renderLayout(<Pagina stage={false} />)
    const antes = Array.from(layout.querySelectorAll<HTMLElement>('a[href], button'))
    expect(antes.length).toBeGreaterThanOrEqual(3)
    for (const el of antes) expect(el.closest('[inert]')).toBeNull()

    rerender(<Pagina stage />)
    // o deck é do palco (portal): fica de fora da raiz do layout
    const doLayout = Array.from(layout.querySelectorAll<HTMLElement>('a[href], button'))
    expect(doLayout).toHaveLength(antes.length)
    for (const el of doLayout) expect(el.closest('[inert]')).not.toBeNull()
    // e os controles do palco seguem alcançáveis
    for (const el of Array.from(raiz().querySelectorAll<HTMLElement>('a[href], button'))) {
      expect(el.closest('[inert]')).toBeNull()
    }
  })

  it('ao sair, nada fica inert; vale também montar, sair, montar e sair de novo', () => {
    const { layout, rerender } = renderLayout(<Pagina stage={false} />)
    expect(inertos()).toEqual([])
    for (let vez = 0; vez < 2; vez++) {
      rerender(<Pagina stage />)
      expect(inertos()).toEqual([layout])
      rerender(<Pagina stage={false} />)
      expect(inertos()).toEqual([])
    }
  })

  it('remontagem na mesma passada (o PullToRefresh em modo instalado remonta a página uma vez) isola uma vez só e desfaz tudo', () => {
    const { layout, rerender, unmount } = renderLayout(
      <div key="a">
        <Pagina />
      </div>,
    )
    expect(inertos()).toEqual([layout])
    rerender(
      <div key="b">
        <Pagina />
      </div>,
    )
    expect(inertos()).toEqual([layout])
    expect(screen.getAllByRole('region', { name: 'Retrospectiva 2026' })).toHaveLength(1)
    unmount()
    expect(inertos()).toEqual([])
  })

  it('na remontagem o foco anterior original sobrevive: o palco velho devolve antes de o novo guardar', () => {
    // O botão "persistente" fica fora do trecho que remonta, como o cabeçalho do layout.
    const Remonta = ({ chave, stage }: { chave: string; stage: boolean }) => (
      <>
        <button>persistente</button>
        <div key={chave}>
          <Pagina stage={stage} />
        </div>
      </>
    )
    const { rerender } = renderLayout(<Remonta chave="a" stage={false} />)
    const persistente = screen.getByRole('button', { name: 'persistente' })
    persistente.focus()
    rerender(<Remonta chave="a" stage />)
    rerender(<Remonta chave="b" stage />)
    rerender(<Remonta chave="b" stage={false} />)
    expect(document.activeElement).toBe(persistente)
  })

  it('quem já era inert no layout continua inert depois de o palco sair', () => {
    const { layout, rerender } = renderLayout(<Pagina stage={false} />)
    const header = layout.querySelector('header') as HTMLElement
    header.setAttribute('inert', '')
    // com um modal presente a conta desce aos filhos, então o cabeçalho já inerte é visitado
    rerender(<Pagina stage gate={<div role="dialog" aria-modal="true"><button>Instalar</button></div>} />)
    expect(header).toHaveAttribute('inert')
    rerender(<Pagina stage={false} />)
    expect(header).toHaveAttribute('inert')
    expect(layout).not.toHaveAttribute('inert')
    header.removeAttribute('inert')
  })

  it('o InstallSheet (modal DENTRO do layout, z-75 acima do palco) continua alcançável: aberto antes ou depois do palco', async () => {
    const sheet = (
      <div role="dialog" aria-modal="true" aria-label="Instalar o aplicativo">
        <button>Instalar</button>
      </div>
    )
    // já aberto quando o palco monta
    const { layout, rerender } = renderLayout(<Pagina stage gate={sheet} />)
    const instalar = screen.getByRole('button', { name: 'Instalar' })
    expect(instalar.closest('[inert]')).toBeNull()
    expect(layout).not.toHaveAttribute('inert')
    expect(layout.querySelector('header')).toHaveAttribute('inert')
    expect(layout.querySelector('nav')).toHaveAttribute('inert')

    // some: o fundo volta a ficar todo inert
    rerender(<Pagina stage />)
    await waitFor(() => expect(layout).toHaveAttribute('inert'))

    // aparece depois do palco
    rerender(<Pagina stage gate={sheet} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Instalar' }).closest('[inert]')).toBeNull())
    expect(layout.querySelector('header')).toHaveAttribute('inert')

    rerender(<Pagina stage={false} gate={sheet} />)
    expect(inertos()).toEqual([])
  })
})

describe('RetroStage: cores da plataforma', () => {
  // O portal sai de dentro do layout, que é quem põe as variáveis brand-* com a cor da
  // ACADEMIA. A Retrospectiva é azul-marinho e areia (a identidade da plataforma), então a
  // raiz do palco repõe a escala padrão, e a cor da arena cliente nunca chega ao deck.
  it('repõe as variáveis brand-* com a areia padrão da plataforma na raiz do palco', () => {
    renderStage()
    expect(raiz().style.getPropertyValue('--brand-500')).toBe('168 131 79')
    expect(raiz().style.getPropertyValue('--brand-400')).toBe('217 185 140')
  })

  it('vence a cor da academia que o layout pôs num ancestral', () => {
    render(
      <div style={{ '--brand-400': '59 130 246' } as CSSProperties}>
        <RetroStage>
          <div data-testid="deck">deck</div>
        </RetroStage>
      </div>,
    )
    expect(raiz().style.getPropertyValue('--brand-400')).toBe('217 185 140')
  })
})
