// features/espacos/agendaColors.ts
// Uma cor por tipo de ocupação, lidas sobre o azul-marinho do tema. Texto claro sobre fundo
// translúcido da mesma matiz: branco sobre a areia brand-400 não se lê (CLAUDE.md). O
// "encaixe" (forced) NÃO tem cor de tipo: é contorno vermelho + selo, em cima de qualquer tipo.
import type { BlockKind } from '@/lib/espacos/agendaLayout'

export const KIND_LABEL: Record<BlockKind, string> = {
  aula: 'Aula', dayuse: 'Day use', torneio: 'Torneio', aluguel: 'Aluguel',
}

export const KIND_STYLE: Record<BlockKind, { box: string; dot: string }> = {
  aula: { box: 'border-sky-400/60 bg-sky-500/25 text-sky-50', dot: 'bg-sky-400' },
  dayuse: { box: 'border-amber-400/60 bg-amber-500/25 text-amber-50', dot: 'bg-amber-400' },
  torneio: { box: 'border-violet-400/60 bg-violet-500/25 text-violet-50', dot: 'bg-violet-400' },
  aluguel: { box: 'border-emerald-400/60 bg-emerald-500/25 text-emerald-50', dot: 'bg-emerald-400' },
}

export const FORCED_BOX = 'border-red-500 ring-2 ring-red-500/70'
export const FORCED_SEAL = 'rounded bg-red-600 px-1 text-[10px] font-bold uppercase leading-4 text-white'
