// lib/duelos/scoring.ts
// Como o placar de um duelo é escolhido e validado. Pura, sem I/O.
//
// A regra de contagem é a de `lib/torneios/matchScore.ts` (sets, games fixos, super tie-break), no
// modo que o duelo definiu ao ser criado (`duels.scoring_mode` + `duels.scoring_target`). Aqui só
// entram as duas coisas que o duelo exige a mais do que o torneio: empate nunca é placar, e em
// `set` o vencedor tem de ter chegado ao alvo (no torneio a validação de set é frouxa de propósito,
// por causa de placar antigo já gravado; duelo é dado novo e não tem esse peso).
import type { ScoringMode } from '@/types'
import {
  scoreHint,
  scoringLabel,
  scoreRuleFrom,
  validateMatchScore,
  type MatchScoreRule,
  type ScoreValidation,
} from '@/lib/torneios/matchScore'

/** O que o duelo guarda do modo de contagem (colunas de `duels`). */
export interface DuelScoreConfig {
  scoring_mode: ScoringMode
  scoring_target: number
}

export interface DuelScoringPreset {
  key: string
  label: string
  mode: ScoringMode
  /** Pontos do tie-break, games por set ou total de games, conforme o modo. */
  target: number
}

/** As formas de contar que o formulário de Desafiar oferece. */
export const DUEL_SCORING_PRESETS: readonly DuelScoringPreset[] = [
  { key: 'super7', label: 'Super tie-break de 7 pontos', mode: 'tiebreak', target: 7 },
  { key: 'super10', label: 'Super tie-break de 10 pontos', mode: 'tiebreak', target: 10 },
  { key: 'super15', label: 'Super tie-break de 15 pontos', mode: 'tiebreak', target: 15 },
  { key: 'set6', label: 'Set de 6 games', mode: 'set', target: 6 },
  { key: 'games5', label: '5 games corridos (vence com 3)', mode: 'fixed_games', target: 5 },
]

/** A regra de placar do duelo, pela mesma leitura que o torneio usa (`scoreRuleFrom`). */
export function duelScoreRule(d: DuelScoreConfig): MatchScoreRule {
  return scoreRuleFrom({
    scoring_mode: d.scoring_mode,
    games_per_set: d.scoring_target,
    // `tiebreak_games` só muda o texto da dica em `set`; explícito para não depender do default.
    tiebreak_games: true,
  })
}

/**
 * O placar `a` x `b` (lado A x lado B) fecha este duelo?
 *
 * Passa primeiro por `validateMatchScore` (inteiro não negativo, soma fixa de `fixed_games`, regra
 * dos 2 pontos de vantagem do tie-break) e só então aplica o que é do duelo: empate nunca vale,
 * mesmo onde a regra do torneio o deixaria passar (`set` livre, ou `fixed_games` de total par como
 * 2x2 num formato de 4), e em `set` o vencedor precisa ter chegado ao alvo (4x3 num set de 6 não é
 * um set terminado).
 */
export function validateDuelScore(d: DuelScoreConfig, a: number, b: number): ScoreValidation {
  const rule = duelScoreRule(d)
  const base = validateMatchScore(a, b, rule)
  if (!base.ok) return base

  if (a === b) {
    return { ok: false, error: `Duelo não termina empatado. Confira o placar (${a} x ${b}).` }
  }
  if (rule.mode === 'set' && Math.max(a, b) < rule.games) {
    return {
      ok: false,
      error: `Ninguém chegou a ${rule.games} games. O set vai até ${rule.games}.`,
    }
  }
  return { ok: true }
}

/** A frase que o jogador lê antes de digitar o placar: a do modo, mais a regra do duelo (sem empate). */
export function duelScoreHint(d: DuelScoreConfig): string {
  return `${scoreHint(duelScoreRule(d))} Duelo não termina empatado.`
}

/** Como o duelo conta, no texto do formulário (preset) ou no do torneio quando não há preset. */
export function duelScoringLabel(d: DuelScoreConfig): string {
  const preset = DUEL_SCORING_PRESETS.find((p) => p.mode === d.scoring_mode && p.target === d.scoring_target)
  return preset ? preset.label : scoringLabel(duelScoreRule(d))
}
