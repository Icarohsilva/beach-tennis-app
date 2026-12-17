// features/dayuse/refundQueries.ts
// Leitura dos estornos: a lista do aluno e a fila do admin. A fila (`dayuse_refunds`)
// serve ao day use e ao aluguel de quadra (uma origem por linha: `booking_id` OU
// `rental_id`); cada linha diz de onde veio em `kind`, e o rótulo sai de quem existir.
import type { createAdminClient } from '@/lib/supabase/server'
import { IN_CHUNK_SIZE, chunk, fetchAllPages } from '@/lib/supabase/paginate'
import type { RefundCause, RefundMethod, RefundStatus } from '@/lib/dayuse/refundRules'
import { formatDate, formatTime } from '@/lib/utils/dateHelpers'

type AdminClient = ReturnType<typeof createAdminClient>
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>

export type RefundKind = 'dayuse' | 'rental'

export interface RefundRow {
  id: string
  organization_id: string
  /** Reserva de day use de origem (null quando o estorno é de aluguel). */
  booking_id: string | null
  /** Aluguel de quadra de origem (null quando o estorno é de day use). */
  rental_id: string | null
  student_id: string
  amount_cents: number
  cause: RefundCause
  method: RefundMethod
  status: RefundStatus
  pix_key: string | null
  pix_owner: string | null
  proof_url: string | null
  paid_at: string | null
  confirmed_at: string | null
  created_at: string
}

type RefundSlot = { id: string; date: string; start_time: string; end_time: string; court: number } | null

/** O horário do aluguel de origem, com o espaço. */
export type RefundRental = {
  date: string
  start_time: string
  end_time: string
  /** Status atual do aluguel: `confirmed` num estorno = pagamento em dobro (o horário segue). */
  status: string | null
  space: { number: number; name: string | null } | null
} | null

interface SourceFields {
  kind: RefundKind
  /** Horário do day use (null no estorno de aluguel). */
  slot: RefundSlot
  /** Horário do aluguel (null no estorno de day use). */
  rental: RefundRental
  /** Do que é o estorno, em uma linha: "Day use de sábado, 20/12 às 09:00". */
  label: string
}

export interface StudentRefund extends RefundRow, SourceFields {
  orgName: string | null
}

// Left join nos dois (sem `!inner`): com `!inner` em `dayuse_bookings`, o estorno de
// aluguel (booking_id nulo) sumiria da lista.
const SOURCE_SELECT = `
  dayuse_bookings(slot_id, dayuse_slots(id, date, start_time, end_time, court)),
  rentals(date, start_time, end_time, status, spaces(number, name))
`

type One<T> = T | T[] | null | undefined
const one = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)

type RawSource = {
  dayuse_bookings?: One<{ slot_id?: string; dayuse_slots?: One<NonNullable<RefundSlot>> }>
  rentals?: One<{
    date: string; start_time: string; end_time: string; status?: string | null
    spaces?: One<{ number: number; name: string | null }>
  }>
}

function sourceOf(r: RefundRow & RawSource): SourceFields {
  const rentalRaw = one(r.rentals)
  if (r.rental_id || rentalRaw) {
    const space = rentalRaw ? one(rentalRaw.spaces) : null
    const rental: RefundRental = rentalRaw
      ? {
          date: rentalRaw.date, start_time: rentalRaw.start_time, end_time: rentalRaw.end_time,
          status: rentalRaw.status ?? null, space,
        }
      : null
    const spaceName = space ? (space.name?.trim() || `Espaço ${space.number}`) : 'quadra'
    const label = rental
      ? `Aluguel de ${spaceName} em ${formatDate(rental.date, 'EEEE, dd/MM')} às ${formatTime(rental.start_time)}`
      : 'Aluguel de quadra'
    return { kind: 'rental', slot: null, rental, label }
  }
  const booking = one(r.dayuse_bookings)
  const slot = one(booking?.dayuse_slots) ?? null
  const label = slot
    ? `Day use de ${formatDate(slot.date, 'EEEE, dd/MM')} às ${formatTime(slot.start_time)}`
    : 'Day use'
  return { kind: 'dayuse', slot, rental: null, label }
}

/**
 * Estornos do aluno, do mais recente primeiro (day use e aluguel).
 *
 * `slotId` recorta para a página pública de UM day use (/d/[id]), onde o avulso
 * acompanha o próprio dinheiro — ele não tem /financeiro. O recorte deixa o aluguel fora.
 */
export async function getStudentRefunds(
  client: AdminClient,
  input: { studentId: string; orgId?: string; slotId?: string },
): Promise<StudentRefund[]> {
  let q = client
    .from('dayuse_refunds')
    .select(`
      id, organization_id, booking_id, rental_id, student_id, amount_cents, cause, method, status,
      pix_key, pix_owner, proof_url, paid_at, confirmed_at, created_at,
      ${SOURCE_SELECT},
      organizations(name)
    `)
    .eq('student_id', input.studentId)
    .order('created_at', { ascending: false })
  if (input.orgId) q = q.eq('organization_id', input.orgId)

  const { data } = await q
  type Raw = RefundRow & RawSource & { organizations: One<{ name: string }> }

  const rows: StudentRefund[] = ((data ?? []) as unknown as Raw[]).map((r) => {
    const { dayuse_bookings: _b, rentals: _r, organizations, ...rest } = r
    void _b
    void _r
    return { ...rest, ...sourceOf(r), orgName: one(organizations)?.name ?? null }
  })

  // Recorte por horário depois da leitura: o filtro vive dois níveis abaixo
  // (refund → booking → slot) e PostgREST não filtra por coluna de tabela
  // aninhada sem transformar o join em inner de novo.
  return input.slotId ? rows.filter((r) => r.slot?.id === input.slotId) : rows
}

export interface AdminRefund extends RefundRow, SourceFields {
  studentName: string
  /** URL assinada do comprovante (bucket privado), quando há. */
  proofSignedUrl: string | null
}

/**
 * Fila de estornos da academia. Pendentes primeiro — é a lista de "o que eu
 * devo hoje".
 *
 * `kind` recorta a origem NO BANCO: a tela de day use (/admin/financeiro/day-use) passa
 * `'dayuse'` e continua vendo só day use; o painel do aluguel passa `'rental'`.
 *
 * Paginada: estorno acumula com o tempo e o corte silencioso de 1.000 linhas do
 * PostgREST esconderia justamente os mais antigos, que são os mais urgentes.
 */
export async function getOrgRefunds(
  client: AdminClient,
  orgId: string,
  opts: { kind?: RefundKind; rentalId?: string } = {},
): Promise<AdminRefund[]> {
  // O nome do aluno vem numa leitura SEPARADA, de propósito. `dayuse_refunds`
  // tem duas FKs para `profiles` (student_id e paid_by), e um embed
  // `profiles(...)` fica ambíguo: o PostgREST recusa a consulta inteira com
  // "more than one relationship was found" — a tela quebrava com erro de
  // servidor, não com lista vazia.
  type Raw = RefundRow & RawSource
  const rows = await fetchAllPages<Raw>(
    (from, to) => {
      let q = client
        .from('dayuse_refunds')
        .select(`
          id, organization_id, booking_id, rental_id, student_id, amount_cents, cause, method, status,
          pix_key, pix_owner, proof_url, paid_at, confirmed_at, created_at,
          ${SOURCE_SELECT}
        `)
        .eq('organization_id', orgId)
      if (opts.kind === 'dayuse') q = q.not('booking_id', 'is', null)
      if (opts.kind === 'rental') q = q.not('rental_id', 'is', null)
      if (opts.rentalId) q = q.eq('rental_id', opts.rentalId)
      return q.order('created_at', { ascending: true }).range(from, to) as unknown as Page<Raw>
    },
    { label: 'dayuse/estornos-admin' },
  )

  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)))
  const nameById = new Map<string, string>()
  for (const part of chunk(studentIds, IN_CHUNK_SIZE)) {
    const { data: profs } = await client.from('profiles').select('id, full_name').in('id', part)
    for (const p of (profs ?? []) as { id: string; full_name: string }[]) {
      nameById.set(p.id, p.full_name)
    }
  }

  const out: AdminRefund[] = []
  for (const r of rows) {
    let proofSignedUrl: string | null = null
    if (r.proof_url) {
      const { data: signed } = await client.storage
        .from('payment-receipts')
        .createSignedUrl(r.proof_url, 60 * 10)
      proofSignedUrl = signed?.signedUrl ?? null
    }

    const { dayuse_bookings: _b, rentals: _r, ...rest } = r
    void _b
    void _r
    out.push({
      ...rest,
      ...sourceOf(r),
      studentName: nameById.get(r.student_id) ?? 'Aluno',
      proofSignedUrl,
    })
  }

  // Pendente antes de pago, pago antes de encerrado: a fila é de trabalho.
  const rank: Record<RefundStatus, number> = {
    pendente: 0, pago: 1, confirmado: 2, creditado: 3,
  }
  return out.sort((a, b) => rank[a.status] - rank[b.status])
}

export interface PendingReceipt {
  bookingId: string
  studentName: string
  amountCents: number
  bookedAt: string
  holdUntil: string | null
  hasReceipt: boolean
  receiptSignedUrl: string | null
  slot: { id: string; date: string; start_time: string; end_time: string; court: number } | null
}

/**
 * Reservas de day use pagas por PIX manual esperando conferência.
 *
 * Quem ainda NÃO anexou comprovante entra na lista também: é informação
 * operacional ("reservou e não pagou"), e some sozinho quando `hold_until`
 * vence. Esconder essa metade daria à arena a impressão de fila vazia com vaga
 * presa.
 */
export async function getPendingDayUseReceipts(
  client: AdminClient,
  orgId: string,
): Promise<PendingReceipt[]> {
  const rows = await fetchAllPages<{
    id: string
    booked_at: string
    hold_until: string | null
    receipt_url: string | null
    profiles: { full_name: string } | { full_name: string }[] | null
    dayuse_slots: unknown
    payments: { amount: number; status: string }[] | null
  }>(
    (from, to) =>
      client
        .from('dayuse_bookings')
        .select(`
          id, booked_at, hold_until, receipt_url,
          profiles(full_name),
          dayuse_slots(id, date, start_time, end_time, court),
          payments(amount, status)
        `)
        .eq('organization_id', orgId)
        .eq('status', 'pending_payment')
        .eq('payment_method', 'pix_manual')
        .order('booked_at', { ascending: true })
        .range(from, to) as unknown as Page<{
          id: string
          booked_at: string
          hold_until: string | null
          receipt_url: string | null
          profiles: { full_name: string } | { full_name: string }[] | null
          dayuse_slots: unknown
          payments: { amount: number; status: string }[] | null
        }>,
    { label: 'dayuse/comprovantes-admin' },
  )

  const out: PendingReceipt[] = []
  for (const r of rows) {
    const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles
    const slotRaw = r.dayuse_slots
    const slot = (Array.isArray(slotRaw) ? slotRaw[0] : slotRaw) as PendingReceipt['slot']
    const pending = (r.payments ?? []).find((p) => p.status === 'pending')

    let receiptSignedUrl: string | null = null
    if (r.receipt_url) {
      const { data: signed } = await client.storage
        .from('payment-receipts')
        .createSignedUrl(r.receipt_url, 60 * 10)
      receiptSignedUrl = signed?.signedUrl ?? null
    }

    out.push({
      bookingId: r.id,
      studentName: prof?.full_name ?? 'Aluno',
      amountCents: Math.round(Number(pending?.amount ?? 0) * 100),
      bookedAt: r.booked_at,
      holdUntil: r.hold_until,
      hasReceipt: Boolean(r.receipt_url),
      receiptSignedUrl,
      slot: slot ?? null,
    })
  }

  // Com comprovante primeiro: é a metade em que a arena tem trabalho a fazer.
  return out.sort((a, b) => Number(b.hasReceipt) - Number(a.hasReceipt))
}
