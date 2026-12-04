'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'

export default function CaraOuCoroaPage() {
  const [result, setResult] = useState<'cara' | 'coroa' | null>(null)
  const [flipping, setFlipping] = useState(false)

  function flip() {
    setFlipping(true)
    setResult(null)
    window.setTimeout(() => {
      setResult(Math.random() < 0.5 ? 'cara' : 'coroa')
      setFlipping(false)
    }, 500)
  }

  return (
    <div className="space-y-6">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div className="flex flex-col items-center gap-6 py-10">
        <div
          className={`flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-2xl font-extrabold text-white shadow-lg transition-transform duration-500 ${flipping ? 'animate-spin' : ''}`}
        >
          {result ? (result === 'cara' ? 'Cara' : 'Coroa') : '?'}
        </div>
        <button
          onClick={flip}
          disabled={flipping}
          className="rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {flipping ? 'Girando...' : 'Jogar'}
        </button>
      </div>
    </div>
  )
}
