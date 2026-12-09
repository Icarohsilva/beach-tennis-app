'use server'

import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { generateGrid } from './gridGeneration'
import { brtToday, addDaysStr } from '@/lib/utils/gridSchedule'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { normalizeSportForOrg } from '@/lib/arenas/sports'
import { sanitizeTeacherFields } from '@/lib/aulas/classTeacherFields'
import {
  conflictOutcome, findTemplateConflicts, NEW_SOURCE_ID, type ConflictSummary,
} from '@/features/espacos/conflictQueries'
import type { ClassType, Gender } from '@/types'

export interface ClassConflictOpts {
  /** Só o dono confirma o encaixe; de outro papel vira erro, nunca é ignorado. */
  allowConflicts?: boolean
}

export interface ClassFormData {
  name: string
  description: string
  type: ClassType
  // Restrição de sexo (M/F) ou null (livre). Kids ignora este campo. Ver
  // lib/aulas/classGenderRule.ts para a regra e os pontos que a aplicam.
  gender_restriction: Gender | null
  /**
   * Modalidade da turma (slug de lib/arenas/sports.ts). null = sem modalidade.
   * É rótulo, não regra: NENHUM ponto de reserva (bookSession, joinWaitlist,
   * enrollStudentInClass, /agendar) olha para este campo. Aluno de beach tennis
   * continua podendo entrar numa turma de futevôlei.
   */
  sport: string | null
  day_of_week: number
  start_time: string
  end_time: string
  max_students: number
  court: number
  teacher_id?: string | null
  teacher_class_value_cents?: number | null
  teacher_split_percent?: number | null
}

export async function createClass(
  rawData: ClassFormData,
  opts?: ClassConflictOpts,
): Promise<{ error?: string; conflicts?: ConflictSummary[] }> {
  const staff = await getStaffContext()
  const data = sanitizeTeacherFields(rawData, staff?.isOwner ?? false)
  if (!data.name.trim()) return { error: 'Nome é obrigatório' }
  if (data.start_time >= data.end_time) return { error: 'Horário de fim deve ser depois do início' }

  const orgId = await getCurrentOrgId()
  if (!orgId) return { error: 'Academia não encontrada.' }

  const sport = normalizeSportForOrg(data.sport, await getOrgSports(orgId))

  const adminClient = createAdminClient()

  // Antes de gravar: turma nova que cai em cima de outra ocupação da quadra.
  const isOwner = staff?.isOwner ?? false
  const gate = conflictOutcome(
    opts?.allowConflicts && !isOwner ? [] : await findTemplateConflicts(adminClient, orgId, {
      spaceNumber: data.court, dayOfWeek: data.day_of_week, start: data.start_time, end: data.end_time,
      source: 'class_session', sourceId: NEW_SOURCE_ID, label: `Turma ${data.name.trim()}`,
    }),
    opts?.allowConflicts,
    isOwner,
  )
  if (gate) return gate

  const { data: newClass, error } = await adminClient
    .from('classes')
    .insert({ ...data, sport, level: 'iniciante', is_active: true, organization_id: orgId })
    .select('id')
    .single()
  if (error) return { error: error.message }

  // Gera só a próxima semana da turma (7 datas). O regime de 90 dias foi
  // substituído pela geração semanal (spec 2026-07-17). Nota: generateGrid
  // também reconcilia os fixos da ORG INTEIRA nesse intervalo (não só desta
  // turma) — idempotente e seguro, mas não é grátis; aceito porque criar
  // turma é uma operação rara para o admin.
  const from = brtToday(new Date())
  const result = await generateGrid(orgId, from, addDaysStr(from, 6), { classId: newClass.id })
  if (result.sessionsCreated === 0) {
    console.error('[createClass] generateGrid nao criou a sessao esperada', {
      classId: newClass.id, orgId, from,
    })
  }

  revalidatePath('/admin/grade')
  return {}
}

export async function updateClass(
  classId: string,
  rawData: Partial<ClassFormData>,
  opts?: ClassConflictOpts,
): Promise<{ error?: string; conflicts?: ConflictSummary[] }> {
  const staff = await getStaffContext()
  const data = sanitizeTeacherFields(rawData, staff?.isOwner ?? false)
  if (data.name !== undefined && !data.name.trim()) return { error: 'Nome é obrigatório' }
  if (data.start_time && data.end_time && data.start_time >= data.end_time) {
    return { error: 'Horário de fim deve ser depois do início' }
  }
  const orgId = await getCurrentOrgId()
  if (!orgId) return { error: 'Academia não encontrada.' }

  const adminClient = createAdminClient()

  // Só reavalia quando a turma muda de lugar ou de horário: renomear ou trocar
  // professor não pode esbarrar num conflito que já existia antes.
  const isOwner = staff?.isOwner ?? false
  const { data: stored } = await adminClient
    .from('classes')
    .select('name, court, day_of_week, start_time, end_time, is_active')
    .eq('id', classId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (stored) {
    const next = {
      court: data.court ?? stored.court,
      day_of_week: data.day_of_week ?? stored.day_of_week,
      start_time: (data.start_time ?? stored.start_time).slice(0, 5),
      end_time: (data.end_time ?? stored.end_time).slice(0, 5),
    }
    const moved =
      next.court !== stored.court
      || next.day_of_week !== stored.day_of_week
      || next.start_time !== String(stored.start_time).slice(0, 5)
      || next.end_time !== String(stored.end_time).slice(0, 5)
    if (moved || opts?.allowConflicts) {
      const gate = conflictOutcome(
        !moved || !stored.is_active || (opts?.allowConflicts && !isOwner)
          ? []
          : await findTemplateConflicts(adminClient, orgId, {
              spaceNumber: next.court, dayOfWeek: next.day_of_week, start: next.start_time, end: next.end_time,
              source: 'class_session', sourceId: classId, label: `Turma ${(data.name ?? stored.name).trim()}`,
            }),
        opts?.allowConflicts,
        isOwner,
      )
      if (gate) return gate
    }
  }

  let payload: Partial<ClassFormData> = data
  if (data.sport !== undefined) {
    // A modalidade já gravada continua válida mesmo se a academia parou de
    // oferecê-la — reeditar a turma por outro motivo não pode zerar o campo.
    const { data: current } = await adminClient
      .from('classes')
      .select('sport')
      .eq('id', classId)
      .eq('organization_id', orgId)
      .maybeSingle()
    const allowed = await getOrgSports(orgId)
    if (current?.sport && !allowed.includes(current.sport)) allowed.push(current.sport)
    payload = { ...data, sport: normalizeSportForOrg(data.sport, allowed) }
  }

  // Guarda de isolamento: só edita turma da academia ativa.
  const { error } = await adminClient
    .from('classes')
    .update(payload)
    .eq('id', classId)
    .eq('organization_id', orgId)
  if (error) return { error: error.message }
  revalidatePath('/admin/grade')
  revalidatePath(`/admin/grade/turma/${classId}/editar`, 'page')
  return {}
}

export async function deactivateClass(classId: string): Promise<{ error?: string }> {
  const orgId = await getCurrentOrgId()
  if (!orgId) return { error: 'Academia não encontrada.' }
  const adminClient = createAdminClient()
  // Guarda de isolamento: só desativa turma da academia ativa.
  const { error } = await adminClient
    .from('classes')
    .update({ is_active: false })
    .eq('id', classId)
    .eq('organization_id', orgId)
  if (error) return { error: error.message }
  revalidatePath('/admin/grade')
  return {}
}
