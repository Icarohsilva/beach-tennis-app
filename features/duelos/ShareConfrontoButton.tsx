'use client'
// features/duelos/ShareConfrontoButton.tsx
// "Compartilhar" do confronto: PNG 1080x1920 pela folha nativa do celular (ou download).
import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { shareCardImage } from '@/lib/retrospectiva/share'

export function ShareConfrontoButton({ opponentId }: { opponentId: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'downloaded' | 'error'>('idle')
  const busy = state === 'busy'

  async function onClick() {
    if (busy) return
    setState('busy')
    const result = await shareCardImage(`/api/duelos/confronto/${opponentId}/card`, 'confronto-arenaorbi.png')
    setState(result === 'downloaded' || result === 'error' ? result : 'idle')
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" size="lg" className="w-full" onClick={onClick} aria-disabled={busy || undefined} aria-busy={busy}>
        <Share2 className="mr-2 h-4 w-4" aria-hidden />
        {busy ? 'Gerando…' : 'Compartilhar confronto'}
      </Button>
      <p role="status" className="min-h-[1.25rem] text-center text-sm text-slate-300">
        {state === 'downloaded' ? 'Imagem baixada.' : state === 'error' ? 'Não foi possível gerar a imagem. Tente de novo.' : ''}
      </p>
    </div>
  )
}
