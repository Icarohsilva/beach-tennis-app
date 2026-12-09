// features/retrospectiva/RetroStage.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}))
vi.mock('@/components/ui/NavigationProgress', () => ({
  startNavigation: vi.fn(),
}))

import { startNavigation } from '@/components/ui/NavigationProgress'
import { RetroStage } from './RetroStage'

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

function renderStage(props: { brandColor?: string | null } = {}) {
  return render(
    <RetroStage {...props}>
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

  it('no servidor não renderiza nada (não há document para o portal) e não quebra', () => {
    const html = renderToString(
      <RetroStage>
        <div>deck</div>
      </RetroStage>,
    )
    expect(html).toBe('')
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
    expect(container.innerHTML).toBe('')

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

describe('RetroStage: cor da arena', () => {
  // O portal sai de dentro do layout, que é quem põe as variáveis brand-* da academia;
  // sem repô-las na raiz do palco o deck sairia na cor padrão (areia).
  it('repõe as variáveis brand-* da arena na raiz do palco', () => {
    renderStage({ brandColor: '#2563eb' })
    expect(raiz().style.getPropertyValue('--brand-500')).toBe('37 99 235')
    expect(raiz().style.getPropertyValue('--brand-400')).toBe('59 130 246')
  })

  it('sem cor (ou fora da lista), cai na areia padrão, como o layout', () => {
    renderStage({ brandColor: null })
    expect(raiz().style.getPropertyValue('--brand-500')).toBe('168 131 79')
  })
})
