'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { shuffleIntoPairs, type PairDrawResult } from '@/lib/ferramentas/pairDraw'

export default function SorteioDuplasPage() {
  const [namesText, setNamesText] = useState('')
  const [result, setResult] = useState<PairDrawResult | null>(null)

  function draw() {
    const names = namesText.split('\n').map((n) => n.trim()).filter(Boolean)
    if (names.length < 2) return
    setResult(shuffleIntoPairs(names))
  }

  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div>
        <label className="mb-1 block text-sm text-slate-400">Quem chegou? (um nome por linha)</label>
        <textarea
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          rows={6}
          className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-500"
          placeholder={'Ana\nBeto\nCarla\nDudu'}
        />
      </div>
      <button
        onClick={draw}
        className="w-full rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Sortear duplas
      </button>
      {result && (
        <div className="space-y-2">
          {result.pairs.map((pair, i) => (
            <div key={i} className="rounded-xl border border-surface-border bg-surface-card p-3 text-sm text-white">
              {pair[0]} <span className="text-slate-500">×</span> {pair[1]}
            </div>
          ))}
          {result.leftOver && (
            <p className="text-xs text-slate-400">Ficou de fora: {result.leftOver}</p>
          )}
        </div>
      )}
    </div>
  )
}
