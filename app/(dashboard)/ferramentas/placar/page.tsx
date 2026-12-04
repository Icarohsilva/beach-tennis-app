'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, RotateCcw, Undo2 } from 'lucide-react'
import { addPoint, pointLabel, resetScoreboard, type ScoreboardState } from '@/lib/ferramentas/scoreboard'

export default function PlacarPage() {
  const [state, setState] = useState<ScoreboardState>(resetScoreboard())
  const [history, setHistory] = useState<ScoreboardState[]>([])

  function score(side: 0 | 1) {
    setHistory((h) => [...h, state])
    setState((s) => addPoint(s, side))
  }

  function undo() {
    setHistory((h) => {
      if (h.length === 0) return h
      setState(h[h.length - 1])
      return h.slice(0, -1)
    })
  }

  function reset() {
    setState(resetScoreboard())
    setHistory([])
  }

  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>

      {([0, 1] as const).map((side) => (
        <button
          key={side}
          onClick={() => score(side)}
          className="flex w-full items-center justify-between rounded-2xl border border-surface-border bg-surface-card p-6 text-left transition-transform active:scale-[0.99]"
        >
          <div className="flex items-center gap-2">
            {state.server === side && <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-brand-400" />}
            <span className="text-lg font-semibold text-white">{side === 0 ? 'Dupla A' : 'Dupla B'}</span>
          </div>
          <div className="flex items-baseline gap-4">
            <span className="text-sm tabular-nums text-slate-400">
              {state.sets[side]} sets · {state.games[side]} games
            </span>
            <span className="text-4xl font-extrabold tabular-nums text-white">
              {pointLabel(state.points[side], state.points[side === 0 ? 1 : 0])}
            </span>
          </div>
        </button>
      ))}

      <p className="text-center text-xs text-slate-500">Toque no lado que marcou o ponto.</p>

      <div className="flex justify-center gap-3">
        <button
          onClick={undo}
          disabled={history.length === 0}
          className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-white/[0.03] px-4 py-2 text-sm text-slate-300 disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4" /> Desfazer
        </button>
        <button
          onClick={reset}
          className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-white/[0.03] px-4 py-2 text-sm text-slate-300"
        >
          <RotateCcw className="h-4 w-4" /> Zerar
        </button>
      </div>
    </div>
  )
}
