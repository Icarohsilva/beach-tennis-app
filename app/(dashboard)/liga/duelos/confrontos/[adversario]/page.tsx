// app/(dashboard)/liga/duelos/confrontos/[adversario]/page.tsx
// Confronto direto com uma pessoa. Sem confronto confirmado (ou adversário fora dos Duelos) é 404: o
// id na URL não confirma que a pessoa existe.
export const dynamic = 'force-dynamic'

import { notFound, redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/supabase/server'
import { isUuid } from '@/lib/duelos/ids'
import { getHeadToHead } from '@/features/duelos/rankingQueries'
import { DuelosHeader } from '@/features/duelos/DuelosHeader'
import { HeadToHeadDetail } from '@/features/duelos/HeadToHeadDetail'

export default async function ConfrontoPage({ params }: { params: { adversario: string } }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')
  if (!isUuid(params.adversario)) notFound()

  const h2h = await getHeadToHead(user.id, params.adversario)
  if (!h2h) notFound()

  return (
    <div className="relative min-h-full pb-24">
      <DuelosHeader back backHref="/liga/duelos/confrontos" backLabel="Confrontos" />
      <div className="px-4 py-4">
        <HeadToHeadDetail h2h={h2h} />
      </div>
    </div>
  )
}
