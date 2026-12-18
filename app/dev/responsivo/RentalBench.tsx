'use client'
// Bancada do aluguel de quadras (fase 2A): fluxo de reserva, checkout, ficha de quem reservou,
// diálogo de balcão e as peças do painel da dona. Fixtures fixas e PIORES casos (nome de
// espaço de 30 letras, chave PIX longa, cliente com nome comprido); nada toca no Supabase.
// `previewOptions`/`previewQuote` existem só para isto: pulam a consulta ao servidor.
import { useState } from 'react'
import { ReservarFlow } from '@/features/aluguel/ReservarFlow'
import { RentalCheckout } from '@/features/aluguel/RentalCheckout'
import { RentalStatusCard } from '@/features/aluguel/RentalStatusCard'
import { NewRentalDialog } from '@/features/aluguel/NewRentalDialog'
import { RentalAdminList } from '@/features/aluguel/RentalAdminList'
import { CouponsPanel } from '@/features/aluguel/CouponsPanel'
import { PriceBandsEditor, type BandDraft } from '@/features/aluguel/PriceBandsEditor'
import type { StartOption } from '@/features/aluguel/availabilityQuery'
import type { RentalQuote } from '@/features/aluguel/quote'
import type { RentalForBooker } from '@/features/aluguel/queries'
import type { RentalCouponRow, SpaceWithBands } from '@/features/aluguel/settingsQuery'
import type { Rental } from '@/types'

const NOMES_ESPACO = [
  'Quadra Central Coberta Iluminada',
  'Quadra de Areia do Pátio Leste',
  'Arena Principal de Beach Tennis',
]

const HORARIOS = Array.from({ length: 16 }, (_, i) => {
  const min = 6 * 60 + i * 60
  const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return { start: hh(min), end: hh(min + 90) }
})

const OPCOES: StartOption[] = HORARIOS.map((h) => ({
  ...h,
  spaces: NOMES_ESPACO.map((name, i) => ({
    spaceId: `s${i + 1}`, number: i + 1, name, priceCents: 123456 + i * 1000,
    photoUrl: null, covered: i !== 1, lighting: i === 0,
  })),
}))

const COTACAO: RentalQuote = {
  baseCents: 12345600 / 100, discountCents: 2469100 / 100, discountSource: 'coupon',
  discountLabel: 'cupom VERAODESCONTOGRANDE20', couponNotice: null,
  totalCents: 98765, walletBalanceCents: 12345, walletCents: 12345, payNowCents: 86420,
  timing: 'on_booking', method: 'pix_manual', needsPhone: true,
}

const ALUGUEL_BASE: Rental = {
  id: 'r1', organization_id: 'org1', space_id: 's1', date: '2026-12-20',
  start_time: '19:00:00', end_time: '20:30:00', status: 'holding', origin: 'online',
  booker_id: 'u1', customer_name: 'Maria Fernanda Albuquerque Cavalcanti', customer_phone: null,
  base_cents: 123456, discount_cents: 12345, discount_source: 'coupon', discount_reason: null,
  coupon_id: null, total_cents: 111111, wallet_cents: 11111, payment_method: 'pix_manual',
  payment_status: 'pending', paid_at: null, paid_method: null, paid_by: null,
  hold_until: '2026-12-19T15:00:00Z', receipt_url: null, receipt_uploaded_at: null,
  refund_pix_key: null, refund_pix_owner: null, cancelled_at: null, cancelled_by: null,
  cancel_cause: null, cancel_reason: null, created_by: null, created_at: '2026-12-18T12:00:00Z',
}

const ALUGUEL_PIX: RentalForBooker = {
  ...ALUGUEL_BASE,
  spaceName: NOMES_ESPACO[0],
  orgName: 'Arena Beach Tennis e Vôlei de Praia Costa Azul S/A',
  orgSlug: 'costa-azul',
  pixKey: 'arena.costa.azul.pagamentos.recebimentos@arenacostaazulbeachtennis.com.br',
  pixOwner: 'Arena Beach Tennis Costa Azul Ltda',
  refund: null,
}

const ESPACOS_BALCAO: SpaceWithBands[] = NOMES_ESPACO.map((name, i) => ({
  id: `s${i + 1}`, organization_id: 'org1', number: i + 1, kind: 'court', name,
  sports: ['beach_tennis'], covered: true, lighting: true, capacity_people: null,
  opening_hours: {}, photo_url: null, photo_360_url: null, sort_order: i, is_active: true,
  created_at: '2026-01-01T00:00:00Z', rental_enabled: true, rental_durations: [60, 90, 120],
  rental_step_minutes: 30, rental_payment_timing: 'on_booking',
  bands: [{ dayOfWeek: 0, start: '06:00', end: '24:00', pricePerHourCents: 12000 }],
}))

const ITENS_ADMIN: (Rental & { spaceName: string })[] = [
  { ...ALUGUEL_BASE, id: 'a1', spaceName: NOMES_ESPACO[0], status: 'confirmed', payment_status: 'pending', payment_method: 'on_site' },
  { ...ALUGUEL_BASE, id: 'a2', spaceName: NOMES_ESPACO[1], customer_name: 'João Pedro Gonçalves de Oliveira Filho', origin: 'counter' },
  { ...ALUGUEL_BASE, id: 'a3', spaceName: NOMES_ESPACO[2], status: 'cancelled', total_cents: 12345678 },
]

const CUPONS: RentalCouponRow[] = [
  { id: 'c1', code: 'VERAODESCONTOGRANDE20', kind: 'percent', value: 20, valid_from: '2026-12-01', valid_until: '2027-02-28', max_uses: 100, uses: 12345, is_active: true },
  { id: 'c2', code: 'PRIMEIRA', kind: 'fixed', value: 1234567, valid_from: null, valid_until: null, max_uses: null, uses: 3, is_active: false },
]

const FAIXAS: BandDraft[] = [
  { key: 'f1', dayOfWeek: 1, start: '06:00', end: '17:00', price: '80,00' },
  { key: 'f2', dayOfWeek: 1, start: '17:00', end: '24:00', price: '123.456,78' },
  { key: 'f3', dayOfWeek: 6, start: '08:00', end: '22:00', price: '150,00' },
]

export function RentalBench({ bloco }: { bloco: 'reservar' | 'checkout' | 'status' | 'balcao' | 'painel' }) {
  const [faixas, setFaixas] = useState(FAIXAS)

  if (bloco === 'reservar') {
    return (
      <div className="-mx-4">
        <ReservarFlow
          slug="costa-azul" orgName="Arena Beach Tennis e Vôlei de Praia Costa Azul S/A"
          sports={['beach_tennis', 'volei']} durations={[60, 90, 120]}
          initial={{ sport: null, date: '2026-12-18', durationMin: 90, start: '18:00', spaceId: null }}
          today="2026-12-17" horizonDays={30} loggedIn={false} previewOptions={OPCOES}
        />
      </div>
    )
  }
  if (bloco === 'checkout') {
    return (
      <RentalCheckout
        slug="costa-azul" spaceId="s1" spaceName={NOMES_ESPACO[0]} date="2026-12-18"
        start="18:00" end="19:30" durationMin={90} loggedIn returnTo="/reservar/costa-azul"
        previewQuote={COTACAO}
      />
    )
  }
  if (bloco === 'status') {
    return <RentalStatusCard rental={ALUGUEL_PIX} windowHours={5} nowIso="2026-12-18T12:00:00Z" />
  }
  if (bloco === 'balcao') {
    return (
      <NewRentalDialog
        open spaceNumber={1} spaces={ESPACOS_BALCAO} date="2026-12-20" start="19:00" onClose={() => {}}
        onCreate={async () => ({ rentalId: 'novo' } as never)}
      />
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <RentalAdminList items={ITENS_ADMIN} empty="Nenhum aluguel." />
      <CouponsPanel coupons={CUPONS} />
      <PriceBandsEditor value={faixas} onChange={setFaixas} />
    </div>
  )
}
