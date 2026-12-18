// lib/duelos/rules.test.ts
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { SPORT_BY_SLUG } from '@/lib/arenas/sports'
import {
  DUEL_LIMITS,
  DUEL_SPORTS,
  DUEL_STATUSES,
  SEAT_STATUSES,
  canTransition,
  isDuelSport,
  seatState,
  seatsFor,
  statusLabel,
  type DuelStatus,
  type SeatStatus,
} from './rules'

const NOW = new Date('2026-12-15T15:00:00.000Z')
const PAST = '2026-12-15T14:59:59.000Z'
const FUTURE = '2026-12-15T15:00:01.000Z'

describe('DUEL_SPORTS / isDuelSport', () => {
  it('são os cinco esportes com duelo', () => {
    expect([...DUEL_SPORTS]).toEqual(['beach_tennis', 'padel', 'tenis', 'futevolei', 'volei_praia'])
  })

  it('todo esporte de duelo existe no catálogo de modalidades das arenas', () => {
    for (const slug of DUEL_SPORTS) {
      expect(SPORT_BY_SLUG.has(slug)).toBe(true)
    }
  })

  it('aceita os cinco e recusa o resto', () => {
    for (const slug of DUEL_SPORTS) expect(isDuelSport(slug)).toBe(true)
    expect(isDuelSport('crossfit')).toBe(false)
    expect(isDuelSport('futebol')).toBe(false)
    expect(isDuelSport('custom:squash')).toBe(false)
    expect(isDuelSport('')).toBe(false)
    expect(isDuelSport('Padel')).toBe(false)
  })
})

describe('DUEL_LIMITS', () => {
  it('fixa os limites do plano', () => {
    expect(DUEL_LIMITS).toEqual({
      maxPending: 5,
      maxInvitesPerDay: 20,
      searchMinChars: 3,
      searchMaxResults: 20,
      linkTtlHours: 72,
      confirmTtlHours: 72,
      reminderHoursBefore: 24,
      championMinDuels: 5,
      pairMonthlyCap: 3,
    })
  })
})

describe('seatsFor', () => {
  it('simples tem exatamente A1 e B1, capitães', () => {
    expect(seatsFor('singles')).toEqual([
      { side: 'A', seat: 1, role: 'captain' },
      { side: 'B', seat: 1, role: 'captain' },
    ])
  })

  it.each(['doubles', 'mixed'] as const)('%s tem 4 vagas, com A2 e B2 parceiros', (format) => {
    const seats = seatsFor(format)
    expect(seats).toHaveLength(4)
    expect(seats).toEqual(
      expect.arrayContaining([
        { side: 'A', seat: 1, role: 'captain' },
        { side: 'B', seat: 1, role: 'captain' },
        { side: 'A', seat: 2, role: 'partner' },
        { side: 'B', seat: 2, role: 'partner' },
      ]),
    )
  })

  it('não devolve vaga repetida', () => {
    for (const format of ['singles', 'doubles', 'mixed'] as const) {
      const keys = seatsFor(format).map((s) => `${s.side}${s.seat}`)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('devolve cópia: mexer no resultado não muda a próxima chamada', () => {
    const first = seatsFor('singles')
    first.pop()
    first[0].role = 'partner'
    expect(seatsFor('singles')).toEqual([
      { side: 'A', seat: 1, role: 'captain' },
      { side: 'B', seat: 1, role: 'captain' },
    ])
  })
})

describe('seatState', () => {
  it('vaga convidada vencida vira expirada', () => {
    expect(seatState({ status: 'invited', expires_at: PAST }, NOW)).toBe('expired')
  })

  it('vaga aberta vencida vira expirada', () => {
    expect(seatState({ status: 'open', expires_at: PAST }, NOW)).toBe('expired')
  })

  it('vaga convidada ou aberta dentro do prazo segue como está', () => {
    expect(seatState({ status: 'invited', expires_at: FUTURE }, NOW)).toBe('invited')
    expect(seatState({ status: 'open', expires_at: FUTURE }, NOW)).toBe('open')
  })

  it('no instante exato do prazo já venceu (mesma régua do banco: expires_at <= now)', () => {
    expect(seatState({ status: 'invited', expires_at: NOW.toISOString() }, NOW)).toBe('expired')
  })

  it('vaga aberta ou convidada sem prazo não vale (falha fechada, como o banco)', () => {
    expect(seatState({ status: 'open', expires_at: null }, NOW)).toBe('expired')
    expect(seatState({ status: 'invited', expires_at: null }, NOW)).toBe('expired')
  })

  it('prazo ilegível não deixa a vaga aberta', () => {
    expect(seatState({ status: 'open', expires_at: 'ontem' }, NOW)).toBe('expired')
  })

  it('aceita nunca expira, nem com prazo vencido nem sem prazo', () => {
    expect(seatState({ status: 'accepted', expires_at: PAST }, NOW)).toBe('accepted')
    expect(seatState({ status: 'accepted', expires_at: null }, NOW)).toBe('accepted')
  })

  it('recusada e expirada ficam como estão', () => {
    expect(seatState({ status: 'declined', expires_at: PAST }, NOW)).toBe('declined')
    expect(seatState({ status: 'declined', expires_at: FUTURE }, NOW)).toBe('declined')
    expect(seatState({ status: 'expired', expires_at: FUTURE }, NOW)).toBe('expired')
  })
})

describe('canTransition', () => {
  it('o caminho feliz', () => {
    expect(canTransition('pending_seats', 'scheduled')).toBe(true)
    expect(canTransition('scheduled', 'awaiting_confirmation')).toBe(true)
    expect(canTransition('awaiting_confirmation', 'finished')).toBe(true)
  })

  it('placar contestado ou sem resposta em 72h', () => {
    expect(canTransition('awaiting_confirmation', 'contested')).toBe(true)
    expect(canTransition('awaiting_confirmation', 'expired')).toBe(true)
  })

  it('cancela até o placar ser lançado, e não depois', () => {
    expect(canTransition('pending_seats', 'cancelled')).toBe(true)
    expect(canTransition('scheduled', 'cancelled')).toBe(true)
    expect(canTransition('awaiting_confirmation', 'cancelled')).toBe(false)
  })

  it('convite que ninguém aceitou no prazo expira o duelo', () => {
    expect(canTransition('pending_seats', 'expired')).toBe(true)
  })

  it('não pula etapa', () => {
    expect(canTransition('pending_seats', 'awaiting_confirmation')).toBe(false)
    expect(canTransition('pending_seats', 'finished')).toBe(false)
    expect(canTransition('scheduled', 'finished')).toBe(false)
    expect(canTransition('scheduled', 'contested')).toBe(false)
  })

  it('não anda para trás', () => {
    expect(canTransition('finished', 'scheduled')).toBe(false)
    expect(canTransition('scheduled', 'pending_seats')).toBe(false)
    expect(canTransition('awaiting_confirmation', 'scheduled')).toBe(false)
  })

  it('estado final não sai do lugar', () => {
    const finals: DuelStatus[] = ['finished', 'contested', 'expired', 'cancelled']
    for (const from of finals) {
      for (const to of DUEL_STATUSES) {
        expect(canTransition(from, to)).toBe(false)
      }
    }
  })

  it('ficar no mesmo estado não é transição', () => {
    for (const s of DUEL_STATUSES) expect(canTransition(s, s)).toBe(false)
  })
})

describe('statusLabel', () => {
  it('todo estado tem texto em português, sem repetir', () => {
    const labels = DUEL_STATUSES.map((s) => statusLabel(s))
    for (const label of labels) expect(label.trim().length).toBeGreaterThan(0)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('textos', () => {
    expect(statusLabel('pending_seats')).toBe('Aguardando jogadores')
    expect(statusLabel('scheduled')).toBe('Agendado')
    expect(statusLabel('awaiting_confirmation')).toBe('Aguardando confirmação')
    expect(statusLabel('finished')).toBe('Finalizado')
    expect(statusLabel('contested')).toBe('Contestado')
    expect(statusLabel('expired')).toBe('Expirado')
    expect(statusLabel('cancelled')).toBe('Cancelado')
  })
})

// Os valores em código e o `check` da tabela são a mesma lista escrita duas vezes: quem muda um
// sem o outro faz o app tratar como "estado desconhecido" o que o banco aceita (ou o contrário).
describe('estados iguais aos do banco', () => {
  const sql = readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261215120000_duelos.sql'),
    'utf8',
  )

  /** Valores de `check (<coluna> in (...))` da tabela, na ordem em que estão escritos. */
  function checkValues(table: string, column: string): string[] {
    const start = sql.indexOf(`create table if not exists ${table} (`)
    expect(start).toBeGreaterThanOrEqual(0)
    const body = sql.slice(start, sql.indexOf('\n);', start))
    const m = body.match(new RegExp(`check\\s*\\(\\s*${column}\\s+in\\s*\\(([^)]*)\\)`))
    expect(m).not.toBeNull()
    return Array.from((m as RegExpMatchArray)[1].matchAll(/'([^']+)'/g), (x) => x[1])
  }

  it('duels.status', () => {
    expect([...DUEL_STATUSES].sort()).toEqual(checkValues('duels', 'status').sort())
  })

  it('duel_seats.status', () => {
    const seatStatuses: readonly SeatStatus[] = SEAT_STATUSES
    expect([...seatStatuses].sort()).toEqual(checkValues('duel_seats', 'status').sort())
  })
})
