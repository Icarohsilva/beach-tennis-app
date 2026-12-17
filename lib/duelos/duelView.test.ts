import { describe, it, expect } from 'vitest'
import {
  canViewDuel,
  dueInText,
  effectiveDuelStatus,
  opponentsOf,
  pendingForViewer,
  rankingFilters,
  seasonLabel,
  seatCanBeInvited,
  seatStateLabel,
  viewerActions,
  type DuelInfo,
  type DuelSeatInfo,
} from './duelView'

const NOW = new Date('2026-12-17T12:00:00Z')
const inH = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString()

function seat(p: Partial<DuelSeatInfo> & Pick<DuelSeatInfo, 'side'>): DuelSeatInfo {
  return {
    id: `seat-${p.side}${p.seat ?? 1}`,
    seat: 1,
    status: 'accepted',
    expiresAt: null,
    profileId: null,
    name: null,
    avatarUrl: null,
    invitedAt: null,
    hasLink: false,
    ...p,
  }
}

function duel(p: Partial<DuelInfo> = {}): DuelInfo {
  return {
    id: 'd1',
    sport: 'beach_tennis',
    format: 'singles',
    ranked: true,
    scoringMode: 'tiebreak',
    scoringTarget: 10,
    whenWhere: null,
    createdBy: 'ana',
    status: 'scheduled',
    expiresAt: inH(48),
    createdAt: inH(-24),
    seats: [
      seat({ side: 'A', profileId: 'ana', name: 'Ana' }),
      seat({ side: 'B', profileId: 'bia', name: 'Bia' }),
    ],
    result: null,
    myPoints: null,
    ...p,
  }
}

describe('dueInText', () => {
  it('mostra as horas que faltam, arredondando para cima', () => {
    expect(dueInText(inH(69), NOW)).toBe('vence em 69h')
    expect(dueInText(inH(68.2), NOW)).toBe('vence em 69h')
  })
  it('menos de 1h e vencido', () => {
    expect(dueInText(inH(0.3), NOW)).toBe('vence em menos de 1h')
    expect(dueInText(inH(-1), NOW)).toBe('venceu')
    expect(dueInText(null, NOW)).toBe('venceu')
    expect(dueInText('lixo', NOW)).toBe('venceu')
  })
})

describe('canViewDuel', () => {
  it('criador e quem tem vaga convidada ou aceita veem', () => {
    const d = duel({
      status: 'pending_seats',
      seats: [seat({ side: 'A', profileId: 'ana' }), seat({ side: 'B', profileId: 'bia', status: 'invited' })],
    })
    expect(canViewDuel(d, 'ana')).toBe(true)
    expect(canViewDuel(d, 'bia')).toBe(true)
  })
  it('quem não joga o duelo nunca vê', () => {
    expect(canViewDuel(duel(), 'caio')).toBe(false)
    expect(canViewDuel(duel(), '')).toBe(false)
    expect(canViewDuel(duel(), null)).toBe(false)
  })
  it('quem recusou não vê mais', () => {
    const d = duel({ seats: [seat({ side: 'A', profileId: 'ana' }), seat({ side: 'B', profileId: 'bia', status: 'declined' })] })
    expect(canViewDuel(d, 'bia')).toBe(false)
  })
})

describe('effectiveDuelStatus', () => {
  it('pending_seats com prazo vencido é expirado', () => {
    expect(effectiveDuelStatus(duel({ status: 'pending_seats', expiresAt: inH(-1) }), NOW)).toBe('expired')
    expect(effectiveDuelStatus(duel({ status: 'pending_seats', expiresAt: inH(1) }), NOW)).toBe('pending_seats')
  })
  it('placar pendente vencido é expirado', () => {
    const d = duel({
      status: 'awaiting_confirmation',
      result: { submittedBy: 'ana', scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(-0.1) },
    })
    expect(effectiveDuelStatus(d, NOW)).toBe('expired')
  })
})

describe('viewerActions', () => {
  const pending = (by: string) =>
    duel({
      status: 'awaiting_confirmation',
      result: { submittedBy: by, scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(70) },
    })

  it('confirmar/contestar só para o lado oposto a quem lançou', () => {
    expect(viewerActions(pending('ana'), 'bia', NOW).canConfirm).toBe(true)
    expect(viewerActions(pending('ana'), 'ana', NOW).canConfirm).toBe(false)
    expect(viewerActions(pending('ana'), 'ana', NOW).awaitingOpponent).toBe(true)
    expect(viewerActions(pending('bia'), 'ana', NOW).canConfirm).toBe(true)
    expect(viewerActions(pending('bia'), 'bia', NOW).awaitingOpponent).toBe(true)
  })

  it('placar vencido não oferece confirmar', () => {
    const d = duel({
      status: 'awaiting_confirmation',
      result: { submittedBy: 'ana', scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(-1) },
    })
    expect(viewerActions(d, 'bia', NOW).canConfirm).toBe(false)
  })

  it('cancelar some em awaiting_confirmation e nos finais', () => {
    expect(viewerActions(pending('ana'), 'ana', NOW).canCancel).toBe(false)
    expect(viewerActions(duel({ status: 'finished' }), 'ana', NOW).canCancel).toBe(false)
    expect(viewerActions(duel({ status: 'scheduled' }), 'bia', NOW).canCancel).toBe(true)
  })

  it('convidado que não respondeu não cancela, responde', () => {
    const d = duel({
      status: 'pending_seats',
      seats: [
        seat({ side: 'A', profileId: 'ana' }),
        seat({ side: 'B', profileId: 'bia', status: 'invited', expiresAt: inH(10) }),
      ],
    })
    expect(viewerActions(d, 'bia', NOW).canCancel).toBe(false)
    expect(viewerActions(d, 'bia', NOW).answerSeatId).toBe('seat-B1')
    expect(viewerActions(d, 'ana', NOW).canCancel).toBe(true)
    expect(viewerActions(d, 'ana', NOW).answerSeatId).toBeNull()
  })

  it('convite vencido não oferece resposta', () => {
    const d = duel({
      status: 'pending_seats',
      seats: [seat({ side: 'A', profileId: 'ana' }), seat({ side: 'B', profileId: 'bia', status: 'invited', expiresAt: inH(-1) })],
    })
    expect(viewerActions(d, 'bia', NOW).answerSeatId).toBeNull()
  })

  it('lançar placar só em duelo agendado e por quem joga', () => {
    expect(viewerActions(duel({ status: 'scheduled' }), 'ana', NOW).canSubmitResult).toBe(true)
    expect(viewerActions(duel({ status: 'pending_seats' }), 'ana', NOW).canSubmitResult).toBe(false)
    expect(viewerActions(duel({ status: 'scheduled' }), 'caio', NOW).canSubmitResult).toBe(false)
  })
})

describe('seatCanBeInvited', () => {
  const base = { status: 'pending_seats' as const }
  it('só o criador, com o duelo esperando, em vaga aberta sem dono ou recusada', () => {
    const open = seat({ side: 'B', status: 'open' })
    expect(seatCanBeInvited(duel({ ...base, seats: [seat({ side: 'A', profileId: 'ana' }), open] }), open, 'ana', NOW)).toBe(true)
    expect(seatCanBeInvited(duel({ ...base, seats: [open] }), open, 'bia', NOW)).toBe(false)
    const declined = seat({ side: 'B', status: 'declined', profileId: 'bia' })
    expect(seatCanBeInvited(duel(base), declined, 'ana', NOW)).toBe(true)
    const invited = seat({ side: 'B', status: 'invited', profileId: 'bia', expiresAt: inH(3) })
    expect(seatCanBeInvited(duel(base), invited, 'ana', NOW)).toBe(false)
    const expired = seat({ side: 'B', status: 'expired' })
    expect(seatCanBeInvited(duel(base), expired, 'ana', NOW)).toBe(false)
  })
  it('duelo vencido ou agendado não convida', () => {
    const open = seat({ side: 'B', status: 'open' })
    expect(seatCanBeInvited(duel({ status: 'pending_seats', expiresAt: inH(-1) }), open, 'ana', NOW)).toBe(false)
    expect(seatCanBeInvited(duel({ status: 'scheduled' }), open, 'ana', NOW)).toBe(false)
  })
})

describe('seatStateLabel', () => {
  it('usa o estado lido agora', () => {
    expect(seatStateLabel(seat({ side: 'B', status: 'open', hasLink: true, expiresAt: inH(5) }), NOW)).toBe('link enviado')
    expect(seatStateLabel(seat({ side: 'B', status: 'open', hasLink: false }), NOW)).toBe('aberta')
    expect(seatStateLabel(seat({ side: 'B', status: 'invited', expiresAt: inH(-1) }), NOW)).toBe('venceu')
    expect(seatStateLabel(seat({ side: 'B', status: 'invited', expiresAt: inH(1) }), NOW)).toBe('convidado')
    expect(seatStateLabel(seat({ side: 'B', status: 'accepted' }), NOW)).toBe('aceitou')
    expect(seatStateLabel(seat({ side: 'B', status: 'declined' }), NOW)).toBe('recusou')
  })
})

describe('opponentsOf', () => {
  it('os outros jogadores com dono, nunca eu', () => {
    expect(opponentsOf(duel(), 'ana').map((s) => s.profileId)).toEqual(['bia'])
    expect(opponentsOf(duel(), 'bia').map((s) => s.profileId)).toEqual(['ana'])
  })
})

describe('pendingForViewer', () => {
  it('separa convites a responder e placares a confirmar do resto', () => {
    const invite = duel({
      id: 'inv',
      status: 'pending_seats',
      createdBy: 'caio',
      seats: [
        seat({ side: 'A', profileId: 'caio', name: 'Caio' }),
        seat({ side: 'B', profileId: 'ana', status: 'invited', expiresAt: inH(30) }),
      ],
    })
    const confirm = duel({
      id: 'conf',
      status: 'awaiting_confirmation',
      result: { submittedBy: 'bia', scoreA: 8, scoreB: 10, status: 'pending', confirmBy: inH(69) },
    })
    const mine = duel({
      id: 'mine',
      status: 'awaiting_confirmation',
      result: { submittedBy: 'ana', scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(69) },
    })
    const sched = duel({ id: 'sched' })
    const { needsYou, others } = pendingForViewer([invite, confirm, mine, sched], 'ana', NOW)
    expect(needsYou.map((i) => [i.kind, i.duel.id])).toEqual([
      ['invite', 'inv'],
      ['confirm', 'conf'],
    ])
    expect(needsYou[0]).toMatchObject({ seatId: 'seat-B1', opponentName: 'Caio', deadline: inH(30) })
    expect(needsYou[1]).toMatchObject({ myScore: 8, theirScore: 10, opponentName: 'Bia' })
    expect(others.map((d) => d.id)).toEqual(['mine', 'sched'])
  })

  it('duelo vencido sai das duas listas', () => {
    const old = duel({ id: 'old', status: 'pending_seats', expiresAt: inH(-2) })
    expect(pendingForViewer([old], 'ana', NOW)).toEqual({ needsYou: [], others: [] })
  })
})

describe('rankingFilters', () => {
  const ctx = { sports: ['padel', 'beach_tennis'] as const, city: 'Belo Horizonte', arenas: [{ id: 'org1', name: 'Arena' }] }
  it('padrão: primeiro esporte da pessoa, Brasil', () => {
    expect(rankingFilters({}, { ...ctx, sports: [...ctx.sports] })).toEqual({ sport: 'padel', scope: { kind: 'br' }, scopeKey: 'br' })
  })
  it('esporte e recorte válidos', () => {
    expect(rankingFilters({ esporte: 'beach_tennis', recorte: 'cidade' }, { ...ctx, sports: [...ctx.sports] })).toEqual({
      sport: 'beach_tennis',
      scope: { kind: 'city', city: 'Belo Horizonte' },
      scopeKey: 'cidade',
    })
    expect(rankingFilters({ recorte: 'arena:org1' }, { ...ctx, sports: [...ctx.sports] }).scope).toEqual({ kind: 'arena', orgId: 'org1' })
  })
  it('lixo e arena alheia caem no padrão', () => {
    const r = rankingFilters({ esporte: 'xadrez', recorte: 'arena:outra' }, { ...ctx, sports: [...ctx.sports] })
    expect(r.sport).toBe('padel')
    expect(r.scope).toEqual({ kind: 'br' })
    expect(rankingFilters({ recorte: 'cidade' }, { sports: ['padel'], city: null, arenas: [] }).scope).toEqual({ kind: 'br' })
  })
  it('esporte fora do perfil da pessoa ainda pode ser visto se for de duelo', () => {
    expect(rankingFilters({ esporte: 'tenis' }, { ...ctx, sports: [...ctx.sports] }).sport).toBe('tenis')
  })
})

describe('seasonLabel', () => {
  it('dia e mês abreviado', () => {
    expect(seasonLabel('2026-10-01', '2026-12-31')).toBe('1 out – 31 dez')
  })
})
