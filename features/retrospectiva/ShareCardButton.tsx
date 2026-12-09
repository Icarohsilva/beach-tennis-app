'use client'
// features/retrospectiva/ShareCardButton.tsx
// "Compartilhar" de UM cartão da Retrospectiva: entrega o PNG 1080x1920 pela folha
// nativa do celular (ou baixa o arquivo, onde ela não aceita imagem).
import { useState } from 'react'
import { Share2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import type { RetroCardKind } from '@/lib/retrospectiva/cards'
import { cardImageFilename, cardImageUrl, shareCardImage, type RetroScope } from '@/lib/retrospectiva/share'

interface ShareCardButtonProps {
  kind: RetroCardKind
  scope: RetroScope
}

type ButtonState = 'idle' | 'busy' | 'downloaded' | 'error'

/**
 * O que a pessoa lê depois de compartilhar. `shared` não tem mensagem: a folha do
 * sistema é a confirmação. `cancelled` também não: quem fechou a folha não precisa
 * ser avisado de que fechou (e não é erro).
 */
const MESSAGES: Record<'downloaded' | 'error', string> = {
  downloaded: 'Imagem baixada.',
  error: 'Não foi possível gerar a imagem. Tente de novo.',
}

export function ShareCardButton({ kind, scope }: ShareCardButtonProps) {
  const [state, setState] = useState<ButtonState>('idle')
  const busy = state === 'busy'

  async function handleClick() {
    if (busy) return
    setState('busy')
    const result = await shareCardImage(cardImageUrl(kind, scope), cardImageFilename(kind))
    setState(result === 'downloaded' || result === 'error' ? result : 'idle')
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        variant="secondary"
        onClick={handleClick}
        loading={busy}
        aria-label="Compartilhar este cartão"
        aria-busy={busy}
      >
        {busy ? null : <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />}
        {busy ? 'Gerando…' : 'Compartilhar'}
      </Button>
      {/* Sempre presente, ainda que vazio: região viva que nasce junto com o texto
          costuma não ser anunciada. */}
      <p role="status" className="min-h-[1.25rem] max-w-full break-words text-center text-sm text-white/80">
        {state === 'downloaded' || state === 'error' ? MESSAGES[state] : ''}
      </p>
    </div>
  )
}
