'use server'
// features/aluguel/adminActions.ts
// Configuração do aluguel de quadra: preços, durações, pagamento, desconto de aluno e
// cupons. Só dono/co-dono (o professor vê a agenda, mas não mexe em aluguel) e só com o
// adicional de quadras ligado. Só as actions são exportadas: em arquivo 'use server' tudo
// que se exporta vira endpoint público.
import { revalidatePath } from 'next/cache'
import { createAdminClient, getStaffContext } from '@/lib/supabase/server'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { normalizeCouponCode, validatePriceBands, type PriceBand } from '@/lib/aluguel/pricing'

const OWNER_ONLY = 'Só o dono pode mexer no aluguel.'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

type Guard = { orgId: string } | { error: string }

/** Dono + adicional ligado. A ordem importa pouco; as duas recusas são mensagens finais. */
async function guard(): Promise<Guard> {
  const ctx = await getStaffContext()
  if (!ctx?.isOwner) return { error: OWNER_ONLY }
  const blocked = await courtsAddonError(ctx.organizationId)
  if (blocked) return { error: blocked }
  return { orgId: ctx.organizationId }
}

function refresh() {
  revalidatePath('/admin/aluguel')
  revalidatePath('/admin/aluguel/precos')
  revalidatePath('/admin/aluguel/cupons')
  revalidatePath('/admin/agenda')
}

export async function updateSpaceRentalSettings(
  spaceId: string,
  i: { enabled: boolean; durations: number[]; stepMinutes: 30 | 60; paymentTiming: 'on_booking' | 'on_site' },
): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const durations = Array.from(new Set(i.durations ?? [])).sort((a, b) => a - b)
  if (durations.length === 0) return { error: 'Escolha pelo menos uma duração.' }
  if (durations.some((d) => !Number.isInteger(d) || d < 30 || d > 480 || d % 30 !== 0)) {
    return { error: 'Duração inválida.' }
  }
  if (i.stepMinutes !== 30 && i.stepMinutes !== 60) return { error: 'Passo inválido.' }
  if (i.paymentTiming !== 'on_booking' && i.paymentTiming !== 'on_site') return { error: 'Forma de pagamento inválida.' }

  const admin = createAdminClient()
  const { data: space } = await admin
    .from('spaces')
    .select('id, kind')
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
    .maybeSingle()
  if (!space) return { error: 'Espaço não encontrado.' }
  if (i.enabled) {
    if (space.kind !== 'court') return { error: 'Só quadra pode ser alugada.' }
    const { count } = await admin
      .from('space_prices')
      .select('id', { count: 'exact', head: true })
      .eq('space_id', spaceId)
    if (!count) return { error: 'Cadastre o preço antes de abrir para reserva.' }
  }

  const { error } = await admin
    .from('spaces')
    .update({
      rental_enabled: i.enabled,
      rental_durations: durations,
      rental_step_minutes: i.stepMinutes,
      rental_payment_timing: i.paymentTiming,
    })
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  refresh()
  return {}
}

export async function saveSpacePrices(spaceId: string, bands: PriceBand[]): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const valid = validatePriceBands(bands ?? [])
  if (!valid.ok) return { error: valid.error }

  const admin = createAdminClient()
  const { data: space } = await admin
    .from('spaces')
    .select('id, kind, rental_enabled')
    .eq('id', spaceId)
    .eq('organization_id', g.orgId)
    .maybeSingle()
  if (!space) return { error: 'Espaço não encontrado.' }
  if (space.kind !== 'court') return { error: 'Só quadra tem preço de aluguel.' }
  // Aluguel aberto sem faixa nenhuma venderia horário sem preço: apagar tudo exige fechar antes.
  if (space.rental_enabled && bands.length === 0) {
    return { error: 'Feche o aluguel deste espaço antes de apagar todas as faixas.' }
  }

  const rows = bands.map((b) => ({
    day_of_week: b.dayOfWeek,
    start_time: b.start,
    end_time: b.end,
    price_per_hour_cents: b.pricePerHourCents,
  }))
  const { error } = await admin.rpc('replace_space_prices', { p_org: g.orgId, p_space: spaceId, p_rows: rows })
  if (error) {
    if (error.message?.includes('PRICE_OVERLAP')) return { error: 'Faixas de preço se sobrepõem no mesmo dia.' }
    return { error: 'Não foi possível salvar os preços. Tente de novo.' }
  }
  refresh()
  return {}
}

export async function updateRentalOrgSettings(i: {
  studentDiscountPct: number
  horizonDays: number
}): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }
  if (!Number.isInteger(i.studentDiscountPct) || i.studentDiscountPct < 0 || i.studentDiscountPct > 100) {
    return { error: 'O desconto de aluno vai de 0 a 100%.' }
  }
  if (!Number.isInteger(i.horizonDays) || i.horizonDays < 1 || i.horizonDays > 120) {
    return { error: 'O horizonte de reserva vai de 1 a 120 dias.' }
  }
  const { error } = await createAdminClient()
    .from('system_settings')
    .upsert(
      [
        { organization_id: g.orgId, key: 'court_rental_student_discount_pct', value: String(i.studentDiscountPct) },
        { organization_id: g.orgId, key: 'court_rental_horizon_days', value: String(i.horizonDays) },
      ],
      { onConflict: 'organization_id,key' },
    )
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  refresh()
  return {}
}

export async function createRentalCoupon(i: {
  code: string
  kind: 'percent' | 'fixed'
  value: number
  validFrom: string | null
  validUntil: string | null
  maxUses: number | null
}): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }

  const code = normalizeCouponCode(i.code ?? '')
  if (!code) return { error: 'Use de 3 a 20 letras ou números, sem espaço.' }
  if (i.kind !== 'percent' && i.kind !== 'fixed') return { error: 'Tipo de desconto inválido.' }
  if (!Number.isInteger(i.value) || i.value < 1) return { error: 'Informe o valor do desconto.' }
  if (i.kind === 'percent' && i.value > 100) return { error: 'Desconto em % vai de 1 a 100.' }
  if (i.validFrom && !DATE_RE.test(i.validFrom)) return { error: 'Data inicial inválida.' }
  if (i.validUntil && !DATE_RE.test(i.validUntil)) return { error: 'Data final inválida.' }
  if (i.validFrom && i.validUntil && i.validUntil < i.validFrom) {
    return { error: 'A validade termina antes de começar.' }
  }
  if (i.maxUses !== null && (!Number.isInteger(i.maxUses) || i.maxUses < 1)) {
    return { error: 'O limite de usos deve ser 1 ou mais.' }
  }

  const { error } = await createAdminClient().from('rental_coupons').insert({
    organization_id: g.orgId,
    code,
    kind: i.kind,
    value: i.value,
    valid_from: i.validFrom || null,
    valid_until: i.validUntil || null,
    max_uses: i.maxUses,
  })
  if (error) {
    if (error.code === '23505') return { error: 'Já existe um cupom com esse código.' }
    return { error: 'Não foi possível criar o cupom. Tente de novo.' }
  }
  refresh()
  return {}
}

export async function setRentalCouponActive(couponId: string, active: boolean): Promise<{ error?: string }> {
  const g = await guard()
  if ('error' in g) return { error: g.error }
  const { data, error } = await createAdminClient()
    .from('rental_coupons')
    .update({ is_active: !!active })
    .eq('id', couponId)
    .eq('organization_id', g.orgId)
    .select('id')
  if (error) return { error: 'Não foi possível salvar. Tente de novo.' }
  if (!data || data.length === 0) return { error: 'Cupom não encontrado.' }
  refresh()
  return {}
}
