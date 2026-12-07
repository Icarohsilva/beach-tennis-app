'use client'
import { useEffect, useRef, useState } from 'react'
import { BellRing, Pause, Play, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import { elapsedSeconds, formatElapsed, rotationsCompleted, type TimerClock } from '@/lib/ferramentas/timer'
import { usePersistentState } from './usePersistentState'
import { useWakeLock } from './useWakeLock'

const INTERVALS = [10, 15, 20, 30, 45] as const

interface Saved extends TimerClock {
  intervalMinutes: number // 0 = sem aviso
}

const INITIAL: Saved = { accumulatedMs: 0, startedAt: null, intervalMinutes: 20 }

export function CourtTimer() {
  const [saved, setSaved, reset] = usePersistentState<Saved>('ferramentas:cronometro:v1', INITIAL)
  // `now` só existe depois de montar: Date.now() no primeiro render faria o
  // HTML do servidor divergir do cliente.
  const [now, setNow] = useState(0)
  const [alerting, setAlerting] = useState(false)
  const lastRotations = useRef<number | null>(null)
  const running = saved.startedAt !== null
  useWakeLock(running)

  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    // 250 ms: o relógio é de parede, o tick só decide quando redesenhar.
    const id = window.setInterval(() => setNow(Date.now()), 250)
    const onVisible = () => setNow(Date.now())
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [running])

  const seconds = elapsedSeconds(saved, now)
  const rotations = rotationsCompleted(seconds, saved.intervalMinutes)

  useEffect(() => {
    if (now === 0) return
    if (lastRotations.current === null) {
      // Primeira leitura (inclusive depois de recarregar): não avisa por rodízio antigo.
      lastRotations.current = rotations
      return
    }
    if (rotations > lastRotations.current && running) {
      setAlerting(true)
      // iOS não vibra: o aviso visual abaixo é o que vale para todos.
      navigator.vibrate?.([400, 150, 400])
    }
    lastRotations.current = rotations
  }, [rotations, now, running])

  function toggle() {
    const t = Date.now()
    setSaved((s) =>
      s.startedAt === null
        ? { ...s, startedAt: t }
        : { ...s, accumulatedMs: s.accumulatedMs + (t - s.startedAt), startedAt: null },
    )
  }

  function zero() {
    reset()
    setAlerting(false)
    lastRotations.current = 0
  }

  function changeInterval(intervalMinutes: number) {
    setSaved((s) => ({ ...s, intervalMinutes }))
    setAlerting(false)
    // Recalcula a base para não disparar aviso só por ter trocado o intervalo.
    lastRotations.current = rotationsCompleted(seconds, intervalMinutes)
  }

  const next = saved.intervalMinutes > 0 ? (rotations + 1) * saved.intervalMinutes * 60 - seconds : null

  return (
    <div className="space-y-5">
      {alerting && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/60 bg-amber-500/15 p-4">
          <span className="flex items-center gap-2 text-base font-bold text-amber-200">
            <BellRing className="h-5 w-5 shrink-0" /> Hora do rodízio
          </span>
          <Button size="sm" variant="secondary" onClick={() => setAlerting(false)}>
            Ok
          </Button>
        </div>
      )}

      <div className="flex flex-col items-center gap-1 rounded-2xl border border-surface-border bg-surface-card py-8 shadow-md shadow-black/30">
        <p className={cn('text-6xl font-extrabold tabular-nums text-white', alerting && 'text-amber-300')} aria-label="Tempo de jogo">
          {formatElapsed(seconds)}
        </p>
        <p className="text-xs text-slate-400">
          {next !== null && running ? `Próximo rodízio em ${formatElapsed(next)}` : running ? 'Rodando' : seconds > 0 ? 'Pausado' : 'Pronto'}
        </p>
      </div>

      <div>
        <p className="mb-2 text-sm text-slate-400">Aviso de rodízio a cada</p>
        <div role="group" aria-label="Intervalo do rodízio" className="grid grid-cols-3 gap-2 xs:grid-cols-6">
          {INTERVALS.map((m) => (
            <Button
              key={m}
              size="sm"
              variant={saved.intervalMinutes === m ? 'primary' : 'secondary'}
              aria-pressed={saved.intervalMinutes === m}
              onClick={() => changeInterval(m)}
            >
              {m} min
            </Button>
          ))}
          <Button
            size="sm"
            variant={saved.intervalMinutes === 0 ? 'primary' : 'secondary'}
            aria-pressed={saved.intervalMinutes === 0}
            onClick={() => changeInterval(0)}
          >
            Sem aviso
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button size="lg" onClick={toggle}>
          {running ? <Pause className="mr-1.5 h-4 w-4" /> : <Play className="mr-1.5 h-4 w-4" />}
          {running ? 'Pausar' : seconds > 0 ? 'Continuar' : 'Iniciar'}
        </Button>
        <Button size="lg" variant="secondary" onClick={zero} disabled={seconds === 0 && !running}>
          <RotateCcw className="mr-1.5 h-4 w-4" /> Zerar
        </Button>
      </div>

      <p className="text-center text-xs text-slate-500">
        O tempo continua certo mesmo com a tela bloqueada, e o cronômetro volta de onde parou se o app recarregar.
      </p>
    </div>
  )
}
