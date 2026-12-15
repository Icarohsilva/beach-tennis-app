import { describe, it, expect } from 'vitest'
import { getTourSteps } from './steps'

describe('getTourSteps', () => {
  it('aluno tem 4 passos', () => {
    expect(getTourSteps('aluno')).toHaveLength(4)
  })

  it('admin tem 5 passos (inclui torneios)', () => {
    const steps = getTourSteps('admin')
    expect(steps).toHaveLength(5)
    const selectors = steps.map((s) => s.element)
    expect(selectors).toContain('[data-tour="tour-admin-torneios"]')
  })

  it('todo passo com element aponta para um seletor data-tour', () => {
    for (const s of getTourSteps('aluno')) {
      if (s.element) expect(s.element).toMatch(/^\[data-tour="tour-/)
    }
  })

  it('admin: só os passos cujo alvo mora na folha do Mais pedem a folha', () => {
    // No celular Início e Alunos estão na barra; Torneios, Financeiro e Configurações só existem
    // dentro da folha, que fica fechada até o tour pedir. Pedir a folha para um alvo da barra
    // a deixaria por cima dele.
    const dentroDaFolha = getTourSteps('admin')
      .filter((s) => s.menu === 'mais')
      .map((s) => s.element)
    expect(dentroDaFolha).toEqual([
      '[data-tour="tour-admin-torneios"]',
      '[data-tour="tour-admin-financeiro"]',
      '[data-tour="tour-admin-config"]',
    ])
  })

  it('aluno não usa menu', () => {
    expect(getTourSteps('aluno').some((s) => s.menu)).toBe(false)
  })

  it('admin: o texto cita o nome que o celular mostra (Início) e as duas telas de cadastro', () => {
    const [dashboard, cadastro] = getTourSteps('admin')
    expect(dashboard.popover.description).toBe('O Início (Dashboard) traz a visão geral dos números da sua academia.')
    expect(cadastro.popover.description).toBe('Em Alunos e Grade você cadastra novos alunos e monta as turmas.')
  })

  it('todo passo tem título e descrição', () => {
    for (const variant of ['aluno', 'admin'] as const) {
      for (const s of getTourSteps(variant)) {
        expect(s.popover.title.length).toBeGreaterThan(0)
        expect(s.popover.description.length).toBeGreaterThan(0)
      }
    }
  })
})
