import Link from 'next/link'
import { Wrench } from 'lucide-react'
import { toolsBase, type ToolsArea } from './tools'

/** Ícone do cabeçalho, ao lado do "?", com o mesmo tamanho e visual dele. */
export function ToolsLink({ area }: { area: ToolsArea }) {
  return (
    <Link
      href={toolsBase(area)}
      aria-label="Ferramentas de quadra"
      title="Ferramentas"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-surface-border bg-surface-card text-brand-500 shadow-lg transition-colors hover:bg-surface-border"
    >
      <Wrench className="h-5 w-5" />
    </Link>
  )
}
