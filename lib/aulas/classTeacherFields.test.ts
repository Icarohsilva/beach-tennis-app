// lib/aulas/classTeacherFields.test.ts
import { describe, it, expect } from 'vitest'
import { sanitizeTeacherFields, type TeacherPayoutFields } from './classTeacherFields'

describe('sanitizeTeacherFields', () => {
  const data = {
    name: 'Turma X',
    teacher_id: 'prof-1',
    teacher_class_value_cents: 4000,
    teacher_split_percent: 50,
  }

  it('mantém os campos de repasse quando quem chama é dono', () => {
    expect(sanitizeTeacherFields(data, true)).toEqual(data)
  })

  it('remove os campos de repasse quando quem chama não é dono', () => {
    const result = sanitizeTeacherFields(data, false)
    expect(result).toEqual({ name: 'Turma X' })
  })

  it('não quebra quando os campos de repasse já vêm ausentes', () => {
    const { teacher_id: _t, teacher_class_value_cents: _v, teacher_split_percent: _p, ...rest } = data
    // Cast só de tipo: `rest` não tem nenhuma das 3 chaves de repasse em
    // comum com TeacherPayoutFields (todas opcionais), e o TS marca isso como
    // "weak type" (TS2559) mesmo passando por uma variável, não um literal.
    // O cast não muda o valor em runtime, só convence o compilador de que o
    // tipo é compatível com a assinatura genérica de sanitizeTeacherFields.
    expect(sanitizeTeacherFields(rest as typeof rest & TeacherPayoutFields, false)).toEqual(rest)
  })
})
