// app/(admin)/admin/integracoes/page.tsx
import { VideoFeedSettingsCard } from '../configuracoes/MovedCards'
import { createAdminClient, getCurrentOrgId, getCurrentOrg, getStaffContext } from '@/lib/supabase/server'
import { IntegracoesClient } from './IntegracoesClient'
import type { OrgIntegrationView } from '@/types'
import { requirePlatformAccess } from '@/lib/billing/guard'

export const dynamic = 'force-dynamic'

export default async function IntegracoesPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const orgName = (await getCurrentOrg())?.name ?? ''

  // NUNCA selecionar webhook_secret nem api_key aqui: o resultado é serializado para o
  // browser (props de client component). Os segredos são write-only no form, nunca lidos.
  // api_key só é lido como booleano (has_api_key) para a UI mostrar se já está preenchido.
  const { data: integrationsRaw } = await adminClient
    .from('org_integrations')
    .select('id, organization_id, partner, gym_id, status, connected_at, created_at, environment, api_key')
    .eq('organization_id', orgId)

  // Deriva has_api_key e descarta o valor cru da api_key antes de serializar p/ o browser.
  const integrations: OrgIntegrationView[] = ((integrationsRaw ?? []) as {
    api_key: string | null
    [k: string]: unknown
  }[]).map(({ api_key, ...rest }) => ({
    ...(rest as Omit<OrgIntegrationView, 'has_api_key'>),
    has_api_key: Boolean(api_key),
  }))
  const wellhub = integrations.find((i) => i.partner === 'wellhub') ?? null
  const totalpass = integrations.find((i) => i.partner === 'totalpass') ?? null
  const webhookUrl = `${process.env.NEXT_PUBLIC_SITE_URL ?? ''}/api/webhooks/wellhub`

  const staff = await getStaffContext()

  return (
    <div className="space-y-8">
      <IntegracoesClient
        wellhub={wellhub}
        totalpass={totalpass}
        orgName={orgName}
        webhookUrl={webhookUrl}
      />
      {/* Professor também abre esta tela; o vídeo das quadras é do dono. */}
      {staff?.isOwner && <VideoFeedSettingsCard />}
    </div>
  )
}
