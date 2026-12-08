import { describe, expect, it } from 'vitest'
import { buildOrgCards, buildStudentCards } from './cards'
import type { RetroCard } from './cards'
import type { OrgStats, StudentStats } from './stats'

const STUDENT_CTX = { firstName: 'Ana', arenaName: 'Arena Praia', windowLabel: '22 jul a 8 dez' }
const ORG_CTX = { arenaName: 'Arena Praia', windowLabel: '22 jul a 8 dez' }

const STUDENT_FULL: StudentStats = {
  presencas: 12,
  checkins: 5,
  treinos: 14,
  firstTrainingDate: '2026-07-22',
  favoriteWeekday: { weekday: 3, days: 6 },
  favoriteHour: { hour: 19, count: 7 },
  strongestMonth: { month: '2026-09', treinos: 6 },
  longestStreakWeeks: 4,
}

const STUDENT_EMPTY: StudentStats = {
  presencas: 0,
  checkins: 0,
  treinos: 0,
  firstTrainingDate: null,
  favoriteWeekday: null,
  favoriteHour: null,
  strongestMonth: null,
  longestStreakWeeks: 0,
}

const ORG_FULL: OrgStats = {
  presencas: 980,
  checkins: 310,
  treinos: 1234,
  activeStudents: 79,
  sessionsHeld: 412,
  strongestMonth: { month: '2026-10', treinos: 301 },
  busiestWeekday: { weekday: 2, treinos: 250 },
  busiestHour: { hour: 18, presencas: 140 },
  topClass: { name: 'Beach Tennis Iniciante', presencas: 220 },
  topStudents: [
    { studentId: 'aluno-secreto-1', treinos: 60 },
    { studentId: 'aluno-secreto-2', treinos: 55 },
    { studentId: 'aluno-secreto-3', treinos: 50 },
  ],
}

const ORG_EMPTY: OrgStats = {
  presencas: 0,
  checkins: 0,
  treinos: 0,
  activeStudents: 0,
  sessionsHeld: 0,
  strongestMonth: null,
  busiestWeekday: null,
  busiestHour: null,
  topClass: null,
  topStudents: [],
}

function student(over: Partial<StudentStats> = {}): StudentStats {
  return { ...STUDENT_FULL, ...over }
}

function org(over: Partial<OrgStats> = {}): OrgStats {
  return { ...ORG_FULL, ...over }
}

function find(cards: RetroCard[], kind: RetroCard['kind']): RetroCard | undefined {
  return cards.find((c) => c.kind === kind)
}

function kindsOf(cards: RetroCard[]): string[] {
  return cards.map((c) => c.kind)
}

/** Todo texto que o cartão imprime: eyebrow, headline, note e cada stat. */
function allTexts(cards: RetroCard[]): string[] {
  return cards.flatMap((c) => [
    c.eyebrow,
    c.headline,
    ...(c.note !== undefined ? [c.note] : []),
    ...c.stats.flatMap((s) => [s.value, s.label]),
  ])
}

describe('buildStudentCards: deck completo', () => {
  it('devolve os cartões na ordem do deck', () => {
    expect(kindsOf(buildStudentCards(STUDENT_FULL, STUDENT_CTX))).toEqual([
      'abertura',
      'treinos',
      'presencas_checkins',
      'ritmo',
      'mes_sequencia',
      'resumo',
    ])
  })

  it('abertura: título com a arena, nome no eyebrow e o período na nota', () => {
    const abertura = find(buildStudentCards(STUDENT_FULL, STUDENT_CTX), 'abertura')!
    expect(abertura.headline).toBe('Seu 2026 na Arena Praia')
    expect(abertura.note).toBe('22 jul a 8 dez')
    expect(abertura.eyebrow).toContain('Ana')
    expect(abertura.stats).toEqual([])
  })

  it('abertura sem primeiro nome cai num eyebrow sem buraco', () => {
    const abertura = find(
      buildStudentCards(STUDENT_FULL, { ...STUDENT_CTX, firstName: '   ' }),
      'abertura',
    )!
    expect(abertura.eyebrow).toBe('Sua retrospectiva')
    expect(abertura.eyebrow).not.toMatch(/,\s*$/)
  })

  it('abertura sem período não leva a chave note', () => {
    const abertura = find(
      buildStudentCards(STUDENT_FULL, { ...STUDENT_CTX, windowLabel: '' }),
      'abertura',
    )!
    expect('note' in abertura).toBe(false)
  })

  it('treinos: o número grande formatado, com o rótulo no plural', () => {
    const treinos = find(buildStudentCards(student({ treinos: 1234 }), STUDENT_CTX), 'treinos')!
    expect(treinos.stats).toEqual([{ value: '1.234', label: 'treinos' }])
  })

  it('treinos: o cartão some sem nenhum treino', () => {
    const cards = buildStudentCards(student({ treinos: 0 }), STUDENT_CTX)
    expect(find(cards, 'treinos')).toBeUndefined()
  })
})

describe('buildStudentCards: presenças e check-ins', () => {
  it('com os dois, traz os dois stats e a nota que explica a diferença', () => {
    const card = find(buildStudentCards(STUDENT_FULL, STUDENT_CTX), 'presencas_checkins')!
    expect(card.stats).toEqual([
      { value: '12', label: 'presenças confirmadas' },
      { value: '5', label: 'check-ins realizados' },
    ])
    expect(card.note).toBe('Check-in: você avisou que chegou. Presença: confirmada na chamada.')
  })

  it('sem check-ins fica só a presença e nenhuma nota', () => {
    const card = find(
      buildStudentCards(student({ checkins: 0 }), STUDENT_CTX),
      'presencas_checkins',
    )!
    expect(card.stats).toEqual([{ value: '12', label: 'presenças confirmadas' }])
    expect(card.note).toBeUndefined()
    expect('note' in card).toBe(false)
  })

  it('sem presenças fica só o check-in e nenhuma nota', () => {
    const card = find(
      buildStudentCards(student({ presencas: 0 }), STUDENT_CTX),
      'presencas_checkins',
    )!
    expect(card.stats).toEqual([{ value: '5', label: 'check-ins realizados' }])
    expect(card.note).toBeUndefined()
    expect('note' in card).toBe(false)
  })

  it('o cartão some quando não há presença nem check-in', () => {
    const cards = buildStudentCards(student({ presencas: 0, checkins: 0 }), STUDENT_CTX)
    expect(find(cards, 'presencas_checkins')).toBeUndefined()
  })
})

describe('buildStudentCards: ritmo', () => {
  it('traz o dia e o horário favoritos', () => {
    const card = find(buildStudentCards(STUDENT_FULL, STUDENT_CTX), 'ritmo')!
    expect(card.stats.map((s) => s.value)).toEqual(['quarta-feira', '19h'])
  })

  it('sem horário favorito fica só o dia', () => {
    const card = find(buildStudentCards(student({ favoriteHour: null }), STUDENT_CTX), 'ritmo')!
    expect(card.stats.map((s) => s.value)).toEqual(['quarta-feira'])
  })

  it('o cartão some sem dia favorito', () => {
    const cards = buildStudentCards(student({ favoriteWeekday: null }), STUDENT_CTX)
    expect(find(cards, 'ritmo')).toBeUndefined()
  })

  it('o nome do dia vem da tabela, sem recapitalizar', () => {
    const card = find(
      buildStudentCards(student({ favoriteWeekday: { weekday: 0, days: 3 } }), STUDENT_CTX),
      'ritmo',
    )!
    expect(card.stats[0].value).toBe('domingo')
  })
})

describe('buildStudentCards: mês mais forte e sequência', () => {
  it('traz o mês por extenso e a sequência', () => {
    const card = find(buildStudentCards(STUDENT_FULL, STUDENT_CTX), 'mes_sequencia')!
    expect(card.stats).toEqual([
      { value: 'setembro', label: 'mês mais forte' },
      { value: '4', label: 'semanas seguidas' },
    ])
  })

  it('a sequência só aparece a partir de 2 semanas', () => {
    const um = find(
      buildStudentCards(student({ longestStreakWeeks: 1 }), STUDENT_CTX),
      'mes_sequencia',
    )!
    expect(um.stats.map((s) => s.value)).toEqual(['setembro'])

    const dois = find(
      buildStudentCards(student({ longestStreakWeeks: 2 }), STUDENT_CTX),
      'mes_sequencia',
    )!
    expect(dois.stats.map((s) => s.value)).toEqual(['setembro', '2'])
  })

  it('sem mês forte fica só a sequência', () => {
    const card = find(
      buildStudentCards(student({ strongestMonth: null }), STUDENT_CTX),
      'mes_sequencia',
    )!
    expect(card.stats).toEqual([{ value: '4', label: 'semanas seguidas' }])
  })

  it('o cartão some sem mês forte e com sequência curta', () => {
    const cards = buildStudentCards(
      student({ strongestMonth: null, longestStreakWeeks: 1 }),
      STUDENT_CTX,
    )
    expect(find(cards, 'mes_sequencia')).toBeUndefined()
  })
})

describe('buildStudentCards: resumo', () => {
  it('traz os três números e o período na nota', () => {
    const card = find(buildStudentCards(STUDENT_FULL, STUDENT_CTX), 'resumo')!
    expect(card.stats).toEqual([
      { value: '14', label: 'treinos' },
      { value: '12', label: 'presenças confirmadas' },
      { value: '5', label: 'check-ins realizados' },
    ])
    expect(card.note).toBe('22 jul a 8 dez')
    expect(card.headline).toContain('Arena Praia')
  })

  it('descarta os stats zerados e mantém os treinos sempre', () => {
    const card = find(
      buildStudentCards(student({ presencas: 0, checkins: 0 }), STUDENT_CTX),
      'resumo',
    )!
    expect(card.stats).toEqual([{ value: '14', label: 'treinos' }])

    const zerado = find(buildStudentCards(STUDENT_EMPTY, STUDENT_CTX), 'resumo')!
    expect(zerado.stats).toEqual([{ value: '0', label: 'treinos' }])
  })

  it('sem nenhum dado sobram só a abertura e o resumo', () => {
    expect(kindsOf(buildStudentCards(STUDENT_EMPTY, STUDENT_CTX))).toEqual(['abertura', 'resumo'])
  })
})

describe('buildStudentCards: plural e singular', () => {
  it('1 treino, 2 treinos, nunca "1 treinos"', () => {
    const um = buildStudentCards(student({ treinos: 1 }), STUDENT_CTX)
    expect(find(um, 'treinos')!.stats[0]).toEqual({ value: '1', label: 'treino' })
    expect(find(um, 'resumo')!.stats[0]).toEqual({ value: '1', label: 'treino' })

    const dois = buildStudentCards(student({ treinos: 2 }), STUDENT_CTX)
    expect(find(dois, 'treinos')!.stats[0]).toEqual({ value: '2', label: 'treinos' })
  })

  it('1 presença confirmada e 1 check-in realizado no singular', () => {
    const um = buildStudentCards(student({ presencas: 1, checkins: 1 }), STUDENT_CTX)
    expect(find(um, 'presencas_checkins')!.stats).toEqual([
      { value: '1', label: 'presença confirmada' },
      { value: '1', label: 'check-in realizado' },
    ])
    expect(find(um, 'resumo')!.stats.slice(1)).toEqual([
      { value: '1', label: 'presença confirmada' },
      { value: '1', label: 'check-in realizado' },
    ])

    const dois = buildStudentCards(student({ presencas: 2, checkins: 2 }), STUDENT_CTX)
    expect(find(dois, 'presencas_checkins')!.stats).toEqual([
      { value: '2', label: 'presenças confirmadas' },
      { value: '2', label: 'check-ins realizados' },
    ])
  })
})

describe('buildOrgCards: deck completo', () => {
  it('devolve os cartões na ordem do deck', () => {
    expect(kindsOf(buildOrgCards(ORG_FULL, ORG_CTX))).toEqual([
      'arena_abertura',
      'arena_numeros',
      'arena_alunos',
      'arena_ritmo',
      'arena_resumo',
    ])
  })

  it('abertura: título com a arena e o período na nota, sem stats', () => {
    const abertura = find(buildOrgCards(ORG_FULL, ORG_CTX), 'arena_abertura')!
    expect(abertura.headline).toBe('O 2026 da Arena Praia')
    expect(abertura.note).toBe('22 jul a 8 dez')
    expect(abertura.stats).toEqual([])
  })

  it('números: treinos, presenças e check-ins, com milhar em ponto', () => {
    const card = find(buildOrgCards(ORG_FULL, ORG_CTX), 'arena_numeros')!
    expect(card.stats).toEqual([
      { value: '1.234', label: 'treinos' },
      { value: '980', label: 'presenças confirmadas' },
      { value: '310', label: 'check-ins realizados' },
    ])
  })

  it('números: descarta os zerados e some quando os três são zero', () => {
    const parcial = find(
      buildOrgCards(org({ presencas: 0, checkins: 0 }), ORG_CTX),
      'arena_numeros',
    )!
    expect(parcial.stats).toEqual([{ value: '1.234', label: 'treinos' }])

    const nada = buildOrgCards(org({ treinos: 0, presencas: 0, checkins: 0 }), ORG_CTX)
    expect(find(nada, 'arena_numeros')).toBeUndefined()
  })

  it('alunos: alunos que treinaram e aulas realizadas', () => {
    const card = find(buildOrgCards(ORG_FULL, ORG_CTX), 'arena_alunos')!
    expect(card.stats).toEqual([
      { value: '79', label: 'alunos que treinaram' },
      { value: '412', label: 'aulas realizadas' },
    ])
  })

  it('alunos: descarta o zerado e some quando os dois são zero', () => {
    const semAulas = find(buildOrgCards(org({ sessionsHeld: 0 }), ORG_CTX), 'arena_alunos')!
    expect(semAulas.stats).toEqual([{ value: '79', label: 'alunos que treinaram' }])

    const nada = buildOrgCards(org({ activeStudents: 0, sessionsHeld: 0 }), ORG_CTX)
    expect(find(nada, 'arena_alunos')).toBeUndefined()
  })

  it('ritmo: mês, dia, horário e turma, cada um com o seu rótulo', () => {
    const card = find(buildOrgCards(ORG_FULL, ORG_CTX), 'arena_ritmo')!
    expect(card.stats.map((s) => s.value)).toEqual([
      'outubro',
      'terça-feira',
      '18h',
      'Beach Tennis Iniciante',
    ])
  })

  it('ritmo: traz só o que existe e some quando mês, dia, hora e turma são nulos', () => {
    const parcial = find(
      buildOrgCards(org({ strongestMonth: null, busiestHour: null, topClass: null }), ORG_CTX),
      'arena_ritmo',
    )!
    expect(parcial.stats.map((s) => s.value)).toEqual(['terça-feira'])

    const nada = buildOrgCards(
      org({ strongestMonth: null, busiestWeekday: null, busiestHour: null, topClass: null }),
      ORG_CTX,
    )
    expect(find(nada, 'arena_ritmo')).toBeUndefined()
  })

  it('resumo: treinos sempre, alunos e presenças se houver, e o período na nota', () => {
    const card = find(buildOrgCards(ORG_FULL, ORG_CTX), 'arena_resumo')!
    expect(card.stats).toEqual([
      { value: '1.234', label: 'treinos' },
      { value: '79', label: 'alunos que treinaram' },
      { value: '980', label: 'presenças confirmadas' },
    ])
    expect(card.note).toBe('22 jul a 8 dez')

    const zerado = find(buildOrgCards(ORG_EMPTY, ORG_CTX), 'arena_resumo')!
    expect(zerado.stats).toEqual([{ value: '0', label: 'treinos' }])
  })

  it('sem nenhum dado sobram só a abertura e o resumo', () => {
    expect(kindsOf(buildOrgCards(ORG_EMPTY, ORG_CTX))).toEqual(['arena_abertura', 'arena_resumo'])
  })
})

describe('buildOrgCards: plural e singular', () => {
  it('1 treino, 1 aluno que treinou e 1 aula realizada no singular', () => {
    const cards = buildOrgCards(
      org({ treinos: 1, presencas: 1, checkins: 1, activeStudents: 1, sessionsHeld: 1 }),
      ORG_CTX,
    )
    expect(find(cards, 'arena_numeros')!.stats).toEqual([
      { value: '1', label: 'treino' },
      { value: '1', label: 'presença confirmada' },
      { value: '1', label: 'check-in realizado' },
    ])
    expect(find(cards, 'arena_alunos')!.stats).toEqual([
      { value: '1', label: 'aluno que treinou' },
      { value: '1', label: 'aula realizada' },
    ])
  })
})

describe('privacidade da imagem da arena', () => {
  it('nenhum cartão da arena leva o studentId de topStudents', () => {
    const json = JSON.stringify(buildOrgCards(ORG_FULL, ORG_CTX))
    for (const s of ORG_FULL.topStudents) {
      expect(json).not.toContain(s.studentId)
    }
    expect(json).not.toContain('aluno-secreto')
  })

  it('o ranking dos mais assíduos não vira cartão nem stat', () => {
    const semRanking = JSON.stringify(buildOrgCards(org({ topStudents: [] }), ORG_CTX))
    const comRanking = JSON.stringify(buildOrgCards(ORG_FULL, ORG_CTX))
    expect(comRanking).toBe(semRanking)
  })
})

describe('textos dos cartões', () => {
  it('nenhum texto do aluno contém "undefined" ou "NaN", completo ou vazio', () => {
    for (const stats of [STUDENT_FULL, STUDENT_EMPTY]) {
      for (const firstName of ['Ana', '']) {
        const texts = allTexts(buildStudentCards(stats, { ...STUDENT_CTX, firstName }))
        for (const text of texts) {
          expect(text).not.toContain('undefined')
          expect(text).not.toContain('NaN')
        }
      }
    }
  })

  it('nenhum texto da arena contém "undefined" ou "NaN", completo ou vazio', () => {
    for (const stats of [ORG_FULL, ORG_EMPTY]) {
      for (const text of allTexts(buildOrgCards(stats, ORG_CTX))) {
        expect(text).not.toContain('undefined')
        expect(text).not.toContain('NaN')
      }
    }
  })

  it('nenhum cartão traz a chave note com valor indefinido', () => {
    const cards = [
      ...buildStudentCards(STUDENT_FULL, STUDENT_CTX),
      ...buildStudentCards(STUDENT_EMPTY, STUDENT_CTX),
      ...buildOrgCards(ORG_FULL, ORG_CTX),
      ...buildOrgCards(ORG_EMPTY, ORG_CTX),
    ]
    for (const card of cards) {
      if ('note' in card) expect(card.note).toBeDefined()
    }
  })

  it('não cita marca de terceiro nos textos', () => {
    const texts = [
      ...allTexts(buildStudentCards(STUDENT_FULL, STUDENT_CTX)),
      ...allTexts(buildOrgCards(ORG_FULL, ORG_CTX)),
    ]
    for (const text of texts) {
      expect(text).not.toMatch(/wellhub|totalpass/i)
    }
  })
})
