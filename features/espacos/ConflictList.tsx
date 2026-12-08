// features/espacos/ConflictList.tsx
// Os encaixes que ainda se sobrepõem a outra ocupação, do mais próximo para o mais distante.
// Server-friendly (sem estado): quem abre a lista é a página, por `?conflitos=1`.
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { shortDate } from '@/lib/espacos/conflictText'
import type { ConflictAheadItem } from './agendaQuery'

export function ConflictList({ items, closeHref, total }: { items: ConflictAheadItem[]; closeHref: string; total: number }) {
  return (
    <section aria-label="Encaixes em conflito" className="space-y-2 rounded-xl border border-red-500/40 bg-surface-card p-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-sm font-semibold text-white">Encaixes em conflito</h2>
        <Link href={closeHref} className="shrink-0"><Button size="sm" variant="ghost">Fechar</Button></Link>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhum encaixe em conflito agora.</p>
      ) : (
        <ul className="divide-y divide-surface-border">
          {items.map((it) => (
            <li key={it.id} className="flex flex-col gap-2 py-2 xs:flex-row xs:items-center xs:justify-between xs:gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{it.title}</p>
                <p className="text-xs text-slate-400">
                  {shortDate(it.date)} · {it.start}–{it.end} · {it.spaceLabel}
                </p>
              </div>
              <Link href={it.href} className="shrink-0"><Button size="sm" variant="secondary">Abrir</Button></Link>
            </li>
          ))}
        </ul>
      )}
      {total > items.length && (
        <p className="text-xs text-slate-400">Mostrando os {items.length} mais próximos de {total}.</p>
      )}
    </section>
  )
}
