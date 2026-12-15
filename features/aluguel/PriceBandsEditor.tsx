'use client'
// features/aluguel/PriceBandsEditor.tsx
// Faixas de preço por dia da semana. Controlado: quem salva é o formulário do espaço.
// O preço é digitado em reais por hora e vira centavos na borda (`bandsToCents`).
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import type { PriceBand } from '@/lib/aluguel/pricing'

export interface BandDraft {
  key: string
  dayOfWeek: number
  start: string
  end: string
  price: string // reais, como a pessoa digita
}

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const TIMES: string[] = Array.from({ length: 49 }, (_, i) => {
  const m = i * 30
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
})

let seq = 0
const nextKey = () => `b${++seq}`

export function draftsFrom(bands: PriceBand[]): BandDraft[] {
  return bands.map((b) => ({
    key: nextKey(),
    dayOfWeek: b.dayOfWeek,
    start: b.start,
    end: b.end,
    price: (b.pricePerHourCents / 100).toFixed(2).replace('.', ','),
  }))
}

/** Reais digitados -> centavos; vazio ou inválido vira 0 (a validação do servidor recusa). */
export function bandsToCents(drafts: BandDraft[]): PriceBand[] {
  return drafts.map((d) => {
    const n = parseFloat(d.price.replace(/\./g, '').replace(',', '.'))
    return {
      dayOfWeek: d.dayOfWeek,
      start: d.start,
      end: d.end,
      pricePerHourCents: Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0,
    }
  })
}

const selectCls =
  'rounded-lg bg-surface-card border border-surface-border px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-brand-500'

export function PriceBandsEditor({
  value,
  onChange,
  disabled,
}: {
  value: BandDraft[]
  onChange: (next: BandDraft[]) => void
  disabled?: boolean
}) {
  const { confirm, dialog } = useConfirm()

  function patch(key: string, p: Partial<BandDraft>) {
    onChange(value.map((b) => (b.key === key ? { ...b, ...p } : b)))
  }

  function add(day: number) {
    const last = value.filter((b) => b.dayOfWeek === day).pop()
    const start = last ? last.end : '08:00'
    // Depois de uma faixa que já vai até 24:00 não cabe outra: o dia acabou.
    if (start >= '24:00') return
    onChange([
      ...value,
      { key: nextKey(), dayOfWeek: day, start, end: start < '22:00' ? '22:00' : '24:00', price: '' },
    ])
  }

  async function copyDay(day: number) {
    const source = value.filter((b) => b.dayOfWeek === day)
    if (source.length === 0) return
    const { ok } = await confirm({
      title: `Copiar as faixas de ${DAYS[day].toLowerCase()}?`,
      message: 'As faixas dos outros dias serão substituídas por estas.',
      confirmLabel: 'Copiar',
    })
    if (!ok) return
    const kept = source
    const copies = [0, 1, 2, 3, 4, 5, 6]
      .filter((d) => d !== day)
      .flatMap((d) => source.map((b) => ({ ...b, key: nextKey(), dayOfWeek: d })))
    onChange([...kept, ...copies].sort((a, b) => a.dayOfWeek - b.dayOfWeek))
  }

  return (
    <div className="space-y-3">
      {dialog}
      {DAYS.map((name, day) => {
        const rows = value.filter((b) => b.dayOfWeek === day)
        return (
          <div key={day} className="rounded-lg border border-surface-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-white">{name}</span>
              <div className="flex flex-wrap gap-2">
                {rows.length > 0 && (
                  <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => copyDay(day)}>
                    Copiar para os outros dias
                  </Button>
                )}
                <Button type="button" size="sm" variant="secondary" disabled={disabled || rows.some((b) => b.end >= '24:00')} onClick={() => add(day)}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden /> Faixa
                </Button>
              </div>
            </div>
            {rows.length === 0 && <p className="mt-2 text-xs text-slate-500">Sem preço: não abre para reserva.</p>}
            {rows.map((b) => (
              <div key={b.key} className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Início, ${name}`}
                  className={selectCls}
                  value={b.start}
                  disabled={disabled}
                  onChange={(e) => patch(b.key, { start: e.target.value })}
                >
                  {TIMES.slice(0, 48).map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <span className="text-xs text-slate-400">às</span>
                <select
                  aria-label={`Fim, ${name}`}
                  className={selectCls}
                  value={b.end}
                  disabled={disabled}
                  onChange={(e) => patch(b.key, { end: e.target.value })}
                >
                  {TIMES.slice(1).map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <label className="flex items-center gap-1 text-sm text-slate-300">
                  R$
                  <input
                    inputMode="decimal"
                    aria-label={`Preço por hora, ${name}`}
                    placeholder="80,00"
                    value={b.price}
                    disabled={disabled}
                    onChange={(e) => patch(b.key, { price: e.target.value })}
                    className="w-20 rounded-lg border border-surface-border bg-surface-card px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                  <span className="text-xs text-slate-500">/hora</span>
                </label>
                <button
                  type="button"
                  aria-label="Remover faixa"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((x) => x.key !== b.key))}
                  className="rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-slate-300 shadow-sm shadow-black/20 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
