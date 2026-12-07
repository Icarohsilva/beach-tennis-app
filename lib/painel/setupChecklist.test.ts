import { describe, it, expect } from 'vitest'
import { buildSetupChecklist, isSetupComplete } from './setupChecklist'

const zeroCounts = { activeClasses: 0, sessionsGenerated: 0, activeStudents: 0, billingOptions: 0 }

describe('buildSetupChecklist', () => {

  it('marca tudo como pendente quando as contagens são zero', () => {
    const items = buildSetupChecklist(zeroCounts)
    expect(items.every((i) => i.done === false)).toBe(true)
    expect(items).toHaveLength(5)
  })

  it('marca "criar turma" como feito quando há turma ativa', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeClasses: 1 })
    expect(items.find((i) => i.id === 'turma')?.done).toBe(true)
  })

  it('"convidar alunos" e "cadastrar alunos" dependem da mesma contagem de alunos', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeStudents: 3 })
    expect(items.find((i) => i.id === 'alunos')?.done).toBe(true)
    expect(items.find((i) => i.id === 'convite')?.done).toBe(true)
  })

  it('cada item tem um href pra onde resolver', () => {
    const items = buildSetupChecklist(zeroCounts)
    for (const item of items) expect(item.href.startsWith('/admin/')).toBe(true)
  })
})

describe('isSetupComplete', () => {
  it('é falso se algum item está pendente', () => {
    const items = buildSetupChecklist({ ...zeroCounts, activeClasses: 1 })
    expect(isSetupComplete(items)).toBe(false)
  })

  it('é verdadeiro quando todas as contagens batem', () => {
    const items = buildSetupChecklist({
      activeClasses: 1,
      sessionsGenerated: 1,
      activeStudents: 1,
      billingOptions: 1,
    })
    expect(isSetupComplete(items)).toBe(true)
  })
})
