'use client'
// features/aluguel/NewRentalDialog.tsx
// "Novo aluguel" de balcão: a dona toca num horário vazio da agenda e registra quem alugou,
// com desconto avulso (com motivo) e a baixa na hora. Mostra o total ANTES de salvar; o preço
// da tabela vem das faixas do espaço, e só quando elas não cobrem o horário a dona digita o
// valor. A conta que vale é a do servidor (`createCounterRental`).
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { SpaceSelect } from '@/features/espacos/SpaceSelect'
import { useConfirmConflicts } from '@/features/espacos/useConfirmConflicts'
import { bestDiscount, rentalBaseCents } from '@/lib/aluguel/pricing'
import { formatWhatsApp } from '@/lib/utils/phone'
import { reaisToCents } from '@/lib/dayuse/dayUseKind'
import { shortDate, type ConflictLine } from '@/lib/espacos/conflictText'
import { createCounterRental } from './adminActions'
import type { SpaceWithBands } from './settingsQuery'

type CreateFn = typeof createCounterRental

interface Props {
  open: boolean
  spaceNumber: number
  /** Quadras ativas com as faixas de preço de cada uma. */
  spaces: SpaceWithBands[]
  date: string
  start: string
  onClose: () => void
  /** Costura de teste: em produção é a server action. */
  onCreate?: CreateFn
}

const FALLBACK_DURATIONS = [60, 90, 120]
const FIELD =
  'w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-500'
const LABEL = 'mb-1 block text-sm font-medium text-slate-300'

const START_OPTIONS = Array.from({ length: 48 }, (_, i) =>
  `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)

function brl(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`
}

function durationLabel(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`
}

type PaidChoice = 'arena' | 'dinheiro' | 'pix' | 'maquininha'

export function NewRentalDialog({ open, spaceNumber, spaces, date, start, onClose, onCreate = createCounterRental }: Props) {
  const router = useRouter()
  const { confirmConflicts, dialog } = useConfirmConflicts()
  const [number, setNumber] = useState(String(spaceNumber))
  const [startTime, setStartTime] = useState(start)
  const [duration, setDuration] = useState(60)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [manual, setManual] = useState('')
  const [discountOn, setDiscountOn] = useState(false)
  const [discountKind, setDiscountKind] = useState<'percent' | 'fixed'>('percent')
  const [discountValue, setDiscountValue] = useState('')
  const [discountReason, setDiscountReason] = useState('')
  const [paid, setPaid] = useState<PaidChoice>('arena')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  // Cada abertura nasce limpa, no espaço e horário tocados.
  useEffect(() => {
    if (!open) return
    setNumber(String(spaceNumber))
    setStartTime(start)
    setDuration(60)
    setName(''); setPhone(''); setManual('')
    setDiscountOn(false); setDiscountKind('percent'); setDiscountValue(''); setDiscountReason('')
    setPaid('arena'); setError(null); setBusy(false)
  }, [open, spaceNumber, start])

  // Foco inicial no nome (o resto já vem do toque) e Escape fecha, salvo enquanto salva (a
  // confirmação de conflito aberta por cima também conta como salvando).
  useEffect(() => {
    if (!open) return
    nameRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  const space = spaces.find((s) => String(s.number) === number) ?? spaces[0]
  const durations = space?.rental_enabled && space.rental_durations.length > 0 ? space.rental_durations : FALLBACK_DURATIONS
  useEffect(() => {
    if (!durations.includes(duration)) setDuration(durations[0])
  }, [durations, duration])

  const tableCents = useMemo(
    () => (space ? rentalBaseCents(space.bands, date, startTime, duration) : null),
    [space, date, startTime, duration],
  )
  const manualCents = reaisToCents(manual)
  const baseCents = tableCents ?? (manualCents > 0 ? manualCents : null)

  const discountNumber = discountKind === 'percent'
    ? Math.round(Number(discountValue.replace(',', '.')))
    : reaisToCents(discountValue)
  const adminOffer = discountOn && Number.isFinite(discountNumber) && discountNumber > 0
    ? { kind: discountKind, value: discountNumber }
    : null
  const discountCents = baseCents !== null
    ? bestDiscount({ baseCents, studentPct: 0, coupon: null, admin: adminOffer }).cents
    : 0
  const totalCents = baseCents !== null ? baseCents - discountCents : null

  const canSave = !busy && !!space && name.trim().length > 0 && totalCents !== null
    && (!discountOn || discountReason.trim().length > 0)

  async function save() {
    if (!space || totalCents === null) return
    setBusy(true)
    setError(null)
    try {
      const payload: Parameters<CreateFn>[0] = {
        spaceId: space.id,
        date,
        start: startTime,
        durationMin: duration,
        customerName: name.trim(),
        customerPhone: phone.trim() || null,
        discount: adminOffer ? { ...adminOffer, reason: discountReason.trim() } : null,
        paid: paid === 'arena' ? null : { method: paid },
        manualBaseCents: tableCents === null ? manualCents || null : null,
      }
      let res = await onCreate(payload)
      if (res.conflicts && res.conflicts.length > 0) {
        if (!(await confirmConflicts(res.conflicts as ConflictLine[]))) return
        res = await onCreate({ ...payload, allowConflicts: true })
      }
      if (res.error) { setError(res.error); return }
      onClose()
      router.refresh()
    } catch {
      setError('Não foi possível criar o aluguel. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center overscroll-contain p-0 xs:items-center xs:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-rental-title"
    >
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="glass relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 p-4 shadow-2xl xs:rounded-3xl xs:p-5">
        <h2 id="new-rental-title" className="text-base font-extrabold text-white">Novo aluguel</h2>
        <p className="mt-0.5 text-sm text-slate-400">{shortDate(date)}</p>

        <div className="mt-4 grid grid-cols-1 gap-3">
          <div>
            <label htmlFor="nr-space" className={LABEL}>Espaço</label>
            <SpaceSelect id="nr-space" name="space" spaces={spaces} value={number} onChange={setNumber} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="nr-start" className={LABEL}>Início</label>
              <select id="nr-start" className={FIELD} value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                {START_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="nr-duration" className={LABEL}>Duração</label>
              <select id="nr-duration" className={FIELD} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {durations.map((d) => <option key={d} value={d}>{durationLabel(d)}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="nr-name" className={LABEL}>Nome do cliente</label>
            <input id="nr-name" ref={nameRef} className={FIELD} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="nr-phone" className={LABEL}>WhatsApp (opcional)</label>
            <input
              id="nr-phone" className={FIELD} inputMode="tel" placeholder="(31) 99999-9999"
              value={phone} onChange={(e) => setPhone(formatWhatsApp(e.target.value))}
            />
          </div>

          {tableCents === null && (
            <div>
              <label htmlFor="nr-manual" className={LABEL}>Valor do aluguel (R$)</label>
              <input
                id="nr-manual" className={FIELD} inputMode="decimal" placeholder="0,00"
                value={manual} onChange={(e) => setManual(e.target.value)}
              />
              <p className="mt-1 text-xs text-slate-400">A tabela de preços não cobre este horário.</p>
            </div>
          )}

          <div className="rounded-xl border border-surface-border p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-200">
              <input type="checkbox" checked={discountOn} onChange={(e) => setDiscountOn(e.target.checked)} className="h-4 w-4 accent-brand-500" />
              Dar um desconto
            </label>
            {discountOn && (
              <div className="mt-3 grid grid-cols-1 gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label htmlFor="nr-dkind" className={LABEL}>Tipo</label>
                    <select id="nr-dkind" className={FIELD} value={discountKind} onChange={(e) => setDiscountKind(e.target.value as 'percent' | 'fixed')}>
                      <option value="percent">Porcentagem (%)</option>
                      <option value="fixed">Valor (R$)</option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="nr-dvalue" className={LABEL}>{discountKind === 'percent' ? 'Quantos %' : 'Quantos R$'}</label>
                    <input id="nr-dvalue" className={FIELD} inputMode="decimal" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label htmlFor="nr-dreason" className={LABEL}>Motivo do desconto</label>
                  <input id="nr-dreason" className={FIELD} maxLength={200} value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="nr-paid" className={LABEL}>Pagamento</label>
            <select id="nr-paid" className={FIELD} value={paid} onChange={(e) => setPaid(e.target.value as PaidChoice)}>
              <option value="arena">Paga na arena</option>
              <option value="dinheiro">Já pago: dinheiro</option>
              <option value="pix">Já pago: PIX</option>
              <option value="maquininha">Já pago: maquininha</option>
            </select>
          </div>

          <p data-testid="rental-total" className="text-lg font-extrabold text-white">
            Total {totalCents === null ? 'R$ --' : brl(totalCents)}
          </p>

          {error && (
            <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>
          )}

          <div className="flex flex-col-reverse gap-2 xs:flex-row xs:justify-end">
            <Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
            <Button onClick={save} disabled={!canSave} loading={busy}>Criar aluguel</Button>
          </div>
        </div>
      </div>
      {dialog}
    </div>,
    document.body,
  )
}
