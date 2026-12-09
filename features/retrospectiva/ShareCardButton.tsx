'use client'
// features/retrospectiva/ShareCardButton.tsx
// "Compartilhar" de UM cartão da Retrospectiva: entrega o PNG 1080x1920 pela folha
// nativa do celular (ou baixa o arquivo, onde ela não aceita imagem).
import { useEffect, useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils/cn'
import type { RetroCardKind } from '@/lib/retrospectiva/cards'
import { cardImageFilename, cardImageUrl, shareCardImage, type RetroScope } from '@/lib/retrospectiva/share'

interface ShareCardButtonProps {
  kind: RetroCardKind
  scope: RetroScope
  /**
   * Avisa quando um compartilhamento começa e termina. O deck pausa o relógio enquanto
   * dura: a imagem pode levar segundos para ser desenhada, e o cartão não pode passar por
   * baixo do botão que está trabalhando.
   */
  onBusyChange?: (busy: boolean) => void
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

export function ShareCardButton({ kind, scope, onBusyChange }: ShareCardButtonProps) {
  const [state, setState] = useState<ButtonState>('idle')
  const busy = state === 'busy'

  // O botão NÃO é remontado ao trocar de cartão (o foco do teclado ficaria no <body>);
  // quem muda é `kind`. A mensagem do cartão anterior sai aqui, mas um compartilhamento
  // em andamento NUNCA é interrompido: o "Gerando…" segue até o resultado chegar.
  const kindRef = useRef(kind)
  useEffect(() => {
    kindRef.current = kind
    setState((current) => (current === 'busy' ? current : 'idle'))
  }, [kind])

  useEffect(() => {
    if (!busy) return
    onBusyChange?.(true)
    return () => onBusyChange?.(false)
  }, [busy, onBusyChange])

  async function handleClick() {
    if (busy) return
    const startedFor = kind
    setState('busy')
    const result = await shareCardImage(cardImageUrl(kind, scope), cardImageFilename(kind))
    // O aluno já saiu do cartão que ele mandou compartilhar: a mensagem (arquivo baixado,
    // falha) falaria de OUTRO cartão. O arquivo e a folha do sistema já foram a resposta.
    if (kindRef.current !== startedFor) {
      setState('idle')
      return
    }
    setState(result === 'downloaded' || result === 'error' ? result : 'idle')
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        variant="secondary"
        onClick={handleClick}
        // Ocupado = `aria-disabled`, e não `disabled`/`loading` do Button: um botão que vira
        // `disabled` com o foco nele o perde (o Chromium joga o foco no <body>), e o teclado
        // teria de percorrer o deck inteiro de novo. O clique já é ignorado em `handleClick`.
        aria-disabled={busy || undefined}
        // Dentro do deck todo o rodapé ignora o toque (as zonas de navegação ficam por
        // baixo); só este botão o recebe. Fora do deck a classe não muda nada.
        className={cn('pointer-events-auto', busy && 'cursor-wait opacity-50')}
        aria-label="Compartilhar este cartão"
        aria-busy={busy}
      >
        {busy ? (
          <span
            aria-hidden="true"
            className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
          />
        ) : (
          <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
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
