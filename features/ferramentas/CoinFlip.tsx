'use client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'

type Side = 'cara' | 'coroa'

export function CoinFlip() {
  const [result, setResult] = useState<Side | null>(null)
  const [flipping, setFlipping] = useState(false)
  const [tally, setTally] = useState({ cara: 0, coroa: 0 })
  const timer = useRef<number>()

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function flip() {
    setFlipping(true)
    setResult(null)
    timer.current = window.setTimeout(() => {
      const side: Side = Math.random() < 0.5 ? 'cara' : 'coroa'
      setResult(side)
      setTally((t) => ({ ...t, [side]: t[side] + 1 }))
      setFlipping(false)
    }, 700)
  }

  return (
    <div className="flex flex-col items-center gap-6 py-6">
      <div
        aria-live="polite"
        className={cn(
          'flex h-36 w-36 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-2xl font-extrabold text-white shadow-lg shadow-black/40',
          flipping && 'animate-spin motion-reduce:animate-none',
        )}
      >
        {flipping ? '' : result ? (result === 'cara' ? 'Cara' : 'Coroa') : '?'}
      </div>
      <Button size="lg" onClick={flip} disabled={flipping} className="w-full max-w-xs">
        {flipping ? 'Girando...' : result ? 'Jogar de novo' : 'Jogar'}
      </Button>
      {tally.cara + tally.coroa > 0 && (
        <p className="text-xs text-slate-500">
          Nesta sessão: {tally.cara} cara, {tally.coroa} coroa
        </p>
      )}
    </div>
  )
}
