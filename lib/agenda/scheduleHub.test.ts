import { describe, it, expect } from 'vitest'
import { buildScheduleHub } from './scheduleHub'

describe('buildScheduleHub', () => {
  it('com day use: três grupos e as ações certas', () => {
    const g = buildScheduleHub({ dayUseAvailable: true })
    expect(g.map((x) => x.title)).toEqual(['Evolua', 'Quadras e espaços', 'Competições'])
    const rows = g.flatMap((x) => x.rows)
    expect(rows.find((r) => r.key === 'aula')?.action).toEqual({ kind: 'week' })
    expect(rows.find((r) => r.key === 'dayuse')?.action).toEqual({ kind: 'link', href: '/agendar/dayuse' })
    expect(rows.find((r) => r.key === 'torneio')?.action).toEqual({ kind: 'link', href: '/torneios' })
  })

  it('sem day use: o grupo some em vez de ficar vazio', () => {
    const g = buildScheduleHub({ dayUseAvailable: false })
    expect(g.map((x) => x.title)).toEqual(['Evolua', 'Competições'])
    expect(g.every((x) => x.rows.length > 0)).toBe(true)
  })

  it('nenhuma linha aponta para /agendar (rota removida de propósito)', () => {
    const hrefs = buildScheduleHub({ dayUseAvailable: true })
      .flatMap((x) => x.rows)
      .map((r) => (r.action.kind === 'link' ? r.action.href : ''))
    expect(hrefs).not.toContain('/agendar')
  })
})
