'use client'
import { RotateCcw, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import {
  addPoint,
  displayPoint,
  isGoldenPoint,
  resetScoreboard,
  SPORT_RULES,
  type ScoreboardState,
  type ScoreSport,
} from '@/lib/ferramentas/scoreboard'
import { usePersistentState } from './usePersistentState'
import { useWakeLock } from './useWakeLock'

const SPORTS: { id: ScoreSport; label: string }[] = [
  { id: 'beach-tennis', label: 'Beach tennis' },
  { id: 'padel', label: 'Padel' },
  { id: 'tenis', label: 'Tênis' },
]

const FORMATS = [
  { setsToWin: 1, label: '1 set' },
  { setsToWin: 2, label: 'Melhor de 3' },
] as const

const MAX_HISTORY = 60

interface Saved {
  sport: ScoreSport
  setsToWin: 1 | 2
  state: ScoreboardState
  history: ScoreboardState[]
}

const INITIAL: Saved = { sport: 'beach-tennis', setsToWin: 2, state: resetScoreboard(), history: [] }

export function Scoreboard() {
  const [saved, setSaved, reset] = usePersistentState<Saved>('ferramentas:placar:v1', INITIAL)
  const { sport, setsToWin, state, history } = saved
  const rules = { ...SPORT_RULES[sport], setsToWin }
  const playing = state.winner === null && (state.points[0] + state.points[1] + state.games[0] + state.games[1] + state.sets[0] + state.sets[1] > 0)
  // Tela acesa só durante a partida: jogo de beach tennis passa dos 40 min.
  const { supported, locked } = useWakeLock(playing)

  function score(side: 0 | 1) {
    setSaved((s) => ({
      ...s,
      state: addPoint(s.state, side, { ...SPORT_RULES[s.sport], setsToWin: s.setsToWin }),
      history: [...s.history, s.state].slice(-MAX_HISTORY),
    }))
  }

  function undo() {
    setSaved((s) => {
      const prev = s.history[s.history.length - 1]
      if (!prev) return s
      return { ...s, state: prev, history: s.history.slice(0, -1) }
    })
  }

  function changeRules(next: Partial<Pick<Saved, 'sport' | 'setsToWin'>>) {
    // Trocar a regra no meio do jogo bagunçaria o placar: recomeça.
    setSaved({ sport, setsToWin, ...next, state: resetScoreboard(), history: [] })
  }

  const golden = isGoldenPoint(state, rules)

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div role="group" aria-label="Modalidade" className="grid grid-cols-3 gap-2">
          {SPORTS.map((s) => (
            <Button
              key={s.id}
              size="sm"
              variant={sport === s.id ? 'primary' : 'secondary'}
              aria-pressed={sport === s.id}
              onClick={() => sport !== s.id && changeRules({ sport: s.id })}
            >
              {s.label}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Formato" className="grid grid-cols-2 gap-2">
          {FORMATS.map((f) => (
            <Button
              key={f.setsToWin}
              size="sm"
              variant={setsToWin === f.setsToWin ? 'primary' : 'secondary'}
              aria-pressed={setsToWin === f.setsToWin}
              onClick={() => setsToWin !== f.setsToWin && changeRules({ setsToWin: f.setsToWin })}
            >
              {f.label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          {rules.deuce === 'ponto-de-ouro' ? 'Ponto de ouro no 40-40' : 'Vantagem no 40-40'}, tie-break de 7 aos 6-6.
        </p>
      </div>

      {state.winner !== null && (
        <div role="status" className="rounded-xl border border-brand-500/50 bg-brand-500/10 p-3 text-center text-sm font-semibold text-brand-300">
          {state.winner === 0 ? 'Dupla A' : 'Dupla B'} venceu a partida ({state.sets[0]} x {state.sets[1]} em sets)
        </div>
      )}

      {(golden || state.tiebreak) && state.winner === null && (
        <p role="status" className="text-center text-sm font-semibold text-amber-300">
          {state.tiebreak ? 'Tie-break: vai a 7, com 2 de diferença' : 'Ponto de ouro: o próximo ponto decide o game'}
        </p>
      )}

      {([0, 1] as const).map((side) => (
        <button
          key={side}
          type="button"
          disabled={state.winner !== null}
          onClick={() => score(side)}
          aria-label={`Ponto para ${side === 0 ? 'Dupla A' : 'Dupla B'}`}
          className={cn(
            'flex w-full items-center justify-between gap-3 rounded-2xl border bg-surface-card p-5 text-left shadow-md shadow-black/30 transition-transform active:scale-[0.99] disabled:opacity-60',
            state.winner === side ? 'border-brand-500' : 'border-surface-border',
          )}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {state.server === side && state.winner === null && (
                <span aria-label="Saque" title="Saque" className="h-2.5 w-2.5 shrink-0 rounded-full bg-brand-400" />
              )}
              <span className="truncate text-lg font-semibold text-white">{side === 0 ? 'Dupla A' : 'Dupla B'}</span>
            </div>
            <span className="text-sm tabular-nums text-slate-400">
              {state.sets[side]} {state.sets[side] === 1 ? 'set' : 'sets'} · {state.games[side]} games
            </span>
          </div>
          <span className="shrink-0 text-5xl font-extrabold tabular-nums text-white">
            {displayPoint(state, side, rules)}
          </span>
        </button>
      ))}

      <p className="text-center text-xs text-slate-500">Toque no lado que marcou o ponto.</p>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={undo} disabled={history.length === 0}>
          <Undo2 className="mr-1.5 h-4 w-4" /> Desfazer
        </Button>
        <Button variant="secondary" onClick={reset}>
          <RotateCcw className="mr-1.5 h-4 w-4" /> Nova partida
        </Button>
      </div>

      <p className="text-center text-xs text-slate-500">
        O placar fica salvo neste aparelho.{' '}
        {playing && supported && (locked ? 'Tela mantida acesa.' : 'Não foi possível manter a tela acesa.')}
      </p>
    </div>
  )
}
