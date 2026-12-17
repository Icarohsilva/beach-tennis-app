import { describe, it, expect } from 'vitest'
import { canAccessArea } from './permissions'

describe('canAccessArea', () => {
  it('owner can access owner-only areas', () => {
    expect(canAccessArea('financeiro', true)).toBe(true)
    expect(canAccessArea('configuracoes', true)).toBe(true)
    expect(canAccessArea('equipe', true)).toBe(true)
  })
  it('professor cannot access owner-only areas', () => {
    expect(canAccessArea('financeiro', false)).toBe(false)
    expect(canAccessArea('configuracoes', false)).toBe(false)
    expect(canAccessArea('equipe', false)).toBe(false)
  })
  it('professor can access operational areas', () => {
    expect(canAccessArea('aulas', false)).toBe(true)
    expect(canAccessArea('alunos', false)).toBe(true)
    expect(canAccessArea('dashboard', false)).toBe(true)
  })
  it('integracoes é acessível ao professor (não é owner-only)', () => {
    expect(canAccessArea('integracoes', false)).toBe(true)
  })
  it('aluguel de quadras é só do dono', () => {
    expect(canAccessArea('aluguel', true)).toBe(true)
    expect(canAccessArea('aluguel', false)).toBe(false)
  })
  it('professor vê relatórios', () => {
    expect(canAccessArea('relatorios', false)).toBe(true)
  })

  it('dono vê relatórios', () => {
    expect(canAccessArea('relatorios', true)).toBe(true)
  })

  it('professor vê Controle Wellhub — é ele quem faz a chamada', () => {
    expect(canAccessArea('wellhub', false)).toBe(true)
  })

  it('dono vê Controle Wellhub', () => {
    expect(canAccessArea('wellhub', true)).toBe(true)
  })

  it('professor não vê a Retrospectiva da arena — é o dono quem publica o resultado', () => {
    expect(canAccessArea('retrospectiva', false)).toBe(false)
  })

  it('dono vê a Retrospectiva da arena', () => {
    expect(canAccessArea('retrospectiva', true)).toBe(true)
  })
})
