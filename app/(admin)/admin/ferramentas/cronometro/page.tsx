import { requirePlatformAccess } from '@/lib/billing/guard'
import { ToolShell } from '@/features/ferramentas/ToolShell'
import { CourtTimer } from '@/features/ferramentas/CourtTimer'

export default async function Page() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return (
    <ToolShell area="admin" title="Cronômetro de quadra">
      <CourtTimer />
    </ToolShell>
  )
}
