import { describe, it, expect } from 'vitest'
import { parseTotalpassEvent } from './totalpass'

const VALID_EVENT = JSON.stringify({
  type: 'CHECK_IN_CREATED',
  endpoint: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
  check_in: {
    started_at: '2026-12-07T14:30:00-03:00',
    plan_code: 'PLN1',
    expires_at: '2026-12-07T18:00:00-03:00',
  },
  place: { place: 'uuid-123', name: 'Academia Teste', code: 'PLC1' },
  user: {
    name: 'Fulano da Silva',
    email: 'fulano@example.com',
    phone: '31999999999',
    document_number: '12345678900',
    document_type: 'CPF',
    code: 'TP-USR-1',
  },
})

describe('parseTotalpassEvent', () => {
  it('parses a CHECK_IN_CREATED event', () => {
    const result = parseTotalpassEvent(VALID_EVENT)
    expect(result).toEqual({
      kind: 'checkin',
      endpoint: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
      partnerMemberId: 'TP-USR-1',
      memberName: 'Fulano da Silva',
      checkinDate: '2026-12-07',
      checkinAt: new Date('2026-12-07T14:30:00-03:00').toISOString(),
      externalRef: 'https://admin.staging.totalpass.com/api/v1/webhook_confirmations/abcdef123456',
    })
  })

  it('ignores events that are not CHECK_IN_CREATED', () => {
    expect(parseTotalpassEvent(JSON.stringify({ type: 'OTHER_EVENT' }))).toEqual({ kind: 'ignored' })
  })

  it('throws when required fields are missing', () => {
    expect(() => parseTotalpassEvent(JSON.stringify({ type: 'CHECK_IN_CREATED' }))).toThrow(
      /malformado/,
    )
  })

  it('throws when started_at is not a valid date', () => {
    const bad = JSON.stringify({
      type: 'CHECK_IN_CREATED',
      endpoint: 'https://x/y',
      check_in: { started_at: 'not-a-date' },
      user: { code: 'U1' },
    })
    expect(() => parseTotalpassEvent(bad)).toThrow(/malformado/)
  })

  it('returns null memberName when user.name is absent', () => {
    const noName = JSON.stringify({
      type: 'CHECK_IN_CREATED',
      endpoint: 'https://x/y',
      check_in: { started_at: '2026-12-07T10:00:00-03:00' },
      user: { code: 'U1' },
    })
    const result = parseTotalpassEvent(noName)
    expect(result).toMatchObject({ memberName: null })
  })
})
