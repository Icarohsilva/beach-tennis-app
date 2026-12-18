// app/api/cron/duelos-manutencao/route.ts
// Manutenção diária dos Duelos: expira vaga, duelo e placar vencidos, avisa 24h antes de vencer e
// fecha a temporada que terminou. A regra está em `features/duelos/maintenance.ts` e as mudanças
// de estado nas RPCs de `20261215120500_duelos_maintenance.sql`. Idempotente: o que não couber no
// orçamento sai com `truncated: true` e fica para a próxima passada.
import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyCronSecret } from '@/lib/auth/cronAuth'
import { runDuelosMaintenance } from '@/features/duelos/maintenance'

export const maxDuration = 300

/** Para de chamar RPC nova antes de a plataforma matar a função. */
const TIME_BUDGET_MS = 240_000

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const result = await runDuelosMaintenance(admin, new Date(), {
      deadline: Date.now() + TIME_BUDGET_MS,
    })
    return NextResponse.json(result)
  } catch (e) {
    Sentry.captureException(e, { tags: { cron: 'duelos-manutencao' } })
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 })
  }
}
