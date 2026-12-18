import { describe, it, expect } from 'vitest'
import { skillsFor, parseScores, averageScore, MAX_ASSESSMENT_NOTES, validateAssessmentNotes } from './skills'

describe('skillsFor', () => {
  it('raquete e geral têm listas diferentes e chaves únicas', () => {
    const raquete = skillsFor('beach_tennis')
    const geral = skillsFor('futebol')
    expect(raquete.map((s) => s.key)).toContain('saque')
    expect(geral.map((s) => s.key)).not.toContain('saque')
    for (const list of [raquete, geral]) expect(new Set(list.map((s) => s.key)).size).toBe(list.length)
  })
})

describe('parseScores', () => {
  const skills = skillsFor('beach_tennis')

  it('mantém só habilidades da lista, com nota inteira de 1 a 5', () => {
    const r = parseScores({ saque: 4, forehand: '3', backhand: 6, voleio: 0, smash: 2.5, invasora: 5 }, skills)
    expect(r).toEqual({ ok: true, scores: { saque: 4, forehand: 3 } })
  })

  it('recusa avaliação sem nenhuma nota válida', () => {
    expect(parseScores({}, skills).ok).toBe(false)
    expect(parseScores({ saque: 9 }, skills).ok).toBe(false)
    expect(parseScores(null, skills).ok).toBe(false)
  })
})

describe('averageScore', () => {
  it('média de uma casa e nula sem notas', () => {
    expect(averageScore({ saque: 4, forehand: 3, backhand: 3 })).toBe(3.3)
    expect(averageScore({})).toBeNull()
  })
})

describe('validateAssessmentNotes', () => {
  it('apara, aceita vazio como nulo e recusa texto maior que o teto', () => {
    expect(validateAssessmentNotes('  boa evolução ')).toEqual({ ok: true, notes: 'boa evolução' })
    expect(validateAssessmentNotes('   ')).toEqual({ ok: true, notes: null })
    expect(validateAssessmentNotes(undefined)).toEqual({ ok: true, notes: null })
    expect(validateAssessmentNotes('x'.repeat(MAX_ASSESSMENT_NOTES + 1)).ok).toBe(false)
  })
})
