// lib/niveis/levelLock.ts
// Trava de categoria OPCIONAL por torneio (Fase D do pacote Letz; spec 2026-12-18-nivelamento).
//
// O gating por nível foi removido do app em 2026-07-09 e aqui só volta como escolha do admin,
// torneio a torneio. Puro: a leitura do nível do aluno e a aplicação nos caminhos de inscrição
// ficam no servidor (`features/niveis/enforceLevelLock.ts`).
import type { StudentLevel } from '@/types'
import { LEVEL_ORDER, levelLabel } from '@/lib/torneios/sportProfile'

export type LevelLock = 'none' | 'exact' | 'at_or_below' | 'at_or_above'

export const LEVEL_LOCKS: readonly LevelLock[] = ['none', 'exact', 'at_or_below', 'at_or_above']

export const LEVEL_LOCK_LABEL: Record<LevelLock, string> = {
  none: 'Sem trava (qualquer nível)',
  exact: 'Só este nível',
  at_or_below: 'Este nível e os abaixo',
  at_or_above: 'Este nível e os acima',
}

/** Valor vindo de formulário ou de linha antiga: o que não for conhecido vira "sem trava". */
export function parseLevelLock(value: unknown): LevelLock {
  return typeof value === 'string' && (LEVEL_LOCKS as readonly string[]).includes(value)
    ? (value as LevelLock)
    : 'none'
}

export type LevelLockResult = { ok: true } | { ok: false; reason: string }

interface Input {
  lock: LevelLock
  tournamentLevel: StudentLevel
  /** Nível do aluno na academia; nulo quando não há como saber (atleta sem vínculo). */
  playerLevel: StudentLevel | null
  sport: string | null
  /** Nome de quem é barrado quando não é a própria pessoa (parceiro). */
  who?: string
}

/** Rótulo do nível pedido no texto da trava, no singular de cada regra. */
function requirement(lock: LevelLock, label: string): string {
  if (lock === 'at_or_below') return `${label} ou abaixo`
  if (lock === 'at_or_above') return `${label} ou acima`
  return label
}

export function checkLevelLock({ lock, tournamentLevel, playerLevel, sport, who }: Input): LevelLockResult {
  if (lock === 'none') return { ok: true }

  const subject = who ?? 'Você'
  const need = requirement(lock, levelLabel(tournamentLevel, sport))

  // Travar e não saber o nível não pode virar "passa": a trava é escolha do admin, e a saída é
  // pedir a ele que defina o nível (ou inscrever pelo painel, que tem a exceção).
  if (!playerLevel) {
    const have = who ? `${who} ainda não tem` : 'Você ainda não tem'
    return {
      ok: false,
      reason: `Este torneio é para ${need}. ${have} nível definido: peça à arena para atualizar o cadastro.`,
    }
  }

  const p = LEVEL_ORDER.indexOf(playerLevel)
  const t = LEVEL_ORDER.indexOf(tournamentLevel)
  const ok = lock === 'exact' ? p === t : lock === 'at_or_below' ? p <= t : p >= t
  if (ok) return { ok: true }

  return {
    ok: false,
    reason: `Este torneio é para ${need}, e o nível de ${subject === 'Você' ? 'você' : subject} é ${levelLabel(playerLevel, sport)}. Se o nível estiver desatualizado, peça à arena para ajustar o cadastro.`,
  }
}
