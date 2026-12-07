'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { formatElapsed, isRotationMark } from '@/lib/ferramentas/timer'

export default function CronometroPage() {
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [intervalMinutes, setIntervalMinutes] = useState(20)
  const lastMarkRef = useRef(0)

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      setSeconds((s) => {
        const next = s + 1
        if (isRotationMark(next, intervalMinutes) && lastMarkRef.current !== next) {
          lastMarkRef.current = next
          navigator.vibrate?.(400)
        }
        return next
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [running, intervalMinutes])

  return (
    <div className="space-y-6">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div className="flex flex-col items-center gap-6 py-6">
        <p className="text-5xl font-extrabold tabular-nums text-white">{formatElapsed(seconds)}</p>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-400">Aviso de rodízio a cada</label>
          <input
            type="number"
            min={1}
            value={intervalMinutes}
            onChange={(e) => setIntervalMinutes(Number(e.target.value) || 1)}
            className="w-16 rounded-lg border border-surface-border bg-surface px-2 py-1 text-center text-sm text-white"
          />
          <span className="text-sm text-slate-400">min</span>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setRunning((r) => !r)}
            className="rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-3 text-sm font-semibold text-white"
          >
            {running ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            onClick={() => { setRunning(false); setSeconds(0); lastMarkRef.current = 0 }}
            className="rounded-lg border border-surface-border bg-white/[0.03] px-6 py-3 text-sm text-slate-300"
          >
            Zerar
          </button>
        </div>
      </div>
    </div>
  )
}
