'use client'
import { useState } from 'react'
import { Check, Copy, Shuffle } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/Button'
import { buildWhatsAppShareUrl } from '@/lib/utils/whatsappLink'
import { formatPairsForShare, shuffleIntoPairs, type PairDrawResult } from '@/lib/ferramentas/pairDraw'
import { usePersistentState } from './usePersistentState'

export function PairDraw() {
  const [namesText, setNamesText] = usePersistentState('ferramentas:duplas:v1', '')
  const [result, setResult] = useState<PairDrawResult | null>(null)
  const [copied, setCopied] = useState(false)

  const names = namesText.split('\n').map((n) => n.trim()).filter(Boolean)

  function draw() {
    if (names.length < 2) return
    setResult(shuffleIntoPairs(names))
    setCopied(false)
  }

  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(formatPairsForShare(result))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="duplas-nomes" className="mb-1 block text-sm text-slate-400">
          Quem chegou? Um nome por linha ({names.length} {names.length === 1 ? 'pessoa' : 'pessoas'})
        </label>
        <textarea
          id="duplas-nomes"
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          rows={6}
          className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-500"
          placeholder={'Ana\nBeto\nCarla\nDudu'}
        />
      </div>
      <Button className="w-full" size="lg" onClick={draw} disabled={names.length < 2}>
        <Shuffle className="mr-1.5 h-4 w-4" /> {result ? 'Sortear de novo' : 'Sortear duplas'}
      </Button>

      {result && (
        <div className="space-y-2">
          <ol className="grid grid-cols-1 gap-2">
            {result.pairs.map((pair, i) => (
              <li
                key={i}
                className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-card p-3 text-sm text-white shadow-md shadow-black/20"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500/15 text-xs font-bold text-brand-300">
                  {i + 1}
                </span>
                <span className="min-w-0 truncate">
                  {pair[0]} <span className="text-slate-500">+</span> {pair[1]}
                </span>
              </li>
            ))}
          </ol>
          {result.leftOver && <p className="text-xs text-slate-400">Ficou de fora: {result.leftOver}</p>}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <a
              href={buildWhatsAppShareUrl(formatPairsForShare(result))}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: 'whatsapp' })}
            >
              Mandar no WhatsApp
            </a>
            <Button variant="secondary" onClick={copy}>
              {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
              {copied ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
