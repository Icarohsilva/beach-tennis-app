import { Coins, Gauge, Timer, Users, type LucideIcon } from 'lucide-react'

export type ToolsArea = 'aluno' | 'admin'

export interface ToolDef {
  slug: 'placar' | 'cara-ou-coroa' | 'sorteio-duplas' | 'cronometro'
  icon: LucideIcon
  title: string
  description: string
}

export const TOOLS: readonly ToolDef[] = [
  {
    slug: 'placar',
    icon: Gauge,
    title: 'Placar eletrônico',
    description: 'Ponto de ouro, tie-break e fim de partida. Fica salvo se a tela apagar.',
  },
  {
    slug: 'cara-ou-coroa',
    icon: Coins,
    title: 'Cara ou coroa',
    description: 'Quem saca primeiro? Deixa a moeda decidir.',
  },
  {
    slug: 'sorteio-duplas',
    icon: Users,
    title: 'Sorteio de duplas',
    description: 'Monta as duplas de quem chegou e manda no grupo.',
  },
  {
    slug: 'cronometro',
    icon: Timer,
    title: 'Cronômetro de quadra',
    description: 'Tempo de jogo e aviso de rodízio, com a tela sempre acesa.',
  },
] as const

/** Raiz das ferramentas em cada área: o aluno e o painel têm layouts diferentes. */
export function toolsBase(area: ToolsArea): string {
  return area === 'admin' ? '/admin/ferramentas' : '/ferramentas'
}
