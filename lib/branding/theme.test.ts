// lib/branding/theme.test.ts
import { describe, it, expect } from 'vitest'
import { accentVars, brandHex } from './theme'

describe('accentVars', () => {
  it('cor conhecida (violeta) → escala esperada com 500 = a cor escolhida', () => {
    const vars = accentVars('#7c3aed')
    expect(vars['--brand-500']).toBe('124 58 237') // #7c3aed
    // 10 tons presentes
    expect(Object.keys(vars)).toHaveLength(10)
    expect(vars['--brand-50']).toBeDefined()
    expect(vars['--brand-900']).toBeDefined()
  })

  it('laranja (default antigo) continua disponível', () => {
    const vars = accentVars('#f97316')
    expect(vars['--brand-500']).toBe('249 115 22')  // #f97316
    expect(vars['--brand-600']).toBe('234 88 12')   // #ea580c
    expect(vars['--brand-50']).toBe('255 247 237')  // #fff7ed
  })

  it('areia default → triplas idênticas ao :root', () => {
    const vars = accentVars('#a8834f')
    expect(vars['--brand-400']).toBe('217 185 140') // #d9b98c, a areia da logo
    expect(vars['--brand-500']).toBe('168 131 79')  // #a8834f
    expect(vars['--brand-50']).toBe('250 246 239')  // #faf6ef
  })

  it('cor inválida → cai na areia default', () => {
    expect(accentVars('#000000')['--brand-500']).toBe('168 131 79')
    expect(accentVars('')['--brand-500']).toBe('168 131 79')
    // @ts-expect-error runtime
    expect(accentVars(null)['--brand-500']).toBe('168 131 79')
  })

  it('case-insensitive', () => {
    expect(accentVars('#7C3AED')['--brand-500']).toBe('124 58 237')
  })
})

describe('brandHex', () => {
  it('sem tom → o 500, que é a própria cor da allowlist', () => {
    expect(brandHex('#2563eb')).toBe('#2563eb')
    expect(brandHex('#7c3aed')).toBe('#7c3aed')
  })

  it('com tom → o hex daquele tom da escala', () => {
    expect(brandHex('#2563eb', 400)).toBe('#3b82f6')
    expect(brandHex('#2563eb', 600)).toBe('#1d4ed8')
    expect(brandHex('#2563eb', 700)).toBe('#1e40af')
    expect(brandHex('#2563eb', 800)).toBe('#1e3a8a')
  })

  it('cor fora da allowlist cai no default (areia), no tom pedido', () => {
    expect(brandHex('#123456')).toBe('#a8834f')
    expect(brandHex('#123456', 400)).toBe('#d9b98c')
    expect(brandHex(null)).toBe('#a8834f')
    expect(brandHex(undefined, 700)).toBe('#74572f')
  })

  it('case-insensitive, como o accentVars', () => {
    expect(brandHex('#2563EB', 700)).toBe('#1e40af')
  })

  it('concorda com o accentVars: mesmo tom, mesma cor', () => {
    const vars = accentVars('#059669')
    const [r, g, b] = vars['--brand-400'].split(' ').map(Number)
    const hex = '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')
    expect(brandHex('#059669', 400)).toBe(hex)
  })
})
