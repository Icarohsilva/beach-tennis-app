import { describe, it, expect } from 'vitest'
import {
  canViewDuel,
  confirmedPointsText,
  emptySeatName,
  formatParam,
  mixedNeedGenders,
  partnerSeatClosed,
  pendingSeatsNote,
  sideNames,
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

  it('lado gravado (submitted_side) vale mesmo sem a vaga de quem lançou (conta apagada)', () => {
    const d = duel({
      status: 'awaiting_confirmation',
      result: { submittedBy: null, submittedSide: 'A', scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(70) },
    })
    expect(viewerActions(d, 'bia', NOW).canConfirm).toBe(true)
    expect(viewerActions(d, 'ana', NOW).awaitingOpponent).toBe(true)
    expect(viewerActions(d, 'ana', NOW).canConfirm).toBe(false)
  })

  it('sem lado gravado, deduz pela vaga aceita de quem lançou', () => {
    const d = duel({
      status: 'awaiting_confirmation',
      result: { submittedBy: 'ana', submittedSide: null, scoreA: 10, scoreB: 8, status: 'pending', confirmBy: inH(70) },
    })
    expect(viewerActions(d, 'bia', NOW).canConfirm).toBe(true)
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
    // vencida reabre (T18): gravada como `expired` ou convite por busca que venceu antes do cron
    const expired = seat({ side: 'B', status: 'expired' })
    expect(seatCanBeInvited(duel(base), expired, 'ana', NOW)).toBe(true)
    const lapsed = seat({ side: 'B', status: 'invited', profileId: 'bia', expiresAt: inH(-1) })
    expect(seatCanBeInvited(duel(base), lapsed, 'ana', NOW)).toBe(true)
    const accepted = seat({ side: 'B', status: 'accepted', profileId: 'bia' })
    expect(seatCanBeInvited(duel(base), accepted, 'ana', NOW)).toBe(false)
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
    expect(rankingFilters({}, { ...ctx, sports: [...ctx.sports] })).toEqual({
      sport: 'padel',
      format: 'singles',
      scope: { kind: 'br' },
      scopeKey: 'br',
    })
  })
  it('esporte e recorte válidos', () => {
    expect(rankingFilters({ esporte: 'beach_tennis', recorte: 'cidade' }, { ...ctx, sports: [...ctx.sports] })).toEqual({
      sport: 'beach_tennis',
      format: 'singles',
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
  it('formato: simples, dupla ou mista; lixo cai em simples', () => {
    const c = { ...ctx, sports: [...ctx.sports] }
    expect(rankingFilters({ formato: 'dupla' }, c).format).toBe('doubles')
    expect(rankingFilters({ formato: 'mista' }, c).format).toBe('mixed')
    expect(rankingFilters({ formato: 'trio' }, c).format).toBe('singles')
  })
  it('parâmetro repetido na URL (array) não quebra: vale o primeiro', () => {
    const c = { ...ctx, sports: [...ctx.sports] }
    const r = rankingFilters({ esporte: ['tenis', 'padel'], recorte: ['cidade', 'br'], formato: ['mista'] }, c)
    expect(r).toMatchObject({ sport: 'tenis', format: 'mixed', scopeKey: 'cidade' })
    expect(rankingFilters({ recorte: [] as string[] }, c).scopeKey).toBe('br')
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

// ---------------------------------------------------------------------------
// Dupla e mista (T19)
// ---------------------------------------------------------------------------

function doubles(p: Partial<DuelInfo> = {}, seats: Partial<Record<'A1' | 'A2' | 'B1' | 'B2', Partial<DuelSeatInfo>>> = {}): DuelInfo {
  const mk = (side: 'A' | 'B', n: 1 | 2, extra: Partial<DuelSeatInfo>) =>
    seat({ side, seat: n, id: `${side}${n}`, status: 'open', ...extra })
  return duel({
    format: 'doubles',
    status: 'pending_seats',
    seats: [
      mk('A', 1, { status: 'accepted', profileId: 'ana', name: 'Ana', ...seats.A1 }),
      mk('A', 2, { ...seats.A2 }),
      mk('B', 1, { ...seats.B1 }),
      mk('B', 2, { ...seats.B2 }),
    ],
    ...p,
  })
}
const seatOf = (d: DuelInfo, id: string) => d.seats.find((s) => s.id === id)!

describe('seatCanBeInvited em dupla', () => {
  it('A2 e B1 são do criador; B2 é do capitão adversário, só depois de ele aceitar', () => {
    const waiting = doubles()
    expect(seatCanBeInvited(waiting, seatOf(waiting, 'A2'), 'ana', NOW)).toBe(true)
    expect(seatCanBeInvited(waiting, seatOf(waiting, 'B1'), 'ana', NOW)).toBe(true)
    expect(seatCanBeInvited(waiting, seatOf(waiting, 'B2'), 'ana', NOW)).toBe(false)

    const b1in = doubles({}, { B1: { status: 'accepted', profileId: 'bia', name: 'Bia' } })
    expect(seatCanBeInvited(b1in, seatOf(b1in, 'B2'), 'bia', NOW)).toBe(true)
    expect(seatCanBeInvited(b1in, seatOf(b1in, 'B2'), 'ana', NOW)).toBe(false)
    // B1 só convidada (ainda não aceitou): a B2 continua fechada para ela
    const b1inv = doubles({}, { B1: { status: 'invited', profileId: 'bia', expiresAt: inH(5) } })
    expect(seatCanBeInvited(b1inv, seatOf(b1inv, 'B2'), 'bia', NOW)).toBe(false)
  })
  it('a B2 recusada ou vencida reabre para o capitão', () => {
    const d = doubles({}, { B1: { status: 'accepted', profileId: 'bia' }, B2: { status: 'declined', profileId: 'caio' } })
    expect(seatCanBeInvited(d, seatOf(d, 'B2'), 'bia', NOW)).toBe(true)
    const e = doubles({}, { B1: { status: 'accepted', profileId: 'bia' }, B2: { status: 'expired' } })
    expect(seatCanBeInvited(e, seatOf(e, 'B2'), 'bia', NOW)).toBe(true)
  })
})

describe('partnerSeatClosed', () => {
  it('B2 fica fechada até a B1 aceitar; simples nunca tem', () => {
    const d = doubles()
    expect(partnerSeatClosed(d, seatOf(d, 'B2'), NOW)).toBe(true)
    expect(partnerSeatClosed(d, seatOf(d, 'A2'), NOW)).toBe(false)
    const ok = doubles({}, { B1: { status: 'accepted', profileId: 'bia' } })
    expect(partnerSeatClosed(ok, seatOf(ok, 'B2'), NOW)).toBe(false)
    const s = duel({ status: 'pending_seats' })
    expect(partnerSeatClosed(s, s.seats[1], NOW)).toBe(false)
    // duelo que já não espera jogadores não mostra vaga "fechada"
    const gone = doubles({ status: 'cancelled' })
    expect(partnerSeatClosed(gone, seatOf(gone, 'B2'), NOW)).toBe(false)
  })
})

describe('emptySeatName', () => {
  it('nomeia a vaga vazia do ponto de vista de quem olha', () => {
    const d = doubles({}, { B1: { status: 'accepted', profileId: 'bia', name: 'Bia' } })
    expect(emptySeatName(d, seatOf(d, 'A2'), 'ana')).toBe('Seu parceiro')
    expect(emptySeatName(d, seatOf(d, 'B2'), 'ana')).toBe('Parceiro de Bia')
    expect(emptySeatName(d, seatOf(d, 'B2'), 'bia')).toBe('Seu parceiro')
    expect(emptySeatName(d, seatOf(d, 'A2'), 'bia')).toBe('Parceiro de Ana')
    const fresh = doubles()
    expect(emptySeatName(fresh, seatOf(fresh, 'B1'), 'ana')).toBe('Adversário')
    expect(emptySeatName(fresh, seatOf(fresh, 'B2'), 'ana')).toBe('Parceiro do adversário')
  })
})

describe('sideNames', () => {
  it('junta quem aceitou do lado; "Você" para quem olha', () => {
    const d = doubles(
      { status: 'scheduled' },
      {
        A2: { status: 'accepted', profileId: 'davi', name: 'Davi' },
        B1: { status: 'accepted', profileId: 'bia', name: 'Bia' },
        B2: { status: 'accepted', profileId: 'caio', name: 'Caio' },
      },
    )
    expect(sideNames(d, 'A', 'ana')).toBe('Você + Davi')
    expect(sideNames(d, 'B', 'ana')).toBe('Bia + Caio')
    expect(sideNames(duel(), 'B', 'ana')).toBe('Bia')
    expect(sideNames(doubles(), 'B', 'ana')).toBe('Lado B')
  })
})

describe('pendingSeatsNote', () => {
  it('simples espera o adversário; dupla espera as 4 vagas', () => {
    expect(pendingSeatsNote(duel())).toMatch(/adversário aceitar/)
    expect(pendingSeatsNote(doubles())).toMatch(/4 vagas/)
  })
})

describe('confirmedPointsText', () => {
  it('nunca diz "+0 pontos": zero é o teto do par', () => {
    expect(confirmedPointsText(12)).toBe('Placar confirmado: +12 pontos para você.')
    expect(confirmedPointsText(0)).not.toMatch(/\+0/)
    expect(confirmedPointsText(0)).toMatch(/não somou pontos/)
    expect(confirmedPointsText(undefined)).toBe('Placar confirmado.')
  })
})

describe('formatParam', () => {
  it('formato do duelo ↔ valor na URL', () => {
    expect(formatParam('singles')).toBe('simples')
    expect(formatParam('doubles')).toBe('dupla')
    expect(formatParam('mixed')).toBe('mista')
  })
})

describe('pendingForViewer em dupla', () => {
  it('convite para a vaga de parceiro diz quem chamou e que é para fazer dupla', () => {
    const d = doubles({ id: 'dp' }, {
      B1: { status: 'accepted', profileId: 'bia', name: 'Bia' },
      B2: { status: 'invited', profileId: 'caio', expiresAt: inH(10) },
    })
    const { needsYou } = pendingForViewer([d], 'caio', NOW)
    expect(needsYou[0]).toMatchObject({ kind: 'invite', seatId: 'B2', opponentName: 'Bia', asPartner: true })
    const a2 = doubles({ id: 'da' }, { A2: { status: 'invited', profileId: 'davi', expiresAt: inH(10) } })
    expect(pendingForViewer([a2], 'davi', NOW).needsYou[0]).toMatchObject({ opponentName: 'Ana', asPartner: true })
    const b1 = doubles({ id: 'db' }, { B1: { status: 'invited', profileId: 'bia', expiresAt: inH(10) } })
    expect(pendingForViewer([b1], 'bia', NOW).needsYou[0]).toMatchObject({ opponentName: 'Ana', asPartner: false })
  })
})

describe('mixedNeedGenders', () => {
  it('cada vaga pede o gênero oposto ao de quem está (aceito ou convidado no prazo) no outro lugar do lado', () => {
    const d = doubles(
      { format: 'mixed' },
      {
        A2: { status: 'invited', profileId: 'davi', expiresAt: inH(5) },
        B1: { status: 'accepted', profileId: 'bia' },
        B2: { status: 'invited', profileId: 'caio', expiresAt: inH(-1) },
      },
    )
    const g = new Map<string, 'M' | 'F' | null>([['ana', 'F'], ['davi', 'M'], ['bia', 'F'], ['caio', 'M']])
    const out = mixedNeedGenders(d.seats, g, NOW)
    expect(out.get('A2')).toBe('M') // ao lado da Ana
    expect(out.get('A1')).toBe('F') // ao lado do Davi (convite vivo)
    expect(out.get('B2')).toBe('M') // ao lado da Bia
    expect(out.get('B1')).toBeNull() // o convite do Caio venceu: não conta
  })
  it('gênero em branco ao lado não pede nada (o servidor recusa)', () => {
    const d = doubles({ format: 'mixed' })
    expect(mixedNeedGenders(d.seats, new Map([['ana', null]]), NOW).get('A2')).toBeNull()
  })
})
