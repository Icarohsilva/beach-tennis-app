import { describe, expect, it } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import { BRAND } from '@/lib/brand'
import { BrandSplash } from './BrandSplash'

/**
 * Dispara o fim de uma animação CSS. No jsdom não existe `AnimationEvent`, e o React cai no
 * nome com prefixo (`webkitAnimationEnd`); nos navegadores é `animationend`. Os dois nomes
 * cobrem os ambientes sem acoplar o teste a um deles.
 */
function fimDaAnimacao(el: Element) {
  fireEvent(el, new Event('animationend', { bubbles: true }))
  fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }))
}

function splash(container: HTMLElement) {
  return container.querySelector('[data-brand-splash]') as HTMLElement | null
}

describe('BrandSplash', () => {
  it('desenha o nome da marca (de lib/brand) e fica fora da árvore de acessibilidade', () => {
    const { container } = render(<BrandSplash />)
    const el = splash(container)!
    expect(el).not.toBeNull()
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.textContent).toBe(BRAND.name)
  })

  it('um toque encerra a abertura', () => {
    const { container } = render(<BrandSplash />)
    fireEvent.click(splash(container)!)
    expect(splash(container)).toBeNull()
  })

  it('sai quando a própria animação de saída termina', () => {
    const { container } = render(<BrandSplash />)
    fimDaAnimacao(splash(container)!)
    expect(splash(container)).toBeNull()
  })

  it('o fim da animação de um filho (giro, nome) NÃO encerra a abertura', () => {
    const { container } = render(<BrandSplash />)
    const filho = splash(container)!.querySelector('span')!
    fimDaAnimacao(filho)
    expect(splash(container)).not.toBeNull()
  })
})
