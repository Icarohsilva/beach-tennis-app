// lib/liga/medalTiers.ts
// Níveis e raridade das medalhas da Liga (Fase C do pacote Letz).
//
// O catálogo já tem UMA medalha por corte (10, 50, 100, 250 aulas...), com linha própria em
// `liga_medals`. Em vez de mudar a tabela, a "família" agrupa essas medalhas e o nível do aluno
// é o número de cortes que ele já passou, calculado do mesmo `MedalStats` que concede a medalha.
// Custo aceito: não há data por nível além da `earned_at` de cada medalha, que já existe.
//
// O corte aqui repete o do `check` do catálogo; `medalTiers.test.ts` garante que os dois
// concordam (um corte em cada lado do valor), então mexer num lado e esquecer o outro quebra.
import type { MedalScope, MedalStats } from './medals'

export interface MedalTier {
  key: string
  target: number
}

export interface MedalFamily {
  id: string
  /** Nome que o aluno lê na vitrine ("Presença"). */
  label: string
  scope: MedalScope
  /** Número de `MedalStats` que alimenta a família. */
  metric: keyof Pick<MedalStats, 'attendanceCount' | 'streakWeeks' | 'monthsSinceJoined' | 'kudosReceived' | 'kudosGiven'>
  unit: { one: string; other: string }
  tiers: MedalTier[]
}

export const MEDAL_FAMILIES: MedalFamily[] = [
  {
    id: 'aulas', label: 'Presença', scope: 'sport', metric: 'attendanceCount',
    unit: { one: 'aula', other: 'aulas' },
    tiers: [
      { key: 'aulas_10', target: 10 },
      { key: 'aulas_50', target: 50 },
      { key: 'aulas_100', target: 100 },
      { key: 'aulas_250', target: 250 },
    ],
  },
  {
    id: 'streak', label: 'Sequência', scope: 'sport', metric: 'streakWeeks',
    unit: { one: 'semana', other: 'semanas' },
    tiers: [
      { key: 'streak_4', target: 4 },
      { key: 'streak_8', target: 8 },
      { key: 'streak_12', target: 12 },
      { key: 'streak_24', target: 24 },
    ],
  },
  {
    id: 'casa', label: 'Tempo de casa', scope: 'global', metric: 'monthsSinceJoined',
    unit: { one: 'mês', other: 'meses' },
    tiers: [
      { key: 'casa_6m', target: 6 },
      { key: 'casa_12m', target: 12 },
      { key: 'casa_24m', target: 24 },
    ],
  },
  {
    id: 'elogios_recebidos', label: 'Elogios recebidos', scope: 'global', metric: 'kudosReceived',
    unit: { one: 'elogio', other: 'elogios' },
    tiers: [
      { key: 'elogios_recebidos_10', target: 10 },
      { key: 'elogios_recebidos_50', target: 50 },
    ],
  },
  {
    id: 'elogios_dados', label: 'Elogios enviados', scope: 'global', metric: 'kudosGiven',
    unit: { one: 'elogio', other: 'elogios' },
    tiers: [
      { key: 'elogios_dados_10', target: 10 },
      { key: 'elogios_dados_50', target: 50 },
    ],
  },
]

const FAMILY_BY_KEY = new Map<string, MedalFamily>(
  MEDAL_FAMILIES.flatMap((f) => f.tiers.map((t) => [t.key, f] as const)),
)

/** Família a que a medalha pertence; nula para medalha solta (torneio, divisão, madrugador). */
export function familyOfKey(key: string): MedalFamily | null {
  return FAMILY_BY_KEY.get(key) ?? null
}

export interface FamilyProgress {
  family: MedalFamily
  /** Quantos cortes o aluno já passou (0 a `total`). */
  level: number
  total: number
  /** Medalha do nível atual; nula no nível 0. */
  current: MedalTier | null
  /** Próximo corte e quanto falta; nulo no topo. */
  next: { key: string; target: number; remaining: number } | null
  /** 0–100, medido no trecho ENTRE o nível atual e o próximo (no topo, 100). */
  pct: number
}

export function familyProgress(family: MedalFamily, value: number): FamilyProgress {
  const total = family.tiers.length
  let level = 0
  for (const t of family.tiers) if (value >= t.target) level++
  const current = level > 0 ? family.tiers[level - 1] : null
  const nextTier = level < total ? family.tiers[level] : null
  const next = nextTier ? { key: nextTier.key, target: nextTier.target, remaining: nextTier.target - value } : null
  let pct = 100
  if (nextTier) {
    const from = current?.target ?? 0
    pct = Math.max(0, Math.min(100, Math.round(((value - from) / (nextTier.target - from)) * 100)))
  }
  return { family, level, total, current, next, pct }
}

/** Abaixo disto o percentual não aparece: 1 de 4 alunos é "25%", e isso engana. */
export const MIN_RARITY_BASE = 20

export function rarityPercent(holders: number, activeStudents: number): number | null {
  if (activeStudents < MIN_RARITY_BASE) return null
  const raw = Math.round((holders / activeStudents) * 100)
  // Quem tem a medalha nunca aparece como 0%: arredondaria para baixo uma medalha rara.
  return Math.max(holders > 0 ? 1 : 0, Math.min(100, raw))
}

export function rarityText(percent: number | null): string | null {
  if (percent === null) return null
  const prefix = percent <= 5 ? 'Só ' : ''
  return `${prefix}${percent}% dos alunos da arena têm esta medalha`
}

/** O valor atual de cada família: as de esporte olham a modalidade aberta, as globais a academia. */
export function familyValues(sportStats: MedalStats | null, globalStats: MedalStats): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of MEDAL_FAMILIES) {
    const source = f.scope === 'sport' ? sportStats : globalStats
    out[f.id] = source?.[f.metric] ?? 0
  }
  return out
}
