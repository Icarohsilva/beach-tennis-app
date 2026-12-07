import { requirePlatformAccess } from '@/lib/billing/guard'
import { ToolsHub } from '@/features/ferramentas/ToolsHub'

export default async function AdminFerramentasPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return <ToolsHub area="admin" />
}
