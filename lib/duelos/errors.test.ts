import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { DUEL_ERROR_MESSAGES, DUEL_GENERIC_ERROR, duelErrorCode, duelErrorMessage } from './errors'

describe('duelErrorMessage', () => {
  it('traduz cada código conhecido para português, sem vazar o código', () => {
    for (const [code, text] of Object.entries(DUEL_ERROR_MESSAGES)) {
      expect(duelErrorMessage(code)).toBe(text)
      expect(text).not.toMatch(/DUEL_/)
      expect(text.length).toBeGreaterThan(10)
    }
  })

  it('aceita texto em volta do código', () => {
    expect(duelErrorCode('ERROR: DUEL_SEAT_TAKEN')).toBe('DUEL_SEAT_TAKEN')
    expect(duelErrorMessage('ERROR:  DUEL_SEAT_EXPIRED (P0001)')).toBe(DUEL_ERROR_MESSAGES.DUEL_SEAT_EXPIRED)
  })

  it('código desconhecido, vazio ou não-texto vira o genérico', () => {
    expect(duelErrorMessage('DUEL_NAO_EXISTE')).toBe(DUEL_GENERIC_ERROR)
    expect(duelErrorMessage('duplicate key value')).toBe(DUEL_GENERIC_ERROR)
    expect(duelErrorMessage(undefined)).toBe(DUEL_GENERIC_ERROR)
    expect(duelErrorMessage(null)).toBe(DUEL_GENERIC_ERROR)
    expect(duelErrorCode(42 as never)).toBeNull()
  })

  it('todo código que as RPCs levantam tem tradução', () => {
    const dir = join(__dirname, '../../supabase/migrations')
    const sql = [
      '20261215120200_duelos_seat_rpcs.sql',
      '20261215120300_duelos_result_rpcs.sql',
      '20261215120400_duelos_blocked_check.sql',
      '20261215120600_duelos_captain_flow.sql',
      '20261215120700_duelos_extend_on_b1_accept.sql',
    ]
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .join('\n')
    const raised = new Set(Array.from(sql.matchAll(/raise exception '(DUEL_[A-Z_]+)'/g), (m) => m[1]))
    expect(raised.size).toBeGreaterThan(5)
    for (const code of Array.from(raised)) expect(Object.keys(DUEL_ERROR_MESSAGES)).toContain(code)
  })

  it('as recusas do convite de dupla dizem quem convida cada vaga', () => {
    expect(DUEL_ERROR_MESSAGES.DUEL_NOT_INVITER).toMatch(/capitão/)
    expect(DUEL_ERROR_MESSAGES.DUEL_PARTNER_SEAT_CLOSED).toMatch(/aceitar/)
  })

  it('o bloqueio não diz quem bloqueou quem', () => {
    const text = DUEL_ERROR_MESSAGES.DUEL_BLOCKED
    expect(text).not.toMatch(/bloque/i)
    expect(duelErrorMessage('DUEL_BLOCKED')).toBe(text)
  })
})
