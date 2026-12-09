// app/(admin)/admin/retrospectiva/page.tsx
// O 2026 da arena, para o dono postar. force-dynamic: os números nascem da presença de
// hoje e mudam até 31/12 (a janela só fecha no fim do ano).
export const dynamic = 'force-dynamic'

import { requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { Reveal } from '@/components/ui/Reveal'
import { loadOrgRetro } from '@/features/retrospectiva/loaders'
import { OrgRetroView } from '@/features/retrospectiva/OrgRetroView'

export default async function RetrospectivaArenaPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  await requireOwner() // professor → dashboard: o resultado da arena é do dono

  const data = await loadOrgRetro()
  if (!data) return null

  return (
    <div className="space-y-6">
      <Reveal step={0}>
        <div>
          <h1 className="text-2xl font-bold text-white">Retrospectiva 2026 · {data.arena.name}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {data.windowLabel}. Escolha os cartões que quer postar: a imagem leva só os números da arena.
          </p>
        </div>
      </Reveal>

      <OrgRetroView data={data} />
    </div>
  )
}
