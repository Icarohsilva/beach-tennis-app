// lib/duelos/mixed.test.ts
import { describe, it, expect } from 'vitest'
import {
  MIXED_GENDER_REQUIRED,
  canOpenPartnerSeat,
  mixedJoinError,
  mixedSideError,
  neededGender,
  seatInviter,
} from './mixed'

describe('mixedSideError', () => {
  it('um homem e uma mulher: lado válido, em qualquer ordem', () => {
    expect(mixedSideError(['M', 'F'])).toBeNull()
    expect(mixedSideError(['F', 'M'])).toBeNull()
  })

  it('dois do mesmo gênero: recusa', () => {
    expect(mixedSideError(['M', 'M'])).toMatch(/um homem e uma mulher/)
    expect(mixedSideError(['F', 'F'])).toMatch(/um homem e uma mulher/)
  })

  it('gênero em branco pede para preencher', () => {
    expect(mixedSideError(['M', null])).toBe(MIXED_GENDER_REQUIRED)
    expect(mixedSideError([null])).toBe(MIXED_GENDER_REQUIRED)
    expect(MIXED_GENDER_REQUIRED).toBe('Preencha o gênero para jogar mista.')
  })

  it('lado ainda incompleto (uma pessoa com gênero) não é conflito', () => {
    expect(mixedSideError(['M'])).toBeNull()
    expect(mixedSideError([])).toBeNull()
  })

  it('valor que não é M nem F conta como em branco (falha fechada)', () => {
    expect(mixedSideError(['M', 'X' as never])).toBe(MIXED_GENDER_REQUIRED)
  })
})

describe('neededGender', () => {
  it('o gênero que falta no lado', () => {
    expect(neededGender(['M'])).toBe('F')
    expect(neededGender(['F'])).toBe('M')
  })

  it('lado vazio: qualquer gênero (null)', () => {
    expect(neededGender([])).toBeNull()
  })

  it('quem está no lado sem gênero, ou lado cheio: não há gênero a pedir (null)', () => {
    expect(neededGender([null])).toBeNull()
    expect(neededGender(['M', 'F'])).toBeNull()
    expect(neededGender(['M', 'M'])).toBeNull()
  })
})

describe('mixedJoinError', () => {
  it('quem entra sem gênero: pede para preencher', () => {
    expect(mixedJoinError(['M'], null)).toBe(MIXED_GENDER_REQUIRED)
    expect(mixedJoinError([], null)).toBe(MIXED_GENDER_REQUIRED)
  })

  it('o gênero errado diz qual entra na vaga', () => {
    expect(mixedJoinError(['M'], 'M')).toBe('Na mista, cada lado tem um homem e uma mulher: nesta vaga entra uma jogadora.')
    expect(mixedJoinError(['F'], 'F')).toMatch(/entra um jogador\.$/)
  })

  it('o gênero que falta, ou lado vazio: entra', () => {
    expect(mixedJoinError(['M'], 'F')).toBeNull()
    expect(mixedJoinError([], 'M')).toBeNull()
  })

  it('quem já está no lado sem gênero: o lado inteiro pede gênero', () => {
    expect(mixedJoinError([null], 'F')).toBe(MIXED_GENDER_REQUIRED)
  })
})

describe('canOpenPartnerSeat', () => {
  const pending = { format: 'doubles' as const, status: 'pending_seats' as const }

  it('B2 só abre depois de B1 aceitar', () => {
    expect(canOpenPartnerSeat(pending, 'open')).toBe(false)
    expect(canOpenPartnerSeat(pending, 'invited')).toBe(false)
    expect(canOpenPartnerSeat(pending, 'declined')).toBe(false)
    expect(canOpenPartnerSeat(pending, 'expired')).toBe(false)
    expect(canOpenPartnerSeat(pending, null)).toBe(false)
    expect(canOpenPartnerSeat(pending, 'accepted')).toBe(true)
    expect(canOpenPartnerSeat({ format: 'mixed', status: 'pending_seats' }, 'accepted')).toBe(true)
  })

  it('simples não tem vaga de parceiro; duelo que não espera jogadores não abre vaga', () => {
    expect(canOpenPartnerSeat({ format: 'singles', status: 'pending_seats' }, 'accepted')).toBe(false)
    expect(canOpenPartnerSeat({ format: 'doubles', status: 'scheduled' }, 'accepted')).toBe(false)
    expect(canOpenPartnerSeat({ format: 'doubles', status: 'cancelled' }, 'accepted')).toBe(false)
  })
})

describe('seatInviter', () => {
  it('o criador convida o próprio parceiro (A2) e o capitão adversário (B1)', () => {
    expect(seatInviter('A', 2)).toBe('creator')
    expect(seatInviter('B', 1)).toBe('creator')
  })

  it('o capitão adversário (B1) convida o parceiro dele (B2)', () => {
    expect(seatInviter('B', 2)).toBe('opponent_captain')
  })

  it('a vaga do criador (A1) não se convida', () => {
    expect(seatInviter('A', 1)).toBeNull()
  })
})
