'use server'
// features/niveis/assessmentActions.ts
// Avaliação técnica do aluno (Fase D do pacote Letz; spec 2026-12-18-nivelamento).
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/features/aulas/authGuards'
import { LEVEL_ORDER } from '@/lib/torneios/sportProfile'
import { parseScores, skillsFor, validateAssessmentNotes } from '@/lib/niveis/skills'
import type { StudentLevel } from '@/types'

export interface SaveAssessmentInput {
  studentId: string
  sport: string
  scores: Record<string, unknown>
  notes?: string
  /** Nível definido nesta avaliação; vazio = só nota, o nível do aluno não muda. */
  levelSet?: StudentLevel | null
}

/**
 * Grava uma avaliação e, se o avaliador definiu um nível, atualiza o nível do aluno na MESMA
 * ação: a avaliação é a causa da mudança e fica registrada. Dono e professor (`requireAdmin`);
 * a escrita é só por aqui, com service role (a tabela não tem policy de escrita).
 */
export async function saveAssessment(input: SaveAssessmentInput): Promise<{ error?: string }> {
  const { userId, orgId, error: authErr } = await requireAdmin()
  if (authErr) return { error: authErr }

  const sport = typeof input.sport === 'string' ? input.sport.trim() : ''
  if (!sport || sport.length > 40) return { error: 'Escolha a modalidade avaliada.' }

  const parsed = parseScores(input.scores, skillsFor(sport))
  if (!parsed.ok) return { error: parsed.error }
  const notes = validateAssessmentNotes(input.notes)
  if (!notes.ok) return { error: notes.error }

  const levelSet = input.levelSet ?? null
  if (levelSet !== null && !LEVEL_ORDER.includes(levelSet)) return { error: 'Nível inválido.' }

  const admin = createAdminClient()
  // O aluno tem de ser DESTA academia: o id vem do cliente, e sem este filtro um admin
  // avaliaria (e mudaria o nível de) gente de outra arena.
  const { data: membership } = await admin
    .from('memberships')
    .select('user_id')
    .eq('user_id', input.studentId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!membership) return { error: 'Aluno não encontrado nesta academia.' }

  const { error } = await admin.from('student_assessments').insert({
    organization_id: orgId,
    student_id: input.studentId,
    evaluator_id: userId,
    sport,
    scores: parsed.scores,
    notes: notes.notes,
    level_set: levelSet,
  })
  if (error) return { error: 'Erro ao salvar a avaliação.' }

  if (levelSet !== null) {
    const { error: levelErr } = await admin
      .from('memberships')
      .update({ level: levelSet })
      .eq('user_id', input.studentId)
      .eq('organization_id', orgId)
    // A avaliação já está gravada; o admin pode corrigir o nível na ficha. Dizer a verdade basta.
    if (levelErr) return { error: 'Avaliação salva, mas o nível não foi atualizado. Ajuste na ficha do aluno.' }
  }

  revalidatePath(`/admin/alunos/${input.studentId}`)
  revalidatePath('/perfil', 'layout')
  return {}
}
