'use client'
// features/duelos/SeatLinkPanel.tsx
// O link de convite recém-gerado: enviar pelo WhatsApp (quem escolhe o contato é a pessoa, o sistema
// nunca vê telefone de ninguém) ou copiar. Link externo não vira `<button>`: usa `buttonClasses`.
import { useState } from 'react'
import { Button, buttonClasses } from '@/components/ui/Button'
import { DUEL_LIMITS } from '@/lib/duelos/rules'

export function SeatLinkPanel({ url, whatsappUrl }: { url: string; whatsappUrl: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-surface-border bg-surface p-3">
      <p className="text-xs text-slate-400">Link do convite (vale por {DUEL_LIMITS.linkTtlHours} horas, para quem abrir primeiro):</p>
      <p className="break-all font-mono text-xs text-slate-200">{url}</p>
      <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'whatsapp' })}>
          Enviar por WhatsApp
        </a>
        <Button variant="secondary" onClick={copy}>
          {copied ? 'Copiado' : 'Copiar link'}
        </Button>
      </div>
    </div>
  )
}
