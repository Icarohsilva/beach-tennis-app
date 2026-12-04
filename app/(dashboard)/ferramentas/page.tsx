import Link from 'next/link'
import { ChevronRight, Gauge, Coins, Users, Timer } from 'lucide-react'

const TOOLS = [
  {
    href: '/ferramentas/placar',
    icon: Gauge,
    title: 'Placar eletrônico',
    description: 'Beach tennis, tênis ou padel — contagem ao vivo.',
  },
  {
    href: '/ferramentas/cara-ou-coroa',
    icon: Coins,
    title: 'Cara ou coroa',
    description: 'Quem começa? Deixa a moeda decidir.',
  },
  {
    href: '/ferramentas/sorteio-duplas',
    icon: Users,
    title: 'Sorteio de duplas',
    description: 'Quem chegou? Monta as duplas sem favoritismo.',
  },
  {
    href: '/ferramentas/cronometro',
    icon: Timer,
    title: 'Cronômetro de quadra',
    description: 'Tempo de jogo e aviso de rodízio.',
  },
] as const

export default function FerramentasPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Ferramentas</h1>
        <p className="mt-1 text-sm text-slate-400">Funciona mesmo sem aula marcada.</p>
      </div>
      <div className="space-y-2">
        {TOOLS.map((tool) => (
          <Link
            key={tool.href}
            href={tool.href}
            className="flex items-center gap-3 bg-surface-card border border-surface-border rounded-xl p-4 transition-colors hover:border-brand-500/40"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400">
              <tool.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{tool.title}</p>
              <p className="text-xs text-slate-400">{tool.description}</p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
          </Link>
        ))}
      </div>
    </div>
  )
}
