import Link from 'next/link'
import { ClassForm } from '@/features/aulas/ClassForm'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { createAdminClient, getCurrentOrg, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { listSpaces } from '@/features/espacos/queries'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { getTeacherOptions } from '@/features/aulas/teacherOptions'

export default async function NovaTurmaPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const [orgSports, staff, org, spaces] = await Promise.all([
    getOrgSports(orgId),
    getStaffContext(),
    getCurrentOrg(),
    // Inativos inclusive: o seletor filtra, e sem quadra ativa oferece só número livre.
    listSpaces(adminClient, orgId!, { includeInactive: true }),
  ])
  const teachers = staff?.isOwner
    ? await getTeacherOptions(adminClient, { orgId: orgId!, ownerId: org?.owner_id ?? null })
    : []
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/admin/grade" className="text-slate-400 hover:text-white text-sm">
          ← Grade
        </Link>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-white">Nova Turma</h1>
        <p className="text-slate-400 text-sm mt-1">
          A turma fica visível para todos os alunos da academia.
        </p>
      </div>
      <ClassForm spaces={spaces} orgSports={orgSports} isOwner={staff?.isOwner ?? false} teachers={teachers} />
    </div>
  )
}
