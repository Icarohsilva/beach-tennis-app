// lib/espacos/spaceOptions.ts
// Que espaço os formulários oferecem — puro, num lugar só, porque a agenda
// (`moveSessionOnAgenda`) aceita exatamente os mesmos: arrastar não pode levar a aula a um
// lugar que o formulário da turma não ofereceria.
import type { Space } from '@/types'

/** O seletor de espaço lista quadra ATIVA. Salão e quiosque (`other`) não recebem aula. */
export function isCourtOption(s: Pick<Space, 'kind' | 'is_active'>): boolean {
  return s.kind === 'court' && s.is_active
}

/**
 * Sem nenhuma quadra ativa, o seletor não pode ficar vazio (o formulário travaria): oferece
 * os `count` primeiros números que NENHUM espaço da academia usa — de qualquer tipo, ativo
 * ou não. Reaproveitar o número de um espaço desativado ou de um salão gravaria a turma
 * nele em silêncio; um número livre vira "Espaço N" novo na primeira gravação.
 */
export function fallbackNumbers(used: Iterable<number>, count = 2): number[] {
  const taken = new Set(used)
  const out: number[] = []
  for (let n = 1; out.length < count; n++) if (!taken.has(n)) out.push(n)
  return out
}
