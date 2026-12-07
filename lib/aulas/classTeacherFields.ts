// lib/aulas/classTeacherFields.ts
// Repasse é dado de compensação do PRÓPRIO professor — deixá-lo editar o
// próprio percentual ou valor por aula é conflito de interesse direto. A UI
// já esconde esses campos para quem não é dono; isto é a mesma trava no
// servidor, para quem chamar a server action direto (sem passar pela UI).

export interface TeacherPayoutFields {
  teacher_id?: string | null
  teacher_class_value_cents?: number | null
  teacher_split_percent?: number | null
}

export function sanitizeTeacherFields<T extends TeacherPayoutFields>(data: T, isOwner: boolean): T {
  if (isOwner) return data
  const { teacher_id: _teacherId, teacher_class_value_cents: _value, teacher_split_percent: _percent, ...rest } = data
  return rest as T
}
