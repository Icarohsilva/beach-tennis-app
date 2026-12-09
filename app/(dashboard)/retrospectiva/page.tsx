// app/(dashboard)/retrospectiva/page.tsx
// A Retrospectiva 2026 do aluno. force-dynamic: o número de treinos nasce da presença de
// hoje, e o puxar-para-atualizar do app (router.refresh) precisa rebuscar sempre.
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { getAuthUser } from '@/lib/supabase/server'
import { MIN_TREINOS } from '@/lib/retrospectiva/period'
import { loadMyRetro } from '@/features/retrospectiva/loaders'
import { RetroDeck } from '@/features/retrospectiva/RetroDeck'
import { RetroStage } from '@/features/retrospectiva/RetroStage'
import { missingTreinosLabel } from '@/features/retrospectiva/treinosCopy'

export default async function RetrospectivaPage() {
  // O layout já manda quem não tem sessão para o login; a guarda aqui é barata (helper
  // memoizado) e mantém a página segura se o layout mudar.
  const user = await getAuthUser()
  if (!user) redirect('/login')

  // Sem retrospectiva COM usuário logado = sem academia ativa. Para o /home, e não para o
  // /login: quem já tem sessão e é mandado ao login pode cair num laço de redirects.
  const retro = await loadMyRetro()
  if (!retro) redirect('/home')

  if (!retro.eligible) {
    return (
      <div className="space-y-4 p-4 pb-24">
        <EmptyState
          icon={Sparkles}
          title="Sua retrospectiva ainda não está pronta"
          description={`${missingTreinosLabel(MIN_TREINOS - retro.stats.treinos)} para montar o seu 2026.`}
        />
        <Link href="/home" className="block">
          <Button variant="secondary" className="w-full">
            Voltar para a home
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <RetroStage brandColor={retro.arena.brandColor}>
      <RetroDeck cards={retro.cards} scope="aluno" />
    </RetroStage>
  )
}
