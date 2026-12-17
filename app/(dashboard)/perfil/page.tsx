import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { createAdminClient, getActiveMembership, getActiveOrgId, getAuthUser } from '@/lib/supabase/server'
import { LogoutButton } from '@/components/ui/LogoutButton'
import { RequestDeletionButton } from '@/features/account/RequestDeletionButton'
import { ProfileBonusCard } from '@/features/perfil/ProfileBonusCard'
import { getProfileBonusStatus } from '@/features/liga/queries'
import { buildProfileGroups } from '@/lib/perfil/profileNav'
import { ProfileList } from './ProfileList'

// O Perfil era uma página de até 15 seções empilhadas, com o Sair no fim. Agora é a lista: cada
// linha abre uma tela (`/perfil/[secao]`), e o Sair e a exclusão de conta ficam aqui, à vista.
// O índice só lê identidade, vínculo e o bônus da Liga; o resto cada seção lê por conta própria.
export default async function PerfilPage() {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const orgId = await getActiveOrgId()
  const membership = await getActiveMembership()
  const { data: identity } = await createAdminClient().from('profiles').select('full_name').eq('id', user.id).single()
  // O que falta para o bônus único da Liga; null quando não há o que cobrar.
  const profileBonus = await getProfileBonusStatus(orgId, user.id)

  const groups = buildProfileGroups({
    hasMembership: !!membership,
    isDependent: !!membership?.is_dependent,
    hasPartner: !!membership?.partner,
  })

  const values: Record<string, string> = {}
  if (membership?.partner) values.plano = String(membership.partner)
  else if (membership) values.plano = `${membership.credits_balance} crédito${membership.credits_balance === 1 ? '' : 's'}`

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Perfil</h1>
        {identity?.full_name && <p className="text-slate-400 text-sm mt-0.5">{identity.full_name}</p>}
      </div>

      {/* Antes da lista, porque é o que explica por que preencher os dados. */}
      <ProfileBonusCard status={profileBonus} />

      <ProfileList groups={groups} values={values} />

      <Link
        href="/ferramentas"
        className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-card p-3 transition-colors hover:border-brand-500/40"
      >
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white">Ferramentas</span>
          <span className="block text-xs text-slate-400">Placar, sorteio de duplas e mais</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      </Link>

      <div className="bg-surface-card border border-red-900/30 rounded-xl p-4">
        <RequestDeletionButton />
      </div>

      <div className="pb-4">
        <LogoutButton className="w-full text-center text-sm text-red-400 hover:text-red-300 py-3 border border-red-900/40 rounded-xl transition-colors">
          Sair do aplicativo
        </LogoutButton>
      </div>
    </div>
  )
}
