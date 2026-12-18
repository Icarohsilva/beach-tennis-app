'use client'
// app/(public)/duelo/[token]/InviteDecision.tsx
// Moldura da decisão do convite: o que a pessoa vai fazer (aceitar, entrar, criar conta) vem como
// `children`, e aqui ficam as duas saídas sem compromisso, "Recusar" e "Decidir depois". Nenhuma das
// duas escreve no banco: o link é de vaga aberta, então recusar é só não aceitar, e o desafiante
// segue com o link valendo para outra pessoa. Dizer isso na tela evita a pessoa achar que avisou alguém.
import { useState } from 'react'
import Link from 'next/link'
import { Clock, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'

type View = 'choose' | 'declined' | 'later'

// `homeHref` é para onde a pessoa vai depois de recusar ou adiar: o app para quem tem sessão, a landing para quem não tem.
export function InviteDecision({ children, hours = 72, homeHref = '/' }: { children: React.ReactNode; hours?: number; homeHref?: string }) {
  const [view, setView] = useState<View>('choose')

  if (view !== 'choose') {
    const declined = view === 'declined'
    return (
      <div className="flex flex-col items-center gap-3 py-1 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-border/60 text-brand-400">
          {declined ? <X className="h-5 w-5" aria-hidden /> : <Clock className="h-5 w-5" aria-hidden />}
        </span>
        <div>
          <h2 className="text-base font-semibold text-white">{declined ? 'Desafio recusado' : 'Fica para depois'}</h2>
          <p className="mt-1.5 text-sm text-slate-400">
            {declined
              ? 'Tudo bem. Quem chamou não é avisado, e o link segue valendo para outra pessoa.'
              : `Guarde este link: ele vale por ${hours} horas e você aceita quando quiser.`}
          </p>
        </div>
        <div className="mt-1 flex w-full flex-col gap-2">
          <Link href={homeHref}>
            <Button tabIndex={-1} size="lg" className="w-full">Ir para o início</Button>
          </Link>
          <Button type="button" variant="ghost" size="md" className="w-full" onClick={() => setView('choose')}>
            {declined ? 'Mudei de ideia' : 'Voltar ao desafio'}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {children}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" size="md" onClick={() => setView('declined')}>
          Recusar
        </Button>
        <Button type="button" variant="ghost" size="md" onClick={() => setView('later')}>
          Decidir depois
        </Button>
      </div>
    </div>
  )
}
