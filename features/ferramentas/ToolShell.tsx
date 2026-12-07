import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { cn } from '@/lib/utils/cn'
import { toolsBase, type ToolsArea } from './tools'

/**
 * Moldura de toda ferramenta: voltar + título. O aluno traz o próprio p-4 (o
 * layout dele só põe a folga do topo e da barra de baixo); o admin já tem
 * padding no layout, então só limita a largura.
 */
export function ToolShell({
  area,
  title,
  children,
}: {
  area: ToolsArea
  title: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('mx-auto w-full max-w-lg space-y-5', area === 'aluno' && 'p-4')}>
      <div>
        <Link
          href={toolsBase(area)}
          className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" /> Ferramentas
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-white">{title}</h1>
      </div>
      {children}
    </div>
  )
}
