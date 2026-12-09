// features/retrospectiva/stageIsolation.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest'
import { waitFor } from '@testing-library/react'
import {
  backgroundScopeOf,
  isolateBackground,
  moveFocusInto,
  restoreFocus,
} from './stageIsolation'
import { isSilentFocus } from './programmaticFocus'

// Monta HTML solto no <body> e arruma tudo no fim: nada aqui passa por React, é só DOM.
const montados: HTMLElement[] = []
afterEach(() => {
  while (montados.length) montados.pop()?.remove()
  ;(document.activeElement as HTMLElement | null)?.blur()
})

function mount(html: string): HTMLElement {
  const el = document.createElement('div')
  el.innerHTML = html
  document.body.appendChild(el)
  montados.push(el)
  return el
}

const inertos = () => Array.from(document.querySelectorAll('[inert]'))

describe('backgroundScopeOf', () => {
  it('é o filho do <body> que contém o marcador (a raiz do layout), em qualquer profundidade', () => {
    const layout = mount('<main><div><span id="a"></span></div></main>')
    expect(backgroundScopeOf(layout.querySelector('#a'))).toBe(layout)
  })

  it('o marcador direto no body é a própria raiz', () => {
    const solto = document.createElement('span')
    document.body.appendChild(solto)
    montados.push(solto)
    expect(backgroundScopeOf(solto)).toBe(solto)
  })

  it('sem marcador, ou fora do documento, não há o que isolar', () => {
    expect(backgroundScopeOf(null)).toBeNull()
    expect(backgroundScopeOf(document.createElement('span'))).toBeNull()
  })
})

describe('isolateBackground', () => {
  it('sem modal, a raiz inteira fica inerte e o desfazer devolve tudo', () => {
    const layout = mount('<header><button>menu</button></header><nav><a href="/x">nav</a></nav>')
    const release = isolateBackground(layout)
    expect(layout).toHaveAttribute('inert')
    expect(inertos()).toEqual([layout])
    release()
    expect(inertos()).toEqual([])
  })

  it('não toca no que está FORA da raiz (CookieBanner, portais): é só o que foi pedido', () => {
    const layout = mount('<header><button>menu</button></header>')
    const cookie = mount('<button>Entendi</button>')
    const release = isolateBackground(layout)
    expect(cookie).not.toHaveAttribute('inert')
    release()
    expect(cookie).not.toHaveAttribute('inert')
  })

  it('quem já era inerte continua exatamente como estava, antes, durante e depois', () => {
    const layout = mount(
      '<header id="h" inert="true"><button>menu</button></header><main id="m"><button>x</button></main>',
    )
    const header = layout.querySelector('#h') as HTMLElement
    // modal presente: a raiz NÃO é marcada, então o filho já inerte é o caso que importa
    layout.querySelector('#m')!.innerHTML = '<div role="dialog" aria-modal="true" id="d"><button>ok</button></div><p id="p">fora</p>'
    const release = isolateBackground(layout)
    expect(header.getAttribute('inert')).toBe('true')
    release()
    expect(header.getAttribute('inert')).toBe('true')
    expect(layout.querySelector('#p')).not.toHaveAttribute('inert')
  })

  it('modal aberto dentro da raiz continua interativo: ele e seus ancestrais ficam vivos e só os IRMÃOS viram inertes', () => {
    const layout = mount(`
      <header id="h"><button>menu</button></header>
      <main id="main">
        <div id="gate"><div id="sheet" role="dialog" aria-modal="true"><button>Instalar</button></div><p id="irmao">x</p></div>
        <section id="pagina"><button>página</button></section>
      </main>
      <nav id="nav"><a href="/x">nav</a></nav>`)
    const release = isolateBackground(layout)
    const q = (id: string) => layout.querySelector(`#${id}`) as HTMLElement
    for (const vivo of [layout, q('main'), q('gate'), q('sheet')]) expect(vivo).not.toHaveAttribute('inert')
    for (const inerte of [q('h'), q('irmao'), q('pagina'), q('nav')]) expect(inerte).toHaveAttribute('inert')
    // nenhum controle do modal fica sob um ancestral inerte
    expect(q('sheet').querySelector('button')!.closest('[inert]')).toBeNull()
    release()
    expect(inertos()).toEqual([])
  })

  it('modal que CHEGA depois (o InstallSheet decide após hidratar) é poupado, e quando sai o fundo volta a ficar todo inerte', async () => {
    const layout = mount('<header id="h"><button>menu</button></header><main id="main"><div id="gate"></div><p id="resto">x</p></main>')
    const release = isolateBackground(layout)
    expect(layout).toHaveAttribute('inert')

    const gate = layout.querySelector('#gate') as HTMLElement
    const sheet = document.createElement('div')
    sheet.setAttribute('role', 'dialog')
    sheet.setAttribute('aria-modal', 'true')
    sheet.innerHTML = '<button>Instalar</button>'
    gate.appendChild(sheet)

    await waitFor(() => expect(sheet.closest('[inert]')).toBeNull())
    expect(layout).not.toHaveAttribute('inert')
    expect(layout.querySelector('#h')).toHaveAttribute('inert')
    expect(layout.querySelector('#resto')).toHaveAttribute('inert')

    sheet.remove()
    await waitFor(() => expect(layout).toHaveAttribute('inert'))
    release()
    expect(inertos()).toEqual([])
  })

  it('modal aninhado dentro de outro continua vivo', () => {
    const layout = mount(`
      <main id="main"><div id="a" role="dialog" aria-modal="true"><div id="b" role="dialog" aria-modal="true"><button>b</button></div><p id="c">c</p></div><p id="d">d</p></main>`)
    const release = isolateBackground(layout)
    const q = (id: string) => layout.querySelector(`#${id}`) as HTMLElement
    expect(q('a')).not.toHaveAttribute('inert')
    expect(q('b')).not.toHaveAttribute('inert')
    expect(q('c')).not.toHaveAttribute('inert')
    expect(q('d')).toHaveAttribute('inert')
    release()
    expect(inertos()).toEqual([])
  })

  it('irmão novo num ancestral vivo do modal também é isolado', async () => {
    const layout = mount('<main id="main"><div id="sheet" role="dialog" aria-modal="true"><button>ok</button></div></main>')
    const release = isolateBackground(layout)
    const main = layout.querySelector('#main') as HTMLElement
    const novo = document.createElement('aside')
    novo.innerHTML = '<button>chegou</button>'
    main.appendChild(novo)
    await waitFor(() => expect(novo).toHaveAttribute('inert'))
    release()
    expect(inertos()).toEqual([])
  })

  it('depois de desfeito, mudanças no DOM não marcam mais nada (o observador sai junto)', async () => {
    const layout = mount('<main id="main"></main>')
    const release = isolateBackground(layout)
    release()
    const sheet = document.createElement('div')
    sheet.setAttribute('aria-modal', 'true')
    layout.querySelector('#main')!.appendChild(sheet)
    const irmao = document.createElement('p')
    layout.querySelector('#main')!.appendChild(irmao)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(inertos()).toEqual([])
  })
})

describe('moveFocusInto', () => {
  it('foca o primeiro controle do conteúdo, pulando tabindex -1 e desabilitados', () => {
    const palco = mount(
      '<section id="s" tabindex="-1"><a id="sair" href="/home">sair</a><div id="c"><button id="off" disabled>x</button><button id="neg" tabindex="-1">y</button><button id="ok">certo</button><button id="b2">depois</button></div></section>',
    )
    const content = palco.querySelector('#c') as HTMLElement
    moveFocusInto(content, palco.querySelector('#s') as HTMLElement)
    expect(document.activeElement).toBe(palco.querySelector('#ok'))
  })

  it('o que está sob um trecho inerte não conta como parada', () => {
    const palco = mount(
      '<section id="s" tabindex="-1"><div id="c"><div inert><button id="preso">preso</button></div><button id="livre">livre</button></div></section>',
    )
    moveFocusInto(palco.querySelector('#c') as HTMLElement, palco.querySelector('#s') as HTMLElement)
    expect(document.activeElement).toBe(palco.querySelector('#livre'))
  })

  it('sem controle no conteúdo, o foco vai para a raiz do palco', () => {
    const palco = mount('<section id="s" tabindex="-1"><div id="c"><p>só texto</p></div></section>')
    const raiz = palco.querySelector('#s') as HTMLElement
    moveFocusInto(palco.querySelector('#c') as HTMLElement, raiz)
    expect(document.activeElement).toBe(raiz)
  })

  it('sem conteúdo (ref ainda nula), foca a raiz', () => {
    const palco = mount('<section id="s" tabindex="-1"></section>')
    const raiz = palco.querySelector('#s') as HTMLElement
    moveFocusInto(null, raiz)
    expect(document.activeElement).toBe(raiz)
  })

  it('o foco de entrada é silencioso: pede focusVisible false e quem escuta o foco enxerga a marca', () => {
    const palco = mount('<section id="s" tabindex="-1"><div id="c"><button id="ok">certo</button></div></section>')
    const botao = palco.querySelector('#ok') as HTMLElement
    const vistos: boolean[] = []
    botao.addEventListener('focusin', () => vistos.push(isSilentFocus()))
    const focus = vi.spyOn(botao, 'focus')
    moveFocusInto(palco.querySelector('#c') as HTMLElement, palco.querySelector('#s') as HTMLElement)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false })
    expect(vistos).toEqual([true])
  })

  it('o foco que cai na própria raiz (deck sem controle) também é silencioso', () => {
    const palco = mount('<section id="s" tabindex="-1"><div id="c"><p>só texto</p></div></section>')
    const raiz = palco.querySelector('#s') as HTMLElement
    const vistos: boolean[] = []
    raiz.addEventListener('focusin', () => vistos.push(isSilentFocus()))
    moveFocusInto(palco.querySelector('#c') as HTMLElement, raiz)
    expect(vistos).toEqual([true])
  })
})

describe('restoreFocus', () => {
  it('devolve o foco a quem o tinha, quando o foco caiu no body', () => {
    const pagina = mount('<button id="a">a</button>')
    const botao = pagina.querySelector('#a') as HTMLElement
    restoreFocus(botao)
    expect(document.activeElement).toBe(botao)
  })

  it('não rouba o foco de quem já o levou a outro lugar', () => {
    const pagina = mount('<button id="a">a</button><button id="cookie">Entendi</button>')
    const cookie = pagina.querySelector('#cookie') as HTMLElement
    cookie.focus()
    restoreFocus(pagina.querySelector('#a'))
    expect(document.activeElement).toBe(cookie)
  })

  it('elemento que saiu do documento, body e nulo são ignorados sem lançar', () => {
    const solto = document.createElement('button')
    expect(() => restoreFocus(solto)).not.toThrow()
    expect(() => restoreFocus(null)).not.toThrow()
    expect(() => restoreFocus(document.body)).not.toThrow()
    expect(document.activeElement).toBe(document.body)
  })
})
