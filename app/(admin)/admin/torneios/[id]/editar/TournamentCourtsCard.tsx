'use client'
// app/(admin)/admin/torneios/[id]/editar/TournamentCourtsCard.tsx
// Quadras e horário que o torneio ocupa. Sem quadra marcada ele não bloqueia a agenda.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { updateTournamentCourts } from '@/features/torneios/configActions'
import { useConfirmConflicts } from '@/features/espacos/useConfirmConflicts'
import { dayHours } from '@/lib/espacos/openingHours'
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import type { Space } from '@/types'

const INPUT_CLS =
  'w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-500'

interface Props {
  tournamentId: string
  /** YYYY-MM-DD */
  tournamentDate: string
  /** Todos os espaços (inclusive inativos): a quadra já salva continua listada. */
  spaces: Space[]
  initialCourts: number[]
  /** HH:MM ou vazio. */
  initialStart: string
  initialEnd: string
}

function weekday(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay()
}

export function TournamentCourtsCard({
  tournamentId, tournamentDate, spaces, initialCourts, initialStart, initialEnd,
}: Props) {
  const router = useRouter()
  const { confirmConflicts, dialog } = useConfirmConflicts()
  const [courts, setCourts] = useState<number[]>(initialCourts)
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [isPending, startTransition] = useTransition()

  const active = spaces.filter((s) => s.kind === 'court' && s.is_active)
  // Já salva e hoje inativa (ou que deixou de ser quadra): fica visível e marcada, senão salvar a soltaria.
  const legacy = initialCourts
    .filter((n) => !active.some((s) => s.number === n))
    .map((n) => ({ number: n, space: spaces.find((s) => s.number === n) }))
  const names = new Map(spaces.map((s) => [s.number, s.name]))

  function toggle(n: number) {
    setSaved(false)
    const next = courts.includes(n) ? courts.filter((c) => c !== n) : [...courts, n]
    setCourts(next)
    // Sem horário gravado, sugere o funcionamento do dia da primeira quadra marcada.
    if (!start && !end && next.length > 0) {
      const first = spaces.find((s) => s.number === Math.min(...next))
      const h = first ? dayHours(first.opening_hours ?? {}, weekday(tournamentDate)) : null
      if (h) { setStart(h[0]); setEnd(h[1]) }
    }
  }

  function save() {
    setError(null)
    setSaved(false)
    startTransition(async () => {
      const input = {
        courtNumbers: courts,
        startTime: start || null,
        endTime: courts.length > 0 ? end || null : null,
      }
      let r = await updateTournamentCourts(tournamentId, input)
      if (r.conflicts) {
        if (!(await confirmConflicts(r.conflicts))) return
        r = await updateTournamentCourts(tournamentId, input, { allowConflicts: true })
      }
      if (r.error) { setError(r.error); return }
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-base font-semibold text-white">Quadras e horário</h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Marque as quadras que o torneio usa e o horário em que elas ficam ocupadas. Sem quadra
          marcada, o torneio não bloqueia a agenda.
        </p>
      </div>

      {active.length === 0 && legacy.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhuma quadra cadastrada em Espaços.</p>
      ) : (
        <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
          {active.map((s) => (
            <label key={s.number} className="flex min-w-0 items-center gap-2 text-sm text-white">
              <input
                type="checkbox"
                checked={courts.includes(s.number)}
                onChange={() => toggle(s.number)}
              />
              <span className="min-w-0 truncate">{s.name}</span>
            </label>
          ))}
          {legacy.map(({ number }) => (
            <label key={number} className="flex min-w-0 items-center gap-2 text-sm text-slate-300">
              <input
                type="checkbox"
                checked={courts.includes(number)}
                onChange={() => toggle(number)}
              />
              <span className="min-w-0 truncate">{spaceLabel(names, number)} (inativo)</span>
            </label>
          ))}
        </div>
      )}

      {courts.length > 0 && (
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
          <label className="block text-xs text-slate-400">
            Início
            <input type="time" value={start} onChange={(e) => { setStart(e.target.value); setSaved(false) }} className={INPUT_CLS} />
          </label>
          <label className="block text-xs text-slate-400">
            Término
            <input type="time" value={end} onChange={(e) => { setEnd(e.target.value); setSaved(false) }} className={INPUT_CLS} />
          </label>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}
      {saved && <p className="text-sm text-green-400">Salvo.</p>}
      <Button type="button" onClick={save} disabled={isPending}>
        {isPending ? 'Salvando…' : 'Salvar quadras'}
      </Button>
      {dialog}
    </Card>
  )
}
