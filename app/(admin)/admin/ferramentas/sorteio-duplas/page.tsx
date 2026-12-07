import { requirePlatformAccess } from '@/lib/billing/guard'
import { ToolShell } from '@/features/ferramentas/ToolShell'
import { PairDraw } from '@/features/ferramentas/PairDraw'

export default async function Page() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return (
    <ToolShell area="admin" title="Sorteio de duplas">
      <PairDraw />
    </ToolShell>
  )
}
