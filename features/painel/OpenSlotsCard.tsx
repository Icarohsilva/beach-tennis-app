import { CalendarClock } from 'lucide-react'
import type { OpenSlotsData } from './openSlotsQuery'

export function OpenSlotsCard({ data }: { data: OpenSlotsData }) {
  return (
    <div className="glass rounded-2xl border border-white/[0.07] p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-300">
          <CalendarClock className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {data.freeSpots} {data.freeSpots === 1 ? 'vaga livre' : 'vagas livres'} de day use hoje
          </p>
          <p className="text-xs text-slate-400">Ainda dá tempo de preencher.</p>
        </div>
      </div>
      <a
        href={data.shareUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-2 text-sm font-semibold text-white transition-all hover:from-brand-500 hover:to-brand-600 active:scale-[0.98]"
      >
        Compartilhar link
      </a>
    </div>
  )
}
