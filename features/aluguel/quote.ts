// features/aluguel/quote.ts
// A conta da reserva de quadra, feita SEMPRE no servidor: preço base pela disponibilidade
// (que é quem filtra espaço sem aluguel ligado e horário ocupado), desconto de aluno ou
// cupom (vale o maior), carteira e método de pagamento. A cotação da tela e a reserva saem
// desta mesma função; preço vindo do cliente nunca é usado.
//
// Sem 'use server' de propósito: tudo exportado de um arquivo 'use server' vira endpoint.
import { getActivePlan } from '@/lib/billing/planEligibility'
import { courtsAddonError } from '@/lib/billing/courtsAddonAccess'
import { getWalletBalance } from '@/features/wallet/walletQueries'
import { splitWithWallet } from '@/lib/wallet/wallet'
import { resolveDayUsePaymentMethod } from '@/lib/dayuse/paymentMethod'
import {
  bestDiscount,
  couponProblem,
  normalizeCouponCode,
  type DiscountOffer,
  type DiscountSource,
} from '@/lib/aluguel/pricing'
import { RENTAL_SLOT_TAKEN_MESSAGE } from '@/lib/aluguel/messages'
import { brtToday } from '@/lib/utils/gridSchedule'
import type { AdminClient } from '@/features/espacos/queries'
import type { RentalPaymentMethod } from '@/types'
import { getDayAvailability } from './availabilityQuery'
import { getRentalOrgSettings, type RentalOrgSettings } from './settingsQuery'
import { isArenaPublic } from './queries'

export interface RentalQuote {
  baseCents: number
  discountCents: number
  discountSource: DiscountSource | null
  discountLabel: string | null
  /** Cupom recusado (inválido, vencido, esgotado) ou que perdeu para o desconto de aluno. */
  couponNotice: string | null
  totalCents: number
  walletBalanceCents: number
  walletCents: number
  /** O que sai agora pelo gateway ou PIX; zero quando paga na arena ou nada a pagar. */
  payNowCents: number
  timing: 'on_booking' | 'on_site'
  method: RentalPaymentMethod
  needsPhone: boolean
}

export interface RentalQuoteInput {
  slug: string
  spaceId: string
  date: string
  start: string
  durationMin: number
  couponCode: string | null
  /** Ausente = usa o saldo (o interruptor da tela nasce ligado). */
  useWallet?: boolean
}

export const COUPON_LOGIN_NOTICE = 'Entre na sua conta para usar o cupom.'

export const COUPON_LOST_NOTICE =
  'Seu desconto de aluno é maior que o do cupom. Vale o maior, e o cupom não é usado.'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/

export interface OrgRef {
  id: string
  name: string
  slug: string
}

/** Academia pelo slug público. */
export async function resolveOrgBySlug(admin: AdminClient, slug: string): Promise<OrgRef | null> {
  if (typeof slug !== 'string' || !slug.trim()) return null
  const { data } = await admin.from('organizations').select('id, name, slug').eq('slug', slug).maybeSingle()
  return (data as OrgRef | null) ?? null
}

/** Academia liberada para aluguel, ou o erro a devolver. */
export async function resolveRentalOrg(admin: AdminClient, slug: string): Promise<OrgRef | { error: string }> {
  const org = await resolveOrgBySlug(admin, slug)
  if (!org) return { error: 'Arena não encontrada.' }
  // A mesma régua da página `/reservar/[slug]` (404 para arena não listada): as actions são
  // chamáveis direto, e arena fora da vitrine não pode ser cotada nem reservada por elas.
  if (!(await isArenaPublic(admin, org.id))) return { error: 'Arena não encontrada.' }
  const blocked = await courtsAddonError(org.id)
  if (blocked) return { error: blocked }
  return org
}

export function validDayInput(date: unknown, durationMin: unknown): boolean {
  return typeof date === 'string' && DATE_RE.test(date)
    && typeof durationMin === 'number' && Number.isInteger(durationMin) && durationMin > 0 && durationMin <= 1440
}

export interface PreparedRental {
  org: OrgRef
  space: { id: string; name: string; number: number }
  end: string
  quote: RentalQuote
  /** Cupom que de fato entra no RPC (só quando é ele o desconto vencedor). */
  couponId: string | null
  /** Cupom pedido e recusado: a reserva não segue com preço diferente do esperado. */
  couponError: string | null
  settings: RentalOrgSettings
  profile: { full_name: string | null; phone: string | null } | null
}

function discountLabel(source: DiscountSource | null, studentPct: number, couponCode: string | null): string | null {
  if (source === 'student') return `Desconto de aluno (${studentPct}%)`
  if (source === 'coupon') return `Cupom ${couponCode}`
  return null
}

/** Tudo que a cotação e a reserva precisam, calculado do banco. */
export async function prepareRental(
  admin: AdminClient,
  input: RentalQuoteInput,
  userId: string | null,
  now: Date = new Date(),
): Promise<PreparedRental | { error: string }> {
  const org = await resolveRentalOrg(admin, input.slug)
  if ('error' in org) return org
  if (!validDayInput(input.date, input.durationMin) || typeof input.start !== 'string' || !TIME_RE.test(input.start)) {
    return { error: 'Horário inválido. Escolha outro.' }
  }

  // A disponibilidade é a régua: espaço sem aluguel ligado, fora do horizonte, horário
  // passado ou ocupado não aparece nela (o RPC não confere rental_enabled).
  const options = await getDayAvailability(admin, org.id, {
    date: input.date, durationMin: input.durationMin, sport: null, now,
  })
  const option = options.find((o) => o.start === input.start)
  const offered = option?.spaces.find((s) => s.spaceId === input.spaceId)
  if (!option || !offered) return { error: RENTAL_SLOT_TAKEN_MESSAGE }

  const [{ data: spaceRow }, settings, profileRes] = await Promise.all([
    admin.from('spaces').select('id, name, number, rental_payment_timing')
      .eq('id', input.spaceId).eq('organization_id', org.id).maybeSingle(),
    getRentalOrgSettings(admin, org.id),
    userId
      ? admin.from('profiles').select('full_name, phone').eq('id', userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const space = spaceRow as { id: string; name: string; number: number; rental_payment_timing: 'on_booking' | 'on_site' } | null
  if (!space) return { error: RENTAL_SLOT_TAKEN_MESSAGE }
  const profile = (profileRes.data as PreparedRental['profile']) ?? null

  const baseCents = offered.priceCents

  // Desconto de aluno: só com plano ativo NESTA academia.
  let studentPct = 0
  if (userId && settings.studentDiscountPct > 0) {
    const plan = await getActivePlan(admin, userId, org.id)
    if (plan) studentPct = settings.studentDiscountPct
  }

  // Cupom: validade conferida aqui (o RPC só garante o uso atômico).
  let couponOffer: DiscountOffer | null = null
  let couponRowId: string | null = null
  let couponCode: string | null = null
  let couponError: string | null = null
  const rawCode = (input.couponCode ?? '').trim()
  if (rawCode && !userId) {
    // Sem login não consulta o cupom: a cotação é pública, e responder "vencido",
    // "esgotado" ou "inválido" a qualquer um permitiria descobrir os códigos da arena.
    couponError = COUPON_LOGIN_NOTICE
  } else if (rawCode) {
    const code = normalizeCouponCode(rawCode)
    if (!code) {
      couponError = 'Cupom inválido.'
    } else {
      const { data: c } = await admin.from('rental_coupons')
        .select('id, kind, value, valid_from, valid_until, max_uses, uses, is_active')
        .eq('organization_id', org.id).eq('code', code).maybeSingle()
      const row = c as {
        id: string; kind: 'percent' | 'fixed'; value: number; valid_from: string | null
        valid_until: string | null; max_uses: number | null; uses: number; is_active: boolean
      } | null
      if (!row) couponError = 'Cupom inválido.'
      else {
        couponError = couponProblem(row, brtToday(now))
        if (!couponError) {
          couponOffer = { kind: row.kind, value: row.value }
          couponRowId = row.id
          couponCode = code
        }
      }
    }
  }

  const best = bestDiscount({ baseCents, studentPct, coupon: couponOffer, admin: null })
  const couponWins = best.source === 'coupon'
  const couponNotice = couponError ?? (couponOffer && !couponWins ? COUPON_LOST_NOTICE : null)
  const totalCents = baseCents - best.cents

  // Crédito de aula não paga quadra: só o saldo em dinheiro da carteira.
  const walletBalanceCents = userId ? await getWalletBalance(admin, org.id, userId) : 0
  const split = splitWithWallet(totalCents, input.useWallet !== false ? walletBalanceCents : 0)

  const method = resolveDayUsePaymentMethod({
    gatewayCents: split.gatewayCents,
    walletCents: split.walletCents,
    hasMpToken: Boolean(settings.mpToken),
    hasPixKey: Boolean(settings.pixKey),
    timing: space.rental_payment_timing,
  }) as RentalPaymentMethod
  const online = method === 'mercadopago' || method === 'pix_manual'
  const timing = method === 'on_site' ? 'on_site' : online ? 'on_booking' : space.rental_payment_timing

  return {
    org,
    space: { id: space.id, name: space.name, number: space.number },
    end: option.end,
    couponId: couponWins ? couponRowId : null,
    couponError,
    settings,
    profile,
    quote: {
      baseCents,
      discountCents: best.cents,
      discountSource: best.source,
      discountLabel: discountLabel(best.source, studentPct, couponCode),
      couponNotice,
      totalCents,
      walletBalanceCents,
      walletCents: split.walletCents,
      payNowCents: online ? split.gatewayCents : 0,
      timing,
      method,
      needsPhone: userId ? !profile?.phone?.trim() : false,
    },
  }
}
