import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { getActiveMembership, getAuthUser } from '@/lib/supabase/server'
import { isProfileSlugAvailable } from '@/lib/perfil/profileNav'
import { renderProfileSection } from '../sections'

export default async function PerfilSecao({ params }: { params: { secao: string } }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')

  const m = await getActiveMembership()
  // Seção que não se aplica a este aluno (dependente em /dependentes, parceiro em /pagamentos) dá
  // 404 em vez de uma tela vazia: a mesma regra que tira a linha da lista.
  const ok = isProfileSlugAvailable(params.secao, {
    hasMembership: !!m,
    isDependent: !!m?.is_dependent,
    hasPartner: !!m?.partner,
  })
  if (!ok) notFound()

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      <Link href="/perfil" className="inline-flex min-h-[44px] items-center gap-1 text-sm text-slate-300">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Perfil
      </Link>
      {await renderProfileSection(params.secao as Parameters<typeof renderProfileSection>[0])}
    </div>
  )
}
