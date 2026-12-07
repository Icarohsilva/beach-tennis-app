import { requirePlatformAccess } from '@/lib/billing/guard'
import { ToolShell } from '@/features/ferramentas/ToolShell'
import { Scoreboard } from '@/features/ferramentas/Scoreboard'

export default async function Page() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return (
    <ToolShell area="admin" title="Placar eletrônico">
      <Scoreboard />
    </ToolShell>
  )
}
