import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { createAdminClient, getCurrentOrg, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { listSpaces } from '@/features/espacos/queries'
import { sportOptionsForOrg } from '@/lib/arenas/sports'
import { SpacesPanel } from '@/features/espacos/SpacesPanel'

export default async function EspacosPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const ctx = await requireOwner()
  const org = await getCurrentOrg()
  const spaces = await listSpaces(createAdminClient(), ctx.organizationId, { includeInactive: true })

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="min-w-0">
        <Link
          href="/admin/agenda"
          className="mb-2 inline-flex items-center gap-1 text-sm text-slate-400 hover:text-white"
        >
          <ChevronLeft className="h-4 w-4" /> Agenda
        </Link>
        <h1 className="text-2xl font-bold text-white">Espaços</h1>
        <p className="text-sm text-slate-400">
          Quadras e outros ambientes da arena. A agenda única usa este cadastro para saber o que
          está livre e quando.
        </p>
      </div>
      <SpacesPanel spaces={spaces} sportOptions={sportOptionsForOrg(org?.sports)} orgId={ctx.organizationId} />
    </div>
  )
}
