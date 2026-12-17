'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { createDayUseSlot } from './actions'
import { useConfirmConflicts } from '@/features/espacos/useConfirmConflicts'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import {
  DAY_USE_KINDS,
  DAY_USE_KIND_LABEL,
  dayUseKindHint,
  formatDayUsePrice,
} from '@/lib/dayuse/dayUseKind'
import {
  DAY_USE_PAYMENT_TIMINGS,
  DAY_USE_TIMING_LABEL,
  timingHint,
} from '@/lib/dayuse/paymentMethod'
import type { DayUsePaymentTiming } from '@/lib/dayuse/paymentMethod'
import type { DayUseKind, Space } from '@/types'
import { SpaceSelect } from '@/features/espacos/SpaceSelect'

const SELECT_CLS = 'w-full bg-surface border border-surface-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-brand-500'

export function CreateDayUseForm({
  orgSports,
  orgDefaultPriceCents,
  canCollectOnline,
  spaces,
}: {
  spaces: Space[]
  orgSports: string[]
  /** system_settings.day_use_price da academia, para o admin saber no que cai o vazio. */
  orgDefaultPriceCents: number
  /** A academia tem Mercado Pago conectado ou chave PIX? */
  canCollectOnline: boolean
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const { confirmConflicts, dialog: conflictDialog } = useConfirmConflicts()
  // Tipo no estado (e não só no FormData) porque a dica e o rótulo de vagas
  // mudam com ele: em "livre no período" o número é teto de PESSOAS no espaço,
  // não vaga num jogo — e o admin precisa ler isso antes de digitar.
  const [kind, setKind] = useState<DayUseKind>('scheduled')
  // Onde se paga também mora no estado: a dica muda com a escolha, e "pagar na
  // inscrição" numa academia sem forma de receber online precisa avisar ANTES
  // de o day use existir — depois de criado, o aluno é quem descobre.
  const [timing, setTiming] = useState<DayUsePaymentTiming>('on_site')

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError(null)
    setSuccess(false)
    const fd = new FormData(e.currentTarget)
    const payload = {
      court: Number(fd.get('court')),
      date: fd.get('date') as string,
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      capacity: Number(fd.get('capacity')),
      sport: (fd.get('sport') as string) || null,
      kind: fd.get('kind') as DayUseKind,
      price: (fd.get('price') as string) || null,
      payment_timing: fd.get('payment_timing') as DayUsePaymentTiming,
      notes: (fd.get('notes') as string) || undefined,
    }
    // O form pode ser reaproveitado/limpo durante o diálogo: guarda a referência agora.
    const formEl = e.currentTarget
    let result = await createDayUseSlot(payload)
    if (result.conflicts?.length) {
      if (!(await confirmConflicts(result.conflicts))) { setPending(false); return }
      result = await createDayUseSlot(payload, { allowConflicts: true })
    }
    setPending(false)
    if (result.conflicts) return
    if (result.error) { setError(result.error); return }
    setSuccess(true)
    setKind('scheduled')
    setTiming('on_site')
    ;formEl.reset()
  }

  return (
    <form onSubmit={handleSubmit} className="bg-surface-card border border-surface-border rounded-xl p-4 space-y-3">
      <h3 className="text-white font-semibold text-sm">Novo Slot de Day Use</h3>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-400 block mb-1">Data</label>
          <Input name="date" type="date" required />
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Espaço</label>
          <SpaceSelect name="court" spaces={spaces} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label className="text-xs text-slate-400 block mb-1">Modalidade</label>
          <select name="sport" className={SELECT_CLS} defaultValue="">
            <option value="">Sem modalidade</option>
            {orgSports.map((slug) => (
              <option key={slug} value={slug}>{sportEmoji(slug)} {sportLabel(slug)}</option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label className="text-xs text-slate-400 block mb-1">Tipo</label>
          <select
            name="kind"
            className={SELECT_CLS}
            value={kind}
            onChange={(e) => setKind(e.target.value as DayUseKind)}
          >
            {DAY_USE_KINDS.map((k) => (
              <option key={k} value={k}>{DAY_USE_KIND_LABEL[k]}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-xs text-slate-500">{dayUseKindHint(kind)}</p>
      {/* Ver ClassForm: dois `type="time"` não caberiam em colunas de ~69px. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="min-w-0">
          <label className="text-xs text-slate-400 block mb-1">Início</label>
          <Input name="start_time" type="time" required />
        </div>
        <div className="min-w-0">
          <label className="text-xs text-slate-400 block mb-1">Fim</label>
          <Input name="end_time" type="time" required />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label className="text-xs text-slate-400 block mb-1">
            {kind === 'open' ? 'Pessoas' : 'Vagas'}
          </label>
          <Input name="capacity" type="number" min="1" max="60" defaultValue="8" required />
        </div>
      </div>
      <div>
        <label className="text-xs text-slate-400 block mb-1">Preço por pessoa (opcional)</label>
        <Input name="price" type="text" inputMode="decimal" placeholder="Ex: 40,00" />
        <p className="text-xs text-slate-500 mt-1">
          {orgDefaultPriceCents > 0
            ? `Vazio usa o padrão da academia (${formatDayUsePrice(orgDefaultPriceCents)}).`
            : 'A academia não tem preço padrão, então vazio deixa este day use gratuito.'}
          {' '}Digite <span className="text-slate-400">0</span> para gratuito de propósito.
        </p>
      </div>
      <div>
        <label className="text-xs text-slate-400 block mb-1">Pagamento</label>
        <select
          name="payment_timing"
          className={SELECT_CLS}
          value={timing}
          onChange={(e) => setTiming(e.target.value as DayUsePaymentTiming)}
        >
          {DAY_USE_PAYMENT_TIMINGS.map((t) => (
            <option key={t} value={t}>{DAY_USE_TIMING_LABEL[t]}</option>
          ))}
        </select>
        <p className="text-xs text-slate-500 mt-1">{timingHint(timing)}</p>
        {timing === 'on_booking' && !canCollectOnline && (
          <p className="text-xs text-yellow-400 mt-1">
            A academia não tem Mercado Pago conectado nem chave PIX cadastrada, então não há
            como receber na inscrição — este day use vai ser cobrado na arena. Configure em
            Financeiro › Integrações ou na chave PIX, em Financeiro › Cobrança.
          </p>
        )}
      </div>
      <div>
        <label className="text-xs text-slate-400 block mb-1">Observação (opcional)</label>
        <Input name="notes" placeholder="Ex: Aberto para todos os níveis" />
      </div>
      {error && <p className="text-red-400 text-xs">{error}</p>}
      {success && <p className="text-green-400 text-xs">Slot criado com sucesso!</p>}
      <Button type="submit" disabled={pending} size="sm">
        {pending ? 'Criando...' : 'Criar Slot'}
      </Button>
      {conflictDialog}
    </form>
  )
}
