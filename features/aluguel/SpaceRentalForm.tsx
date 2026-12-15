'use client'
// features/aluguel/SpaceRentalForm.tsx
// Configuração de aluguel de UMA quadra: liga, durações, passo, quando se paga e as faixas
// de preço. Um botão grava tudo, na ordem que o servidor aceita: ligando, preço primeiro
// (ligar exige faixa); desligando, a chave primeiro (apagar faixa com aluguel aberto é
// recusado).
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { DAY_USE_PAYMENT_TIMINGS, DAY_USE_TIMING_LABEL } from '@/lib/dayuse/paymentMethod'
import { cn } from '@/lib/utils/cn'
import type { PriceBand } from '@/lib/aluguel/pricing'
import type { Space } from '@/types'
import { saveSpacePrices, updateSpaceRentalSettings } from './adminActions'
import { PriceBandsEditor, bandsToCents, draftsFrom, type BandDraft } from './PriceBandsEditor'

const DURATIONS = Array.from({ length: 8 }, (_, i) => (i + 1) * 30) // 30 a 240

function durationLabel(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m === 0 ? `${h} h` : `${h} h ${m}`
}

export function SpaceRentalForm({ space, bands }: { space: Space; bands: PriceBand[] }) {
  const [enabled, setEnabled] = useState(space.rental_enabled)
  const [durations, setDurations] = useState<number[]>(space.rental_durations)
  const [step, setStep] = useState<30 | 60>(space.rental_step_minutes)
  const [timing, setTiming] = useState<'on_booking' | 'on_site'>(space.rental_payment_timing)
  const [drafts, setDrafts] = useState<BandDraft[]>(() => draftsFrom(bands))
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  function toggleDuration(d: number) {
    setDurations((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)))
  }

  function save() {
    setMessage(null)
    startTransition(async () => {
      const settings = () =>
        updateSpaceRentalSettings(space.id, { enabled, durations, stepMinutes: step, paymentTiming: timing })
      const prices = () => saveSpacePrices(space.id, bandsToCents(drafts))
      const steps = enabled ? [prices, settings] : [settings, prices]
      for (const run of steps) {
        const r = await run()
        if (r.error) { setMessage({ ok: false, text: r.error }); return }
      }
      setMessage({ ok: true, text: 'Salvo.' })
    })
  }

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 text-sm text-white">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-4 w-4 accent-brand-500"
        />
        Aberta para reserva pelo app
      </label>

      <div>
        <p className="mb-1 text-sm font-medium text-slate-300">Durações oferecidas</p>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={durations.includes(d)}
              onClick={() => toggleDuration(d)}
              className={cn(
                'rounded-full border px-3 py-1 text-sm',
                durations.includes(d)
                  ? 'border-brand-500 bg-brand-500/20 text-white'
                  : 'border-surface-border bg-surface-card text-slate-300',
              )}
            >
              {durationLabel(d)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xs:grid-cols-2">
        <div>
          <p className="mb-1 text-sm font-medium text-slate-300">Horários começam a cada</p>
          <div className="flex gap-2">
            {([30, 60] as const).map((s) => (
              <Button key={s} type="button" size="sm" variant={step === s ? 'primary' : 'secondary'} onClick={() => setStep(s)}>
                {s} min
              </Button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-300">Pagamento</p>
          <div className="flex flex-wrap gap-2">
            {DAY_USE_PAYMENT_TIMINGS.map((t) => (
              <Button key={t} type="button" size="sm" variant={timing === t ? 'primary' : 'secondary'} onClick={() => setTiming(t)}>
                {t === 'on_booking' ? 'Pagar na reserva' : DAY_USE_TIMING_LABEL[t]}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium text-slate-300">Preço por hora</p>
        <PriceBandsEditor value={drafts} onChange={setDrafts} disabled={isPending} />
      </div>

      {message && (
        <p role="status" className={message.ok ? 'text-sm text-green-400' : 'text-sm text-red-400'}>{message.text}</p>
      )}
      <Button type="button" onClick={save} loading={isPending}>Salvar</Button>
    </div>
  )
}
