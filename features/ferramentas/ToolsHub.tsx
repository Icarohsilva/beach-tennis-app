import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils/cn'
import { TOOLS, toolsBase, type ToolsArea } from './tools'

/** Lista das ferramentas; a mesma tela serve o aluno e o painel. */
export function ToolsHub({ area }: { area: ToolsArea }) {
  const base = toolsBase(area)
  return (
    <div className={cn('mx-auto w-full max-w-lg space-y-5', area === 'aluno' && 'p-4')}>
      <div>
        <h1 className="text-2xl font-bold text-white">Ferramentas</h1>
        <p className="mt-1 text-sm text-slate-400">
          Servem para a quadra, com ou sem aula marcada.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2">
        {TOOLS.map((tool) => (
          <Link
            key={tool.slug}
            href={`${base}/${tool.slug}`}
            className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-card p-4 shadow-md shadow-black/20 transition-colors hover:border-brand-500/40"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400">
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
