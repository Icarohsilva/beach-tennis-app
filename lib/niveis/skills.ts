// lib/niveis/skills.ts
// Habilidades da avaliação técnica por família de esporte, e a validação do que o professor envia.
// Em código, não em tabela: mesma escolha do catálogo de medalhas e da grade de camisas, para que
// avaliações de arenas diferentes continuem comparáveis e acrescentar habilidade seja deploy.
import { sportFamily } from '@/lib/torneios/sportProfile'

export interface Skill {
  key: string
  label: string
}

const RAQUETE: Skill[] = [
  { key: 'saque', label: 'Saque' },
  { key: 'forehand', label: 'Forehand' },
  { key: 'backhand', label: 'Backhand' },
  { key: 'voleio', label: 'Voleio' },
  { key: 'smash', label: 'Smash' },
  { key: 'posicionamento', label: 'Posicionamento' },
]

const GERAL: Skill[] = [
  { key: 'tecnica', label: 'Técnica' },
  { key: 'condicionamento', label: 'Condicionamento' },
  { key: 'tatica', label: 'Tática' },
  { key: 'equipe', label: 'Trabalho em equipe' },
]

export function skillsFor(sport: string | null | undefined): Skill[] {
  return sportFamily(sport) === 'raquete' ? RAQUETE : GERAL
}

export const MIN_SCORE = 1
export const MAX_SCORE = 5

/**
 * Filtra o que veio do formulário: só habilidade da lista, só nota inteira de 1 a 5. O resto é
 * descartado em vez de recusado (campo em branco é "não avaliei isto"); sem nenhuma nota válida
 * não há avaliação.
 */
export function parseScores(
  raw: unknown,
  skills: Skill[],
): { ok: true; scores: Record<string, number> } | { ok: false; error: string } {
  const scores: Record<string, number> = {}
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    for (const s of skills) {
      const n = typeof obj[s.key] === 'string' ? Number(obj[s.key]) : obj[s.key]
      if (typeof n === 'number' && Number.isInteger(n) && n >= MIN_SCORE && n <= MAX_SCORE) scores[s.key] = n
    }
  }
  if (Object.keys(scores).length === 0) return { ok: false, error: 'Dê nota (1 a 5) a pelo menos uma habilidade.' }
  return { ok: true, scores }
}

/** Média de uma casa, ou nula quando não há nota. */
export function averageScore(scores: Record<string, number>): number | null {
  const values = Object.values(scores)
  if (values.length === 0) return null
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
}

export const MAX_ASSESSMENT_NOTES = 500

export function validateAssessmentNotes(
  raw: unknown,
): { ok: true; notes: string | null } | { ok: false; error: string } {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text.length > MAX_ASSESSMENT_NOTES) {
    return { ok: false, error: `O comentário passa de ${MAX_ASSESSMENT_NOTES} caracteres.` }
  }
  return { ok: true, notes: text === '' ? null : text }
}
