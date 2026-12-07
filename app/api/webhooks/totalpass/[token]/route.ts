// app/api/webhooks/totalpass/[token]/route.ts
// Webhook de check-in da TotalPass. Diferente da Wellhub: sem assinatura HMAC
// documentada — o token na própria URL (gravado em org_integrations.gym_id na
// conexão, ver features/checkin/totalpassConnect.ts) é o que impede chamada
// espúria: token que não bate com nenhuma linha cai no mesmo "nada a fazer"
// de uma academia desconhecida. Sempre 200 para evento genuíno (mesmo órfão)
// para a TotalPass não reenviar — mesmo padrão do webhook da Wellhub.
import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { parseTotalpassEvent } from '@/lib/checkin/totalpass'
import { ingestPartnerCheckin } from '@/lib/checkin/ingest'

export const runtime = 'nodejs'

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const rawBody = await req.text()

  let event
  try {
    event = parseTotalpassEvent(rawBody)
  } catch (e) {
    console.error('[webhook/totalpass] payload malformado', e)
    Sentry.captureException(e, { tags: { webhook: 'totalpass' } })
    return NextResponse.json({ error: 'Malformed payload' }, { status: 400 })
  }

  if (event.kind !== 'checkin') {
    return NextResponse.json({ received: true })
  }

  const admin = createAdminClient()

  // Roteia o token da URL → academia. Token desconhecido → 200 (nada a fazer).
  const { data: integration } = await admin
    .from('org_integrations')
    .select('organization_id')
    .eq('partner', 'totalpass')
    .eq('gym_id', params.token)
    .eq('status', 'connected')
    .maybeSingle()

  if (!integration) {
    console.warn('[webhook/totalpass] token desconhecido')
    return NextResponse.json({ received: true })
  }

  try {
    await ingestPartnerCheckin(
      {
        orgId: integration.organization_id as string,
        partner: 'totalpass',
        partnerMemberId: event.partnerMemberId,
        date: event.checkinDate,
        checkinAt: event.checkinAt,
        externalRef: event.externalRef,
        payload: JSON.parse(rawBody),
        validate: { partner: 'totalpass', endpoint: event.endpoint },
      },
      admin,
    )
  } catch (e) {
    // Retry da TotalPass não resolve um bug nosso de ingestão — reporta e
    // ainda assim confirma recebimento (200) pra não entrar em loop de reenvio.
    console.error('[webhook/totalpass] falha ao ingerir check-in', e)
    Sentry.captureException(e, {
      tags: { webhook: 'totalpass' },
      extra: { orgId: integration.organization_id },
    })
  }

  return NextResponse.json({ received: true })
}
