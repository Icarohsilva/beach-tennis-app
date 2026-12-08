'use client'
// features/espacos/SpacesPanel.tsx
// Lista de espaços com editar, ativar/desativar e ordem. O formulário abre no
// próprio lugar (novo no topo, edição no card).
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import type { OpeningHours, Space } from '@/types'
import { reorderSpaces, setSpaceActive } from './actions'
import { SpaceForm } from './SpaceForm'

const DAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** "Seg–Sex 06:00–22:00 · Sáb 08:00–14:00": dias seguidos com o mesmo horário viram faixa. */
function summarizeHours(h: OpeningHours): string {
  const groups: { from: number; to: number; hours: string }[] = []
  for (let d = 0; d < 7; d++) {
    const v = h[String(d) as keyof OpeningHours]
    if (!v) continue
    const label = `${v[0]}–${v[1]}`
    const last = groups[groups.length - 1]
    if (last && last.to === d - 1 && last.hours === label) last.to = d
    else groups.push({ from: d, to: d, hours: label })
  }
  if (groups.length === 0) return 'Sem horário cadastrado'
  return groups
    .map((g) => `${g.from === g.to ? DAY_SHORT[g.from] : `${DAY_SHORT[g.from]}–${DAY_SHORT[g.to]}`} ${g.hours}`)
    .join(' · ')
}

export function SpacesPanel({
  spaces,
  sportOptions,
  orgId,
}: {
  spaces: Space[]
  sportOptions: string[]
  orgId: string
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function done() {
    setEditing(null)
    router.refresh()
  }

  async function toggleActive(s: Space) {
    setError(null)
    if (s.is_active) {
      const { ok } = await confirm({
        title: `Desativar ${s.name}?`,
        message: 'O espaço some da agenda e deixa de aceitar novos horários. O histórico continua.',
        confirmLabel: 'Desativar',
        destructive: true,
      })
      if (!ok) return
    }
    startTransition(async () => {
      const r = await setSpaceActive(s.id, !s.is_active)
      if (r.error) { setError(r.error); return }
      router.refresh()
    })
  }

  function move(index: number, delta: -1 | 1) {
    const ids = spaces.map((s) => s.id)
    const target = index + delta
    if (target < 0 || target >= ids.length) return
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    setError(null)
    startTransition(async () => {
      const r = await reorderSpaces(ids)
      if (r.error) { setError(r.error); return }
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {dialog}
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      {editing === 'new' ? (
        <Card>
          <SpaceForm orgId={orgId} sportOptions={sportOptions} onDone={done} onCancel={() => setEditing(null)} />
        </Card>
      ) : (
        <Button onClick={() => setEditing('new')} disabled={editing !== null}>
          <Plus className="mr-1 h-4 w-4" /> Novo espaço
        </Button>
      )}

      {spaces.length === 0 && editing !== 'new' && (
        <p className="text-sm text-slate-400">Nenhum espaço cadastrado ainda.</p>
      )}

      <ul className="grid grid-cols-1 gap-3">
        {spaces.map((s, i) => (
          <li key={s.id} className="min-w-0">
            <Card className={s.is_active ? '' : 'opacity-60'}>
              {editing === s.id ? (
                <SpaceForm
                  orgId={orgId}
                  space={s}
                  sportOptions={sportOptions}
                  onDone={done}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="flex flex-col gap-3 xs:flex-row">
                  {s.photo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.photo_url} alt="" className="h-24 w-full shrink-0 rounded-lg object-cover xs:w-32" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="min-w-0 truncate text-base font-semibold text-white">{s.name}</h2>
                      <Badge>{s.kind === 'court' ? 'Quadra' : 'Outro espaço'}</Badge>
                      {!s.is_active && <Badge>Inativo</Badge>}
                    </div>
                    {s.kind === 'court' ? (
                      <p className="text-sm text-slate-300">
                        {s.sports.length > 0
                          ? s.sports.map((sp) => `${sportEmoji(sp)} ${sportLabel(sp)}`).join(' · ')
                          : 'Sem modalidade'}
                        {' · '}
                        {s.covered ? 'Coberta' : 'Descoberta'}
                        {' · '}
                        {s.lighting ? 'Com iluminação' : 'Sem iluminação'}
                      </p>
                    ) : (
                      s.capacity_people != null && (
                        <p className="text-sm text-slate-300">Até {s.capacity_people} pessoas</p>
                      )
                    )}
                    <p className="text-xs text-slate-400">{summarizeHours(s.opening_hours ?? {})}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button size="sm" variant="secondary" onClick={() => setEditing(s.id)} disabled={editing !== null}>
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleActive(s)} disabled={isPending}>
                        {s.is_active ? 'Desativar' : 'Reativar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Subir"
                        onClick={() => move(i, -1)}
                        disabled={isPending || i === 0}
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Descer"
                        onClick={() => move(i, 1)}
                        disabled={isPending || i === spaces.length - 1}
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}
