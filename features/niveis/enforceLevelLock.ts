// features/niveis/enforceLevelLock.ts
// Aplica a trava de categoria do torneio (lib/niveis/levelLock.ts) nos caminhos de inscrição.
// NÃO é 'use server': é um helper importável pelas actions de torneio.
//
// Uma consulta ao torneio (sempre) e uma às memberships (só se há trava): torneio sem trava, que é
// a maioria, custa um select e sai. Dupla fixa: os DOIS precisam passar, e a mensagem nomeia quem
// foi barrado.
import type { createAdminClient } from '@/lib/supabase/server'
import { checkLevelLock, parseLevelLock } from '@/lib/niveis/levelLock'
import type { StudentLevel } from '@/types'

type AdminClient = ReturnType<typeof createAdminClient>

export interface LockedEntrant {
  userId: string
  /** Nome usado na mensagem quando não é a própria pessoa inscrevendo. */
  name?: string
}

export async function enforceLevelLock(
  admin: AdminClient,
  a: { orgId: string; tournamentId: string; entrants: LockedEntrant[] },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: t } = await admin
    .from('tournaments')
    .select('level, sport, level_lock')
    .eq('id', a.tournamentId)
    .eq('organization_id', a.orgId)
    .maybeSingle()
  const row = t as { level: StudentLevel; sport: string | null; level_lock: string | null } | null
  if (!row) return { ok: true } // torneio inexistente já é recusado pelo chamador
  const lock = parseLevelLock(row.level_lock)
  if (lock === 'none' || a.entrants.length === 0) return { ok: true }

  const { data: memberships } = await admin
    .from('memberships')
    .select('user_id, level')
    .eq('organization_id', a.orgId)
    .in('user_id', a.entrants.map((e) => e.userId))
  const levelOf = new Map(
    ((memberships ?? []) as { user_id: string; level: StudentLevel | null }[]).map((m) => [m.user_id, m.level]),
  )

  for (const e of a.entrants) {
    const verdict = checkLevelLock({
      lock,
      tournamentLevel: row.level,
      playerLevel: levelOf.get(e.userId) ?? null,
      sport: row.sport,
      who: e.name,
    })
    if (!verdict.ok) return { ok: false, error: verdict.reason }
  }
  return { ok: true }
}
