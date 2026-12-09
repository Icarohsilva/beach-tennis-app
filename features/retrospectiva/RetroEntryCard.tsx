// features/retrospectiva/RetroEntryCard.tsx
// A porta de entrada da Retrospectiva na /home. Não tem estado nem efeito: é só marcação,
// então roda no servidor; a home decide SE aparece (`shouldShowEntry`), o card só se mostra.
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { treinosLabel } from './treinosCopy'

interface RetroEntryCardProps {
  treinos: number
}

export function RetroEntryCard({ treinos }: RetroEntryCardProps) {
  return (
    // O gradiente de marca de destaque (mesmo do card "Assine um plano"): as cores vêm das
    // variáveis brand-*, então o card ganha a cor da arena sem receber nada por prop.
    <Card className="border-white/10 bg-gradient-to-br from-brand-600 to-brand-800 shadow-[0_18px_44px_-26px_rgb(var(--brand-600)/0.95)]">
      <div className="min-w-0">
        <h2 className="break-words text-base font-bold text-white">Sua retrospectiva 2026</h2>
        <p className="mt-2 break-words text-3xl font-extrabold leading-tight text-white">
          {treinosLabel(treinos)}
        </p>
        <p className="mt-1 break-words text-sm text-white/80">
          Veja o seu 2026 na arena e compartilhe.
        </p>
      </div>
      {/* Link por fora, Button por dentro: o botão com superfície e sombra é o que se lê como
          ação, e o `w-full` deixa o alvo do toque do tamanho do cartão em 320px. */}
      <Link href="/retrospectiva" className="mt-4 block">
        <Button variant="secondary" className="w-full">
          Ver minha retrospectiva
        </Button>
      </Link>
    </Card>
  )
}
