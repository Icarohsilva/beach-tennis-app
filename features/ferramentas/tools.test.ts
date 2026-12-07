import { describe, it, expect } from 'vitest'
import { TOOLS, toolsBase } from './tools'

describe('tools', () => {
  it('cada área aponta para a própria raiz', () => {
    expect(toolsBase('aluno')).toBe('/ferramentas')
    expect(toolsBase('admin')).toBe('/admin/ferramentas')
  })

  it('slugs únicos e sem travessão nos textos (regra de copy do app)', () => {
    expect(new Set(TOOLS.map((t) => t.slug)).size).toBe(TOOLS.length)
    for (const t of TOOLS) expect(`${t.title}${t.description}`).not.toMatch(/[—–]/)
  })
})
