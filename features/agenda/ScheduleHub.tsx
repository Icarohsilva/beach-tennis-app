'use client'
// features/agenda/ScheduleHub.tsx
// O atalho "Agendar" da /agenda: um painel INLINE com o que dá para agendar e para onde cada
// coisa vai. Inline (e não folha `fixed`) de propósito: a página mora dentro do `PullToRefresh`,
// cujo `transform` vira o bloco de contenção de todo `position: fixed`, e um portal para o
// `<body>` perderia as variáveis `--brand-*` da academia. O custo é o painel empurrar a semana
// para baixo ao abrir. As linhas vêm de `buildScheduleHub` (lib/agenda/scheduleHub.ts).
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, GraduationCap, Plus, Sun, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import type { HubGroup, HubRow } from '@/lib/agenda/scheduleHub'

const ICONS: Record<HubRow['icon'], typeof Trophy> = { GraduationCap, Sun, Trophy }
const PANEL_ID = 'agendar-hub-panel'
const ROW =
  'flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-surface-border bg-surface-card px-3 py-2 text-left text-slate-200 transition-colors hover:bg-surface-border'

interface Props {
  groups: HubGroup[]
  /** "Aula" não sai da página: pede à agenda para mostrar a semana. */
  onPickWeek?: () => void
  /** Só para a bancada e os testes: nasce com o painel aberto. */
  initialOpen?: boolean
}

export function ScheduleHub({ groups, onPickWeek, initialOpen = false }: Props) {
  const [open, setOpen] = useState(initialOpen)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="secondary"
        className="w-full gap-2"
        aria-expanded={open}
        aria-controls={PANEL_ID}
        onClick={() => setOpen((v) => !v)}
      >
        <Plus className="h-4 w-4" aria-hidden />
        Agendar
      </Button>

      {open && (
        <section id={PANEL_ID} className="space-y-4 rounded-2xl border border-surface-border bg-surface-card/60 p-3">
          <h2 className="text-sm font-extrabold text-white">O que você quer agendar?</h2>
          {groups.map((group) => (
            <div key={group.title}>
              <h3 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</h3>
              <ul className="space-y-2">
                {group.rows.map((row) => {
                  const Icon = ICONS[row.icon]
                  const content = (
                    <>
                      <Icon aria-hidden className="h-5 w-5 shrink-0 text-brand-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium leading-tight">{row.label}</span>
                        <span className="block text-xs leading-tight text-slate-400">{row.hint}</span>
                      </span>
                      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-slate-500" />
                    </>
                  )
                  return (
                    <li key={row.key}>
                      {row.action.kind === 'link' ? (
                        <Link href={row.action.href} className={ROW}>
                          {content}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className={ROW}
                          onClick={() => {
                            setOpen(false)
                            onPickWeek?.()
                          }}
                        >
                          {content}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
