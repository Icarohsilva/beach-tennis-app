// features/niveis/queries.ts
// Leitura das avaliações técnicas. Teto natural (um aluno, uma academia): `.select()` direto.
import { createAdminClient } from '@/lib/supabase/server'
import type { StudentLevel } from '@/types'

export interface AssessmentView {
  id: string
  sport: string
  assessedOn: string
  scores: Record<string, number>
  notes: string | null
  levelSet: StudentLevel | null
  evaluatorName: string | null
}

interface Row {
  id: string
  sport: string
  assessed_on: string
  scores: Record<string, number> | null
  notes: string | null
  level_set: StudentLevel | null
  evaluator: { full_name: string | null } | { full_name: string | null }[] | null
}

/** Do mais recente ao mais antigo. */
export async function getStudentAssessments(orgId: string, studentId: string): Promise<AssessmentView[]> {
  const { data } = await createAdminClient()
    .from('student_assessments')
    .select('id, sport, assessed_on, scores, notes, level_set, evaluator:profiles!student_assessments_evaluator_id_fkey(full_name)')
    .eq('organization_id', orgId)
    .eq('student_id', studentId)
    .order('assessed_on', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(100)

  return ((data ?? []) as unknown as Row[]).map((r) => {
    const ev = Array.isArray(r.evaluator) ? r.evaluator[0] : r.evaluator
    return {
      id: r.id,
      sport: r.sport,
      assessedOn: r.assessed_on,
      scores: r.scores ?? {},
      notes: r.notes,
      levelSet: r.level_set,
      evaluatorName: ev?.full_name ?? null,
    }
  })
}
