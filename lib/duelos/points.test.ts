// lib/duelos/points.test.ts
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { DUEL_LIMITS } from './rules'
import { DUEL_POINTS, duelRulesText } from './points'

describe('DUEL_POINTS', () => {
  it('vitória 12, derrota 3 e bônus de zebra +4', () => {
    expect(DUEL_POINTS).toEqual({ win: 12, loss: 3, upsetBonus: 4 })
  })
})

// A fonte da verdade é o SQL (`duel_confirm_result`): a RPC calcula e grava, o TS só mostra. Este
// teste lê a migração e confere que os números da tela são os que o banco paga. Se um mudar sem o
// outro, a tela "Como pontua" passa a prometer o que o ranking não faz.
describe('espelho da RPC duel_confirm_result', () => {
  const sql = readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261215120300_duelos_result_rpcs.sql'),
    'utf8',
  )
  const body = sql.slice(sql.indexOf('function public.duel_confirm_result'))

  it('vitória e derrota iguais às do banco', () => {
    const m = body.match(/case when pl\.won then (\d+) else (\d+) end/)
    expect(m).not.toBeNull()
    expect(Number((m as RegExpMatchArray)[1])).toBe(DUEL_POINTS.win)
    expect(Number((m as RegExpMatchArray)[2])).toBe(DUEL_POINTS.loss)
  })

  it('bônus igual ao do banco, e só na vitória', () => {
    const m = body.match(/case when pl\.won\s+and[\s\S]*?then (\d+) else 0 end\) as pts/)
    expect(m).not.toBeNull()
    expect(Number((m as RegExpMatchArray)[1])).toBe(DUEL_POINTS.upsetBonus)
  })

  it('teto por par igual ao do banco', () => {
    const m = body.match(/sp\.side <> so\.side\) >= (\d+)/)
    expect(m).not.toBeNull()
    expect(Number((m as RegExpMatchArray)[1])).toBe(DUEL_LIMITS.pairMonthlyCap)
  })
})

describe('duelRulesText', () => {
  const lines = duelRulesText()
  const text = lines.join('\n')

  it('devolve linhas não vazias, uma regra por linha', () => {
    expect(lines.length).toBeGreaterThanOrEqual(5)
    for (const l of lines) expect(l.trim().length).toBeGreaterThan(0)
  })

  it('fala os pontos que o app paga', () => {
    expect(text).toContain(`${DUEL_POINTS.win} pontos`)
    expect(text).toContain(`${DUEL_POINTS.loss} pontos`)
    expect(text).toContain(`+${DUEL_POINTS.upsetBonus}`)
  })

  it('diz que dupla não divide, que amistoso não pontua e que o placar precisa de confirmação', () => {
    expect(text).toMatch(/dupla/i)
    expect(text).toMatch(/amistoso/i)
    expect(text).toMatch(/confirm/i)
    expect(text).toMatch(/contest/i)
  })

  it('o teto por par e o prazo saem das constantes, não de número escrito à mão', () => {
    expect(text).toContain(`${DUEL_LIMITS.pairMonthlyCap + 1}º duelo`)
    expect(text).toContain(`${DUEL_LIMITS.confirmTtlHours}h`)
    expect(text).toContain(`${DUEL_LIMITS.championMinDuels} duelos`)
  })

  it('devolve uma lista nova a cada chamada', () => {
    const a = duelRulesText()
    a.push('lixo')
    expect(duelRulesText()).not.toContain('lixo')
  })
})
