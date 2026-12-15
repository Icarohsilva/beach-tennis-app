'use client'

import { useState } from 'react'
import {
  HelpCircle,
  PlayCircle,
  MessageCircleQuestion,
  MessageSquarePlus,
  MessageCircle,
  BookOpen,
} from 'lucide-react'
import type { TourVariant } from '@/lib/tour/autostart'
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { PLATFORM_SUPPORT_WHATSAPP, buildSupportRequestMessage } from '@/lib/support/platformSupport'
import { FaqModal } from './FaqModal'
import { FeedbackModal } from '@/components/feedback/FeedbackModal'
import { buttonClasses } from '@/components/ui/Button'

export function HelpButton({
  variant,
  className,
  inline = false,
  orgName,
  orgSlug,
  label,
}: {
  variant: TourVariant
  className?: string
  inline?: boolean
  orgName?: string
  orgSlug?: string
  /**
   * Com rótulo o gatilho vira um botão largo ("Ajuda"), para o rodapé do menu lateral e da
   * folha "Mais" do admin. Ali o botão fica EMBAIXO, então o menu abre para cima e ancorado
   * à esquerda: à direita ele sairia da coluna estreita do rodapé.
   */
  label?: string
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [faqOpen, setFaqOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)

  function replay() {
    setMenuOpen(false)
    window.dispatchEvent(new CustomEvent('tour:replay'))
  }

  const wrapperClass = label
    ? 'relative min-w-0 flex-1'
    : inline
      ? 'relative'
      : 'fixed z-50 ' + (className ?? 'bottom-24 right-4')
  const menuPosClass = label
    ? 'bottom-full mb-2 left-0'
    : inline
      ? 'top-full mt-2 right-0'
      : 'bottom-full mb-2 right-0'

  return (
    <>
      <div className={wrapperClass}>
        {label ? (
          <button
            data-tour="tour-help-button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className={buttonClasses({ variant: 'ghost', className: 'w-full gap-2' })}
          >
            <HelpCircle className="h-5 w-5 shrink-0 text-brand-500" />
            <span className="truncate">{label}</span>
          </button>
        ) : (
          <button
            data-tour="tour-help-button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Central de Ajuda"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-card border border-surface-border text-brand-500 shadow-lg hover:bg-surface-border transition-colors"
          >
            <HelpCircle className="h-5 w-5" />
          </button>
        )}
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
            <div
              className={
                'absolute z-50 w-56 rounded-xl border border-surface-border bg-surface-card shadow-lg overflow-hidden ' +
                menuPosClass
              }
            >
              <button
                onClick={replay}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors"
              >
                <PlayCircle className="h-4 w-4 text-brand-500" />
                Ver tutorial novamente
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false)
                  setFaqOpen(true)
                }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors border-t border-surface-border"
              >
                <MessageCircleQuestion className="h-4 w-4 text-brand-500" />
                Perguntas frequentes
              </button>
              <a
                href={`/ajuda/${variant === 'aluno' ? 'aluno' : 'academia'}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenuOpen(false)}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors border-t border-surface-border"
              >
                <BookOpen className="h-4 w-4 text-brand-500" />
                Documentação
              </a>
              <button
                onClick={() => {
                  setMenuOpen(false)
                  setFeedbackOpen(true)
                }}
                className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors border-t border-surface-border"
              >
                <MessageSquarePlus className="h-4 w-4 text-brand-500" />
                Enviar feedback
              </button>
              {variant === 'admin' && (
                <a
                  href={buildWhatsAppUrl(
                    PLATFORM_SUPPORT_WHATSAPP,
                    buildSupportRequestMessage(orgName ?? 'minha academia', orgSlug ?? ''),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex w-full items-center gap-2 px-4 py-3 text-sm text-slate-200 hover:bg-surface-border transition-colors border-t border-surface-border"
                >
                  <MessageCircle className="h-4 w-4 text-emerald-400" />
                  Fale com o suporte
                </a>
              )}
            </div>
          </>
        )}
      </div>
      {faqOpen && <FaqModal variant={variant} onClose={() => setFaqOpen(false)} />}
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
    </>
  )
}
