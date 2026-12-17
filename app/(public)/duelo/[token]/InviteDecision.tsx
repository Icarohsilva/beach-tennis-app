'use client'
// app/(public)/duelo/[token]/InviteDecision.tsx
// Moldura da decisão do convite: o que a pessoa vai fazer (aceitar, entrar, criar conta) vem como
// `children`, e aqui ficam as duas saídas sem compromisso, "Recusar" e "Decidir depois". Nenhuma das
// duas escreve no banco: o link é de vaga aberta, então recusar é só não aceitar, e o desafiante
// segue com o link valendo para outra pessoa. Dizer isso na tela evita a pessoa achar que avisou alguém.
import { useState } from 'react'
import { Button } from '@/components/ui/Button'

type View = 'choose' | 'declined' | 'later'

export function InviteDecision({ children, hours = 72 }: { children: React.ReactNode; hours?: number }) {
  const [view, setView] = useState<View>('choose')

  if (view !== 'choose') {
    const declined = view === 'declined'
    return (
      <div className="py-1 text-center">
        <h2 className="text-base font-semibold text-white">{declined ? 'Desafio recusado' : 'Fica para depois'}</h2>
        <p className="mt-2 text-sm text-slate-400">
          {declined
            ? 'Tudo bem. Quem chamou não é avisado, e o link segue valendo para outra pessoa.'
            : `Guarde este link: ele vale por ${hours} horas e você aceita quando quiser.`}
        </p>
        <Button type="button" variant="ghost" size="md" className="mt-4 w-full" onClick={() => setView('choose')}>
          {declined ? 'Mudei de ideia' : 'Voltar ao desafio'}
        </Button>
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
