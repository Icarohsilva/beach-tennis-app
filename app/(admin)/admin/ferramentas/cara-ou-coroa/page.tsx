import { requirePlatformAccess } from '@/lib/billing/guard'
import { ToolShell } from '@/features/ferramentas/ToolShell'
import { CoinFlip } from '@/features/ferramentas/CoinFlip'

export default async function Page() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return (
    <ToolShell area="admin" title="Cara ou coroa">
      <CoinFlip />
    </ToolShell>
  )
}
