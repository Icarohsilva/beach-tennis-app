// Uma seção de Configurações por vez. Antes a página lia TODAS as chaves de system_settings e
// da organização para montar 11 blocos; agora cada seção lê só o que precisa.
//
// O guard de dono mora aqui E no layout: o layout do Next não é reexecutado a cada navegação
// entre rotas filhas, então confiar só nele deixaria uma seção aberta se alguém chegasse nela
// pela navegação do cliente.
import { createAdminClient, getCurrentOrgId, requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { DEFAULT_CHECKIN_TARGET } from '@/lib/checkin/orgCheckinTarget'
import { DEFAULT_CHECKIN_RADIUS_M } from '@/lib/checkin/selfCheckin'
import { RequestDeletionButton } from '@/features/account/RequestDeletionButton'
import type { SettingsSlug } from '@/lib/admin/settingsNav'
import { SystemSettingsForm } from './SystemSettingsForm'
import { GridAutoForm } from './GridAutoForm'
import { SelfCheckinForm } from './SelfCheckinForm'
import { VitrineForm } from './VitrineForm'
import { BrandingForm } from './BrandingForm'
import { RecessoForm } from './RecessoForm'
import { getUpcomingRecesses } from '@/features/aulas/recessQueries'
import { brtToday } from '@/lib/utils/gridSchedule'

function Heading({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h2 className="text-lg font-bold text-white">{title}</h2>
      <p className="mt-1 text-sm text-slate-400">{hint}</p>
    </div>
  )
}

async function settingsMap(orgId: string | null) {
  const { data: rows } = await createAdminClient()
    .from('system_settings')
    .select('key, value')
    .eq('organization_id', orgId)
  return new Map((rows ?? []).map((r: { key: string; value: string }) => [r.key, r.value]))
}

async function orgRow<T>(orgId: string | null, columns: string): Promise<Partial<T>> {
  const { data } = await createAdminClient().from('organizations').select(columns).eq('id', orgId).single()
  return ((data ?? {}) as unknown) as Partial<T>
}

export async function renderSection(slug: SettingsSlug) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  await requireOwner()
  const orgId = await getCurrentOrgId()

  switch (slug) {
    case 'creditos': {
      const map = await settingsMap(orgId)
      return (
        <div className="space-y-6">
          <Heading title="Créditos e cancelamento" hint="Validade do crédito, janela de cancelamento, cota e teto diário." />
          <SystemSettingsForm
            settings={{
              credit_expiry_days: Number(map.get('credit_expiry_days') ?? 30),
              cancellation_window_hours: Number(map.get('cancellation_window_hours') ?? 5),
              default_checkin_target: Number(map.get('default_checkin_target') ?? DEFAULT_CHECKIN_TARGET),
              quota_enforcement_enabled: map.get('quota_enforcement_enabled') === 'true',
              max_classes_per_day: Number(map.get('max_classes_per_day') ?? 2),
            }}
          />
        </div>
      )
    }
    case 'grade': {
      const map = await settingsMap(orgId)
      return (
        <div className="space-y-6">
          <Heading title="Geração automática da grade" hint="Gere a grade da próxima semana automaticamente, no dia e hora que escolher." />
          <GridAutoForm
            settings={{
              grid_auto_enabled: (map.get('grid_auto_enabled') ?? 'false') === 'true',
              grid_auto_day: Number(map.get('grid_auto_day') ?? 1),
              grid_auto_hour: Number(map.get('grid_auto_hour') ?? 6),
              // Marca d'água que o cron grava DEPOIS de gerar: sem ela "não rodou" e "rodou e
              // não criou nada" são indistinguíveis para o admin.
              grid_auto_last_run: map.get('grid_auto_last_run') ?? null,
            }}
          />
        </div>
      )
    }
    case 'recesso': {
      const today = brtToday(new Date())
      const recesses = orgId ? await getUpcomingRecesses(createAdminClient(), orgId, today) : []
      return (
        <div className="space-y-6">
          <Heading
            title="Recesso da arena"
            hint="Marque o período em que a arena fecha (férias coletivas). A grade não gera aula nesses dias e as aulas já geradas são canceladas com crédito devolvido."
          />
          <RecessoForm today={today} recesses={recesses} />
        </div>
      )
    }
    case 'presenca': {
      const org = await orgRow<{
        self_checkin_enabled: boolean
        latitude: number | string | null
        longitude: number | string | null
        checkin_radius_m: number | null
      }>(orgId, 'self_checkin_enabled, latitude, longitude, checkin_radius_m')
      const num = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v))
      return (
        <div className="space-y-6">
          <Heading
            title="Confirmação de presença pelo aluno"
            hint="O aluno confirma presença pelo app perto do horário da aula, e o app confere a localização dele com a da academia."
          />
          <SelfCheckinForm
            settings={{
              enabled: org.self_checkin_enabled ?? false,
              latitude: num(org.latitude),
              longitude: num(org.longitude),
              radiusM: org.checkin_radius_m ?? DEFAULT_CHECKIN_RADIUS_M,
            }}
          />
        </div>
      )
    }
    case 'personalizacao': {
      const org = await orgRow<{ name: string | null; brand_color: string | null; logo_url: string | null }>(
        orgId,
        'name, brand_color, logo_url',
      )
      return (
        <div className="space-y-6">
          <Heading title="Personalização" hint="Logo e cor da sua academia nas telas do app, painel e página pública." />
          <BrandingForm brandColor={org.brand_color ?? null} logoUrl={org.logo_url ?? null} orgName={org.name ?? 'Sua Academia'} />
        </div>
      )
    }
    case 'vitrine': {
      const o = await orgRow<{
        is_listed: boolean
        cep: string | null
        state: string | null
        city: string | null
        neighborhood: string | null
        address_line: string | null
        address_number: string | null
        no_number: boolean
        sports: string[] | null
        whatsapp: string | null
        instagram: string | null
      }>(orgId, 'is_listed, cep, state, city, neighborhood, address_line, address_number, no_number, sports, whatsapp, instagram')
      return (
        <div className="space-y-6">
          <Heading title="Vitrine pública" hint="Como sua arena aparece no diretório público para novos alunos." />
          <VitrineForm
            listing={{
              is_listed: o.is_listed ?? true,
              cep: o.cep ?? '',
              state: o.state ?? '',
              city: o.city ?? '',
              neighborhood: o.neighborhood ?? '',
              address_line: o.address_line ?? '',
              address_number: o.address_number ?? '',
              no_number: o.no_number ?? false,
              sports: o.sports ?? [],
              whatsapp: o.whatsapp ?? '',
              instagram: o.instagram ?? '',
            }}
          />
        </div>
      )
    }
    case 'conta':
      return (
        <div className="space-y-6">
          <Heading title="Zona de risco" hint="Solicitar exclusão encerra sua conta de dono. Nosso time entra em contato antes de processar." />
          <div className="rounded-xl border border-red-900/30 bg-surface-card p-4">
            <RequestDeletionButton />
          </div>
        </div>
      )
  }
}
