// features/retrospectiva/programmaticFocus.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest'
import { focusSilently, isSilentFocus } from './programmaticFocus'

const montados: HTMLElement[] = []
afterEach(() => {
  vi.restoreAllMocks()
  while (montados.length) montados.pop()?.remove()
  ;(document.activeElement as HTMLElement | null)?.blur()
})

function botao(): HTMLButtonElement {
  const el = document.createElement('button')
  document.body.appendChild(el)
  montados.push(el)
  return el
}

/** O que o handler de foco enxerga, no instante em que o navegador o dispara (de dentro do `focus()`). */
function espiar(el: HTMLElement): { vistos: boolean[] } {
  const vistos: boolean[] = []
  // `focusin` é o que o React escuta para o `onFocus`; `focus` é o evento nativo.
  el.addEventListener('focusin', () => vistos.push(isSilentFocus()))
  el.addEventListener('focus', () => vistos.push(isSilentFocus()))
  return { vistos }
}

describe('focusSilently', () => {
  it('foca o elemento e pede ao navegador que NÃO o trate como foco de teclado (focusVisible: false)', () => {
    const el = botao()
    const focus = vi.spyOn(el, 'focus')
    focusSilently(el)
    expect(document.activeElement).toBe(el)
    expect(focus).toHaveBeenCalledWith({ focusVisible: false })
  })

  it('repassa as outras opções do foco (preventScroll) sem perdê-las', () => {
    const el = botao()
    const focus = vi.spyOn(el, 'focus')
    focusSilently(el, { preventScroll: true })
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false })
  })

  it('os handlers de foco, que disparam de dentro do focus(), enxergam a marca', () => {
    const el = botao()
    const { vistos } = espiar(el)
    focusSilently(el)
    expect(vistos).toEqual([true, true])
  })

  it('a marca só vale DENTRO do focus(): antes e depois dele, e para o foco comum que vem a seguir, é falsa', () => {
    const a = botao()
    const b = botao()
    const { vistos } = espiar(b)
    expect(isSilentFocus()).toBe(false)
    focusSilently(a)
    expect(isSilentFocus()).toBe(false)
    // Foco comum (o Tab de verdade, uma seta) logo depois não herda nada.
    b.focus()
    expect(vistos).toEqual([false, false])
  })

  it('solta a marca mesmo quando o focus() lança (nada fica "silencioso" para sempre)', () => {
    const el = botao()
    vi.spyOn(el, 'focus').mockImplementation(() => {
      throw new Error('boom')
    })
    expect(() => focusSilently(el)).toThrow('boom')
    expect(isSilentFocus()).toBe(false)
  })

  it('um foco silencioso disparado de dentro de outro não solta a marca cedo', () => {
    const a = botao()
    const b = botao()
    let depoisDoInterno: boolean | null = null
    a.addEventListener('focus', () => {
      focusSilently(b)
      depoisDoInterno = isSilentFocus()
    })
    focusSilently(a)
    expect(depoisDoInterno).toBe(true)
    expect(isSilentFocus()).toBe(false)
  })
})
