'use server'
// features/aluguel/bookActions.ts
// Reserva de quadra pelo jogador. Só as quatro actions abaixo são exportadas: tudo que um
// arquivo 'use server' exporta vira endpoint público. A conta mora em ./quote.ts.
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { mpCreatePreference } from '@/lib/billing/mpClient'
import { computeMarketplaceFee } from '@/lib/billing/fees'
import { getConnectedMpToken } from '@/lib/billing/gatewayAccounts'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { parseWhatsApp } from '@/lib/utils/phone'
import { holdUntilIso } from '@/lib/dayuse/paymentMethod'
import { rentalErrorMessage } from '@/lib/aluguel/messages'
import type { StartOption } from './availabilityQuery'
import { getDayAvailability } from './availabilityQuery'
import {
  prepareRental,
  resolveRentalOrg,
  validDayInput,
  type RentalQuote,
} from './quote'

type Admin = ReturnType<typeof createAdminClient>

/** Horários livres do dia. Pública: a vitrine mostra antes do login. */
export async function getAvailabilityAction(i: {
  slug: string
  date: string
  durationMin: number
  sport: string | null
}): Promise<{ options: StartOption[] } | { error: string }> {
  const admin = createAdminClient()
  const org = await resolveRentalOrg(admin, i.slug)
  if ('error' in org) return org
  if (!validDayInput(i.date, i.durationMin)) return { error: 'Data ou duração inválida.' }
  const sport = typeof i.sport === 'string' && i.sport.trim() ? i.sport : null
  const options = await getDayAvailability(admin, org.id, { date: i.date, durationMin: i.durationMin, sport })
  return { options }
}

/** Cotação da tela. Funciona sem login (sem carteira nem desconto de aluno). */
export async function quoteRental(i: {
  slug: string
  spaceId: string
  date: string
  start: string
  durationMin: number
  couponCode: string | null
  useWallet?: boolean
}): Promise<RentalQuote | { error: string }> {
  const admin = createAdminClient()
  const user = await getAuthUser()
  const prepared = await prepareRental(admin, i, user?.id ?? null)
  if ('error' in prepared) return prepared
  return prepared.quote
}

const isDeadlock = (e: { code?: string; message?: string }) =>
  e.code === '40P01' || /deadlock detected/i.test(e.message ?? '')

/**
 * Reserva derrubada logo depois de nascer (o registro da cobrança falhou): o prazo vence
 * agora e a varredura do próprio espaço devolve cupom e carteira, no mesmo caminho de um
 * hold vencido.
 */
async function abandonHeldRental(admin: Admin, rentalId: string, spaceId: string): Promise<boolean> {
  const { error: upErr } = await admin.from('rentals')
    .update({ hold_until: new Date(Date.now() - 1000).toISOString() })
    .eq('id', rentalId).eq('status', 'holding')
  if (upErr) {
    console.error('[aluguel] não foi possível vencer o hold abandonado', { rentalId, spaceId, error: upErr.message })
    return false
  }
  const { error: expErr } = await admin.rpc('expire_rental_holds', { p_space: spaceId })
  if (expErr) {
    // O hold já está vencido: deixa de ocupar e o cron devolve cupom e carteira depois.
    console.error('[aluguel] expire_rental_holds falhou ao abandonar hold', { rentalId, spaceId, error: expErr.message })
  }
  return true
}

async function ownerIds(admin: Admin, orgId: string): Promise<string[]> {
  const [{ data: org }, { data: coOwners }] = await Promise.all([
    admin.from('organizations').select('owner_id').eq('id', orgId).maybeSingle(),
    admin.from('memberships').select('user_id')
      .eq('organization_id', orgId).eq('is_co_owner', true).is('archived_at', null),
  ])
  const ids = new Set<string>()
  const owner = (org as { owner_id?: string | null } | null)?.owner_id
  if (owner) ids.add(owner)
  for (const m of (coOwners ?? []) as { user_id: string }[]) ids.add(m.user_id)
  return Array.from(ids)
}

function brDate(date: string): string {
  const [, m, d] = date.split('-')
  return `${d}/${m}`
}

function chargeTitle(spaceName: string, date: string, start: string): string {
  return `Aluguel de quadra — ${spaceName} — ${brDate(date)} às ${start.slice(0, 5)}`
}

async function feePctOf(admin: Admin, orgId: string): Promise<number> {
  const { data } = await admin.from('organizations').select('platform_fee_pct').eq('id', orgId).maybeSingle()
  return Number((data as { platform_fee_pct?: number } | null)?.platform_fee_pct ?? 0)
}

async function createCheckout(i: {
  token: string
  paymentId: string
  amount: number
  feePct: number
  orgId: string
  slug: string
  rentalId: string
  title: string
}): Promise<string> {
  const back = `${getSiteUrl()}/reservar/${i.slug}/r/${i.rentalId}`
  const pref = await mpCreatePreference(i.token, {
    items: [{ title: i.title, quantity: 1, unit_price: i.amount, currency_id: 'BRL' }],
    external_reference: i.paymentId,
    notification_url: `${getSiteUrl()}/api/webhooks/mercadopago?org=${i.orgId}`,
    back_urls: { success: back, pending: back, failure: back },
    marketplace_fee: computeMarketplaceFee(i.amount, i.feePct),
  })
  return pref.init_point
}

export async function bookRental(i: {
  slug: string
  spaceId: string
  date: string
  start: string
  durationMin: number
  couponCode: string | null
  /** Ausente = usa o saldo, o mesmo default da cotação. */
  useWallet?: boolean
  phone: string | null
  refundPixKey: string | null
}): Promise<{ rentalId: string; checkoutUrl: string | null } | { error: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Entre na sua conta para reservar.' }

  const admin = createAdminClient()
  // Preço, desconto e método recalculados aqui; nada do que a tela mostrou é aceito cru.
  const prepared = await prepareRental(admin, { ...i, useWallet: i.useWallet !== false }, user.id)
  if ('error' in prepared) return prepared
  if (prepared.couponError) return { error: prepared.couponError }
  const { org, space, end, quote, couponId, settings } = prepared

  // WhatsApp: é por ele que a arena fala com quem alugou.
  let phone = prepared.profile?.phone?.trim() || null
  if (!phone) {
    const parsed = parseWhatsApp(i.phone ?? '')
    if (!parsed.ok) return { error: 'Informe um WhatsApp com DDD.' }
    const { error: phoneErr } = await admin.from('profiles').update({ phone: parsed.formatted }).eq('id', user.id)
    if (phoneErr) return { error: 'Não foi possível salvar seu WhatsApp. Tente novamente.' }
    phone = parsed.formatted
  }

  const method = quote.method
  const online = method === 'mercadopago' || method === 'pix_manual'
  const args = {
    p_org: org.id,
    p_space: space.id,
    p_date: i.date,
    p_start: i.start,
    p_end: end,
    p_origin: 'online',
    p_status: online ? 'holding' : 'confirmed',
    p_booker: user.id,
    // Nunca o e-mail: o nome aparece na agenda e na lista da arena.
    p_customer_name: prepared.profile?.full_name?.trim() || 'Cliente',
    p_customer_phone: phone,
    p_base_cents: quote.baseCents,
    p_discount_cents: quote.discountCents,
    p_discount_source: quote.discountSource,
    p_discount_reason: null,
    p_coupon: couponId,
    p_wallet_cents: quote.walletCents,
    p_payment_method: method,
    p_payment_status: method === 'free' ? 'not_required' : method === 'wallet' ? 'paid' : 'pending',
    p_paid_method: method === 'wallet' ? 'carteira' : null,
    p_hold_until: online ? holdUntilIso(method) : null,
    p_created_by: user.id,
  }

  // Deadlock (cupom e carteira cruzando entre duas reservas) aborta a transação inteira:
  // uma nova tentativa é segura e quase sempre passa.
  let res = await admin.rpc('book_rental_atomic', args)
  if (res.error && isDeadlock(res.error)) res = await admin.rpc('book_rental_atomic', args)
  if (res.error || !res.data) return { error: rentalErrorMessage(res.error?.message ?? '') }
  const rentalId = res.data as string

  if (online && i.refundPixKey?.trim()) {
    // Best-effort: a chave também pode ser informada depois, na página da reserva.
    await admin.from('rentals').update({ refund_pix_key: i.refundPixKey.trim().slice(0, 140) }).eq('id', rentalId)
  }

  // O que sobra para pagar fora da carteira; `payments.amount` é em reais.
  const gatewayCents = quote.totalCents - quote.walletCents
  const amount = gatewayCents / 100
  let checkoutUrl: string | null = null

  if (method === 'on_site' || online) {
    const { data: payment, error: payErr } = await admin.from('payments').insert({
      organization_id: org.id,
      student_id: user.id,
      subscription_id: null,
      session_id: null,
      amount,
      currency: 'BRL',
      status: 'pending',
      type: 'court_rental',
      gateway: method,
      gateway_payment_id: null,
      rental_id: rentalId,
    }).select('id').single()

    if (payErr || !payment) {
      if (method === 'on_site') {
        // A reserva vale: quem joga paga na arena, e a dona dá baixa pelo próprio aluguel.
        console.error('[aluguel] payments on_site falhou', { rentalId, error: payErr?.message })
      } else {
        // Abandonar falhando ou não, a reserva NÃO pode sair como sucesso sem cobrança: o hold
        // que sobrar vence no prazo e a varredura devolve cupom e carteira.
        await abandonHeldRental(admin, rentalId, space.id)
        return { error: 'Erro ao iniciar o pagamento. Tente novamente.' }
      }
    } else if (method === 'mercadopago' && settings.mpToken) {
      try {
        checkoutUrl = await createCheckout({
          token: settings.mpToken,
          paymentId: (payment as { id: string }).id,
          amount,
          feePct: settings.feePct,
          orgId: org.id,
          slug: org.slug,
          rentalId,
          title: chargeTitle(space.name, i.date, i.start),
        })
      } catch (e) {
        // O horário segue seguro até o prazo; a página da reserva oferece "Pagar"
        // (resumeRentalCheckout) com o MESMO payments.id.
        console.error('[aluguel] preferência do MP falhou', { rentalId, error: String(e) })
      }
    }
  }

  try {
    const recipients = (await ownerIds(admin, org.id)).map((userId) => ({ userId }))
    await notifyUsers(admin, {
      orgId: org.id,
      recipients,
      type: 'rental_booked',
      title: 'Nova reserva de quadra',
      body: `${args.p_customer_name} reservou ${space.name} em ${brDate(i.date)}, das ${i.start} às ${end}.`,
      channels: ['inapp', 'push'],
    })
  } catch (e) {
    console.error('[aluguel] aviso à dona falhou', { rentalId, error: String(e) })
  }

  revalidatePath(`/reservar/${org.slug}`)
  revalidatePath('/admin/aluguel')
  revalidatePath('/admin/agenda')
  return { rentalId, checkoutUrl }
}

/** Nova preferência do Mercado Pago para quem fechou o checkout antes de pagar. */
export async function resumeRentalCheckout(rentalId: string): Promise<{ checkoutUrl: string } | { error: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Entre na sua conta para pagar.' }
  if (typeof rentalId !== 'string' || !rentalId) return { error: 'Reserva não encontrada.' }

  const admin = createAdminClient()
  const { data } = await admin.from('rentals')
    .select('id, organization_id, booker_id, status, payment_method, hold_until, date, start_time, space_id')
    .eq('id', rentalId).maybeSingle()
  const rental = data as {
    id: string; organization_id: string; booker_id: string | null; status: string
    payment_method: string; hold_until: string | null; date: string; start_time: string; space_id: string
  } | null
  if (!rental || rental.booker_id !== user.id) return { error: 'Reserva não encontrada.' }
  if (rental.status !== 'holding' || rental.payment_method !== 'mercadopago') {
    return { error: 'Esta reserva não está aguardando pagamento online.' }
  }
  if (!rental.hold_until || new Date(rental.hold_until).getTime() <= Date.now()) {
    return { error: 'O prazo para pagar esta reserva acabou. Faça uma nova reserva.' }
  }

  const { data: pay } = await admin.from('payments')
    .select('id, amount')
    .eq('rental_id', rental.id).eq('type', 'court_rental').eq('gateway', 'mercadopago').eq('status', 'pending')
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  const payment = pay as { id: string; amount: number | string } | null
  if (!payment) return { error: 'Pagamento não encontrado. Fale com a arena.' }

  const token = await getConnectedMpToken(rental.organization_id)
  if (!token) return { error: 'A arena não está recebendo pagamento online agora. Fale com a arena.' }

  const [{ data: orgRow }, { data: spaceRow }, feePct] = await Promise.all([
    admin.from('organizations').select('slug').eq('id', rental.organization_id).maybeSingle(),
    admin.from('spaces').select('name').eq('id', rental.space_id).maybeSingle(),
    feePctOf(admin, rental.organization_id),
  ])
  const slug = (orgRow as { slug?: string } | null)?.slug ?? ''
  const spaceName = (spaceRow as { name?: string } | null)?.name ?? 'Quadra'

  try {
    const checkoutUrl = await createCheckout({
      token,
      paymentId: payment.id,
      amount: Number(payment.amount),
      feePct,
      orgId: rental.organization_id,
      slug,
      rentalId: rental.id,
      title: chargeTitle(spaceName, rental.date, rental.start_time),
    })
    return { checkoutUrl }
  } catch (e) {
    console.error('[aluguel] preferência do MP falhou (retomada)', { rentalId, error: String(e) })
    return { error: 'Não foi possível abrir o pagamento. Tente novamente.' }
  }
}
