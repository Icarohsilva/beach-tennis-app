// features/checkin/totalpassConnect.ts
// Orquestra a conexão TotalPass: autentica, registra o webhook e só então
// grava a integração como conectada. Separado de features/checkin/actions.ts
// porque tem efeito de rede (duas chamadas HTTP) e merece ser testável
// isoladamente, sem subir toda a bateria de requireAdmin/revalidatePath.
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { authenticateTotalpass, type TotalpassEnvironment } from '@/lib/checkin/totalpassAuth'
import { createTotalpassWebhook } from '@/lib/checkin/totalpassWebhook'

type AdminClient = ReturnType<typeof createAdminClient>

export async function connectTotalpassIntegration(
  client: AdminClient,
  orgId: string,
  placeApiKey: string,
  environment: TotalpassEnvironment,
): Promise<{ error?: string }> {
  if (!placeApiKey) return { error: 'Informe a place_api_key.' }

  const partnerApiKey = process.env.TOTALPASS_PARTNER_API_KEY
  if (!partnerApiKey) {
    return { error: 'Integração TotalPass não configurada no servidor (falta TOTALPASS_PARTNER_API_KEY).' }
  }

  // Token de roteamento do webhook (vira o `gym_id` e o segmento da URL):
  // gerado uma vez e preservado entre reconexões — trocá-lo invalidaria a
  // URL já registrada na TotalPass sem re-registrar a nova.
  const { data: existing } = await client
    .from('org_integrations')
    .select('gym_id')
    .eq('organization_id', orgId)
    .eq('partner', 'totalpass')
    .maybeSingle()
  const routingToken =
    (existing as { gym_id: string } | null)?.gym_id ?? crypto.randomBytes(24).toString('hex')

  const auth = await authenticateTotalpass({ environment, placeApiKey, partnerApiKey })
  if (!auth.ok) return { error: `Falha ao autenticar na TotalPass: ${auth.error}` }

  const webhookUrl = `${getSiteUrl()}/api/webhooks/totalpass/${routingToken}`
  const webhook = await createTotalpassWebhook({ environment, token: auth.token, webhookUrl })
  if (!webhook.ok) return { error: `Falha ao registrar o webhook na TotalPass: ${webhook.error}` }

  const { error } = await client.from('org_integrations').upsert(
    {
      organization_id: orgId,
      partner: 'totalpass',
      gym_id: routingToken,
      // A TotalPass não assina o webhook (sem HMAC, ao contrário da Wellhub) —
      // o próprio `gym_id`-como-token na URL já é a defesa. `webhook_secret`
      // só existe pra satisfazer a constraint NOT NULL herdada da Wellhub;
      // não é lido em nenhum lugar do fluxo TotalPass.
      webhook_secret: routingToken,
      api_key: placeApiKey,
      status: 'connected',
      connected_at: new Date().toISOString(),
      environment,
    },
    { onConflict: 'organization_id,partner' },
  )
  if (error) return { error: 'Não foi possível salvar a integração.' }

  return {}
}
