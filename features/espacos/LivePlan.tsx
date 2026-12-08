'use client'
// features/espacos/LivePlan.tsx
// "Planta ao vivo": um cartão por espaço dizendo o que está rolando numa hora escolhida.
// Hoje a barra de horário começa na hora atual e anda sozinha a cada minuto até a pessoa
// mexer nela; em outro dia começa na abertura. A leitura de status é pura (agendaLayout).
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils/cn'
import { brtToday } from '@/lib/utils/gridSchedule'
import { nextBusy, statusAt, type AgendaBlock } from '@/lib/espacos/agendaLayout'
import { SNAP_MINUTES, snapMinutes, toHHMM, toMinutes } from '@/lib/espacos/agendaDrag'
import { FORCED_SEAL, KIND_LABEL, KIND_STYLE } from './agendaColors'
import type { Space } from '@/types'

interface Props {
  spaces: Pick<Space, 'number' | 'name'>[]
  blocks: AgendaBlock[]
  range: [string, string]
  date: string
}

/** Minutos desde a meia-noite, em Brasília (UTC-3 fixo), de um instante. */
function brtMinutes(now: Date): number {
  return (((now.getUTCHours() * 60 + now.getUTCMinutes() - 180) % 1440) + 1440) % 1440
}

export function LivePlan({ spaces, blocks, range, date }: Props) {
  const lo = toMinutes(range[0])
  // Último início possível: a barra anda em passos de 30 min dentro da faixa.
  const hi = Math.max(lo, toMinutes(range[1]) - SNAP_MINUTES)
  const [minute, setMinute] = useState(lo)
  const touched = useRef(false)

  useEffect(() => {
    touched.current = false
    setMinute(lo)
    if (brtToday(new Date()) !== date) return
    const tick = () => {
      if (touched.current) return
      const now = Math.floor(brtMinutes(new Date()) / SNAP_MINUTES) * SNAP_MINUTES
      setMinute(Math.min(Math.max(now, lo), hi))
    }
    tick()
    const id = setInterval(tick, 60_000)
    return () => clearInterval(id)
  }, [date, lo, hi])

  const time = toHHMM(minute)
  const cards = useMemo(() => spaces.map((sp) => {
    const hit = statusAt(blocks, sp.number, time)
    return { sp, hit, next: hit ? null : nextBusy(blocks, sp.number, time) }
  }), [spaces, blocks, time])

  return (
    <section aria-label="Planta ao vivo" data-testid="live-plan" className="space-y-3">
      <div className="flex items-center gap-3">
        <label htmlFor="live-plan-time" className="shrink-0 text-sm font-semibold text-white">Planta às</label>
        <input
          id="live-plan-time"
          type="range"
          min={lo}
          max={hi}
          step={SNAP_MINUTES}
          value={Math.min(snapMinutes(minute), hi)}
          onChange={(e) => { touched.current = true; setMinute(Number(e.target.value)) }}
          className="min-w-0 flex-1 accent-brand-500"
        />
        <span className="w-12 shrink-0 text-right text-sm font-bold tabular-nums text-brand-400">{time}</span>
      </div>

      <div className="grid grid-cols-1 gap-2 xs:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ sp, hit, next }) => (
          <div
            key={sp.number}
            data-space={sp.number}
            className={cn(
              'min-w-0 rounded-xl border p-3 shadow-md shadow-black/30',
              hit ? KIND_STYLE[hit.kind].box : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-50',
              hit?.forced && 'border-red-500 ring-2 ring-red-500/70',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-bold">{sp.name}</p>
              {hit?.forced && <span className={cn('shrink-0', FORCED_SEAL)}>encaixe</span>}
            </div>
            {hit ? (
              <>
                <p className="mt-1 min-w-0 truncate text-sm font-semibold">{hit.title}</p>
                <p className="mt-0.5 text-xs opacity-80">{KIND_LABEL[hit.kind]} · até {hit.end}</p>
              </>
            ) : (
              <p className="mt-1 text-sm font-semibold">{next ? `livre até ${next}` : 'livre'}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
