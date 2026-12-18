'use server'
// features/checkin/actions.ts

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient, getActiveOrgId } from '@/lib/supabase/server'
import type { CheckinPartner } from '@/types'
import { getValidator } from '@/lib/checkin/validator'
import { computeProgress, type CheckinProgress } from '@/lib/checkin/progress'
import { getMonthWindow } from '@/lib/utils/monthWindow'
import { countDistinctCheckinDays } from '@/lib/checkin/monthlyProgress'
import { recordResolvedCheckin } from '@/lib/checkin/ingest'
import { getOrgDefaultCheckinTarget } from '@/lib/checkin/orgCheckinTarget'
import { partnerLinkPatch } from '@/lib/checkin/partnerLink'
import { hasActiveSubscriptionPlan } from '@/lib/billing/planEligibility'
import { normalizePartnerId } from '@/lib/checkin/partnerId'
import { connectTotalpassIntegration } from './totalpassConnect'

// "Hoje" (YYYY-MM-DD) no fuso de Brasília, independente do fuso do servidor
// (Vercel roda em UTC — sem isso, o dia vira o seguinte depois das 21h BRT).
// Definido aqui (em vez de importado de lib/utils/sessionTime) para não depender
// de um export ainda não disponível nesse módulo compartilhado.
function todayInBrt(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

async function requireAdmin(): Promise<{ ok: boolean; orgId: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, orgId: '' }
  const orgId = await getActiveOrgId()
  if (!orgId) return { ok: false, orgId: '' }
  // Papel é por-academia: vem da membership da academia ativa.
  const adminClient = createAdminClient()
  const { data: membership } = await adminClient
    .from('memberships')
    .select('role')
    .eq('user_id', user.id)
    .eq('organization_id', orgId)
    .single()
  return { ok: membership?.role === 'admin', orgId }
}

/**
 * Define os eixos do aluno de forma independente:
 * - billing: 'subscriber' (mensalista) | 'per_class' (avulso) — eixo cobrança.
 * - partner: null | 'wellhub' | 'totalpass' (+ id + meta) — eixo parceiro.
 * Passar só um dos campos mexe só naquele eixo (não zera o outro).
 * (Vincular plano/créditos do mensalista continua em adminSubscribeStudentToPlan.)
 */
export async function setStudentType(
  studentId: string,
  input: {
    billing?: 'subscriber' | 'per_class'
    partner?:
      | { type: null }
      | { type: CheckinPartner; partnerId: string; monthlyTarget: number }
  },
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const patch: Record<string, unknown> = {}

  if (input.billing) {
    patch.payment_type = input.billing
  }

  if (input.partner) {
    if (input.partner.type === null) {
      // Desvincula o parceiro; zera a meta. Mantém os IDs (histórico) e a cobrança.
      patch.partner = null
      patch.monthly_checkin_target = 0
      patch.pending_partner = null
    } else {
      if (!Number.isInteger(input.partner.monthlyTarget) || input.partner.monthlyTarget < 0) {
        return { error: 'Meta mensal inválida.' }
      }
      const idColumn = input.partner.type === 'wellhub' ? 'wellhub_id' : 'totalpass_id'
      patch.partner = input.partner.type
      // normalizePartnerId (não .trim()): o ID copiado do portal vem com espaços
      // INTERNOS, que o .trim() não remove — e aí o webhook nunca casa o aluno.
      patch[idColumn] = normalizePartnerId(input.partner.partnerId, input.partner.type)
      patch.monthly_checkin_target = input.partner.monthlyTarget
      patch.pending_partner = null
    }
  }

  if (Object.keys(patch).length === 0) return {}

  const adminClient = createAdminClient()
  // Eixos são por-academia: fonte é a membership da academia ativa.
  const { error } = await adminClient
    .from('memberships')
    .update(patch)
    .eq('user_id', studentId)
    .eq('organization_id', orgId)
  if (error) return { error: 'Erro ao definir tipo do aluno.' }

  revalidatePath(`/admin/alunos/${studentId}`)
  return {}
}

/**
 * Registra um check-in do aluno no parceiro. Valida via getValidator (manual
 * por ora). Se a data cair numa aula fixa do aluno com reserva confirmada,
 * também marca presença. Idempotente por external_ref. Retorna o progresso do mês.
 */
export async function recordCheckin(
  studentId: string,
  partner: CheckinPartner,
  opts?: { date?: string; code?: string; createdBy?: string },
): Promise<{ error?: string; progress?: CheckinProgress; linkedSessionId?: string | null }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const adminClient = createAdminClient()
  const date = opts?.date ?? todayInBrt()

  // Vínculo ao parceiro é por-academia: vem da membership da academia ativa.
  const { data: profile } = await adminClient
    .from('memberships')
    .select('partner, wellhub_id, totalpass_id, monthly_checkin_target')
    .eq('user_id', studentId)
    .eq('organization_id', orgId)
    .single()

  if (!profile) return { error: 'Aluno não encontrado.' }
  if (profile.partner !== partner) {
    return { error: 'Aluno não está vinculado a este parceiro.' }
  }

  const partnerMemberId = (partner === 'wellhub' ? profile.wellhub_id : profile.totalpass_id) as
    | string
    | null

  // Validação (manual por ora)
  const result = await getValidator(partner).validate({
    partner,
    studentId,
    partnerMemberId,
    code: opts?.code,
  })
  if (!result.valid) return { error: result.error ?? 'Check-in inválido.' }

  // Idempotência + inserção + presença ficam no núcleo compartilhado (lib/checkin/ingest).
  const { linkedSessionId } = await recordResolvedCheckin(adminClient, {
    orgId,
    studentId,
    partner,
    date,
    checkinAt: new Date().toISOString(),
    externalRef: result.externalRef ?? null,
    validation: result.validation,
    createdBy: opts?.createdBy ?? null,
  })

  revalidatePath(`/admin/alunos/${studentId}`)
  return {
    progress: await monthlyProgress(adminClient, studentId, orgId, profile.monthly_checkin_target),
    linkedSessionId,
  }
}

/** Recusa a solicitação de parceiro autodeclarada: limpa pending_partner. */
export async function clearPendingPartner(studentId: string): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const adminClient = createAdminClient()
  // pending_partner é por-academia: fonte é a membership da academia ativa.
  const { error } = await adminClient
    .from('memberships')
    .update({ pending_partner: null })
    .eq('user_id', studentId)
    .eq('organization_id', orgId)

  if (error) return { error: 'Erro ao recusar solicitação.' }

  revalidatePath(`/admin/alunos/${studentId}`)
  return {}
}

/**
 * Autoatendimento: o próprio aluno define seu vínculo de parceiro (Wellhub/TotalPass)
 * na academia ativa. Vale na hora. Mensalista ativo também pode informar o código,
 * mas só para REGISTRAR os check-ins: o `partner` dele não muda (partnerLinkPatch),
 * senão passaria a ser cobrado por check-in perdido além do plano. NÃO mexe em
 * monthly_checkin_target (a meta segue com o professor).
 */
export async function selfSetPartnerId(
  partner: CheckinPartner,
  partnerId: string,
): Promise<{ error?: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado.' }

  const orgId = await getActiveOrgId()
  if (!orgId) return { error: 'Academia ativa não encontrada.' }

  if (partner !== 'wellhub' && partner !== 'totalpass') {
    return { error: 'Parceiro inválido.' }
  }
  // normalizePartnerId (não .trim()): ver setStudentType — espaços internos quebram o match.
  const normalizedId = normalizePartnerId(partnerId, partner)
  if (!normalizedId) return { error: 'Informe o seu ID do parceiro.' }

  const adminClient = createAdminClient()

  // Mensalista só registra os check-ins (ver partnerLinkPatch): o código é gravado,
  // mas ele segue entrando pelo plano e nunca gera pendência de check-in.
  const isSubscriber = await hasActiveSubscriptionPlan(adminClient, user.id, orgId)

  const { error } = await adminClient
    .from('memberships')
    .update(partnerLinkPatch({ partner, memberId: normalizedId, isSubscriber }))
    .eq('user_id', user.id)
    .eq('organization_id', orgId)

  if (error) return { error: 'Erro ao salvar o vínculo de parceiro.' }

  revalidatePath('/perfil', 'layout')
  return {}
}

/**
 * Conecta/atualiza a integração do parceiro na academia ativa. Admin-only.
 * `apiKey`/`environment` só se aplicam ao Wellhub (validate). apiKey vazio preserva
 * o valor já salvo (o form nunca recebe o segredo de volta, então "vazio" = "não mexer").
 */
export async function connectIntegration(
  partner: CheckinPartner,
  input: { gymId?: string; webhookSecret?: string; apiKey?: string; environment?: string },
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const environment = input.environment === 'sandbox' ? 'sandbox' : 'production'

  // TotalPass: a academia só informa a place_api_key; gym_id/webhook_secret
  // são gerados por nós e a conexão exige rede (auth + criar webhook) — ver
  // totalpassConnect.ts.
  if (partner === 'totalpass') {
    const adminClient = createAdminClient()
    const result = await connectTotalpassIntegration(
      adminClient,
      orgId,
      input.apiKey?.trim() ?? '',
      environment,
    )
    if (result.error) return result
    revalidatePath('/admin/integracoes')
    return {}
  }

  const gymId = input.gymId?.trim() ?? ''
  const webhookSecret = input.webhookSecret?.trim() ?? ''
  if (!gymId || !webhookSecret) return { error: 'Informe o gym_id e o webhook secret.' }

  const apiKey = input.apiKey?.trim() ?? ''

  const adminClient = createAdminClient()
  const { error } = await adminClient
    .from('org_integrations')
    .upsert(
      {
        organization_id: orgId,
        partner,
        gym_id: gymId,
        webhook_secret: webhookSecret,
        status: 'connected',
        connected_at: new Date().toISOString(),
        environment,
        // Só sobrescreve a api_key quando o admin digitou uma nova (evita apagar a existente).
        ...(apiKey ? { api_key: apiKey } : {}),
      },
      { onConflict: 'organization_id,partner' },
    )
  if (error) return { error: 'Não foi possível salvar a integração.' }

  revalidatePath('/admin/integracoes')
  return {}
}

/** Marca a integração como desconectada (mantém o registro). Admin-only. */
export async function disconnectIntegration(
  partner: CheckinPartner,
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const adminClient = createAdminClient()
  const { error } = await adminClient
    .from('org_integrations')
    .update({ status: 'disconnected' })
    .eq('organization_id', orgId)
    .eq('partner', partner)
  if (error) return { error: 'Não foi possível desconectar.' }

  revalidatePath('/admin/integracoes')
  return {}
}

/** Vincula um check-in pendente a um aluno: grava o check-in real e marca resolvido. */
export async function resolvePendingCheckin(
  pendingId: string,
  studentId: string,
): Promise<{ error?: string }> {
  const { ok, orgId } = await requireAdmin()
  if (!ok) return { error: 'Sem permissão de administrador.' }

  const adminClient = createAdminClient()
  const { data: pending } = await adminClient
    .from('pending_checkins')
    .select(
      'id, partner, partner_member_id, checkin_date, external_ref, resolved, partner_validated, created_at',
    )
    .eq('id', pendingId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!pending || pending.resolved) return { error: 'Pendência não encontrada.' }

  const partner = pending.partner as CheckinPartner

  // Garante que o aluno pertence à academia ativa.
  const { data: membership } = await adminClient
    .from('memberships')
    .select('user_id, monthly_checkin_target')
    .eq('user_id', studentId)
    .eq('organization_id', orgId)
    .maybeSingle()
  if (!membership) return { error: 'Aluno não encontrado nesta academia.' }

  // Vincula o aluno ao parceiro: tipo + o ID que gerou o check-in. Sem isso, o
  // check-in ficaria "solto" (não aparece na aba do parceiro) e o próximo evento
  // do mesmo ID cairia em pendentes de novo. Meta zerada assume o padrão da academia.
  const memberId = normalizePartnerId(pending.partner_member_id as string | null, partner)
  // Mensalista: só o código (partnerLinkPatch); virar aluno de parceiro o cobraria duas vezes.
  const isSubscriber = await hasActiveSubscriptionPlan(adminClient, studentId, orgId)
  const patch = partnerLinkPatch({ partner, memberId, isSubscriber })
  if (!isSubscriber && !membership.monthly_checkin_target) {
    patch.monthly_checkin_target = await getOrgDefaultCheckinTarget(adminClient, orgId)
  }
  await adminClient
    .from('memberships')
    .update(patch)
    .eq('user_id', studentId)
    .eq('organization_id', orgId)

  await recordResolvedCheckin(adminClient, {
    orgId,
    studentId,
    partner,
    date: pending.checkin_date as string,
    // Não temos o instante exato do evento original (só a data) — created_at é
    // quando o check-in entrou na fila de pendentes, a melhor aproximação do
    // instante real disponível para casar a sessão na janela de ±1h.
    checkinAt: pending.created_at as string,
    externalRef: (pending.external_ref as string | null) ?? null,
    validation: partner,
  })

  // O check-in pendente já pode ter sido validado no momento em que chegou (ver
  // ingest.ts). Herda o status pro check-in recém-criado para não mostrar "não
  // validado" em algo que já foi confirmado — e não revalida (evitaria o erro
  // "already validated" do endpoint da Wellhub).
  if (pending.partner_validated && pending.external_ref) {
    await adminClient
      .from('checkins')
      .update({ partner_validated: true })
      .eq('organization_id', orgId)
      .eq('partner', partner)
      .eq('external_ref', pending.external_ref as string)
  }

  await adminClient.from('pending_checkins').update({ resolved: true }).eq('id', pendingId)

  revalidatePath('/admin/integracoes')
  revalidatePath('/admin/wellhub')
  revalidatePath(`/admin/alunos/${studentId}`)
  return {}
}

/**
 * Progresso da meta mensal, contando DIAS distintos com check-in — não linhas
 * (spec 2026-07-29-checkin-diario-unico). Duas aulas no mesmo dia somam 1.
 */
async function monthlyProgress(
  adminClient: ReturnType<typeof createAdminClient>,
  studentId: string,
  orgId: string,
  target: number,
): Promise<CheckinProgress> {
  const done = await countDistinctCheckinDays(
    adminClient,
    studentId,
    orgId,
    getMonthWindow(new Date()),
  )
  return computeProgress(target, done)
}
