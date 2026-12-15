'use client'
// features/aluguel/CouponsPanel.tsx
// Cupons de desconto do aluguel: lista (código, desconto, validade, usos, ativo) e formulário.
// Cupom não se apaga: desativar preserva o histórico dos aluguéis que o usaram.
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { formatBRL } from '@/lib/aluguel/reservarView'
import { createRentalCoupon, setRentalCouponActive } from './adminActions'
import type { RentalCouponRow } from './settingsQuery'

function discountLabel(c: Pick<RentalCouponRow, 'kind' | 'value'>): string {
  return c.kind === 'percent' ? `${c.value}%` : formatBRL(c.value)
}

function fmtDate(d: string): string {
  const [y, m, day] = d.split('-')
  return `${day}/${m}/${y}`
}

function validityLabel(c: Pick<RentalCouponRow, 'valid_from' | 'valid_until'>): string {
  if (c.valid_from && c.valid_until) return `${fmtDate(c.valid_from)} a ${fmtDate(c.valid_until)}`
  if (c.valid_from) return `a partir de ${fmtDate(c.valid_from)}`
  if (c.valid_until) return `até ${fmtDate(c.valid_until)}`
  return 'sem prazo'
}

export function CouponsPanel({ coupons }: { coupons: RentalCouponRow[] }) {
  const [code, setCode] = useState('')
  const [kind, setKind] = useState<'percent' | 'fixed'>('percent')
  const [value, setValue] = useState('')
  const [from, setFrom] = useState('')
  const [until, setUntil] = useState('')
  const [maxUses, setMaxUses] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function create(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    // percentual: número inteiro; valor fixo: reais -> centavos
    const raw = parseFloat(value.replace(/\./g, '').replace(',', '.'))
    const v = kind === 'percent' ? Math.round(raw) : Math.round(raw * 100)
    startTransition(async () => {
      const r = await createRentalCoupon({
        code,
        kind,
        value: Number.isFinite(v) ? v : 0,
        validFrom: from || null,
        validUntil: until || null,
        maxUses: maxUses.trim() ? Number(maxUses) : null,
      })
      if (r.error) { setError(r.error); return }
      setCode(''); setValue(''); setFrom(''); setUntil(''); setMaxUses('')
    })
  }

  function toggle(c: RentalCouponRow) {
    setError(null)
    startTransition(async () => {
      const r = await setRentalCouponActive(c.id, !c.is_active)
      if (r.error) setError(r.error)
    })
  }

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="space-y-3 rounded-xl border border-surface-border bg-surface-card p-4">
        <h2 className="text-base font-semibold text-white">Novo cupom</h2>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
          <Input label="Código" placeholder="VERAO10" value={code} onChange={(e) => setCode(e.target.value)} maxLength={24} />
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium text-slate-300">Tipo de desconto</span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={kind === 'percent' ? 'primary' : 'secondary'} onClick={() => setKind('percent')}>Em %</Button>
              <Button type="button" size="sm" variant={kind === 'fixed' ? 'primary' : 'secondary'} onClick={() => setKind('fixed')}>Em R$</Button>
            </div>
          </div>
          <Input
            label={kind === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'}
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <Input label="Máximo de usos" hint="Vazio = sem limite." inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
          <Input label="Vale a partir de" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Vale até" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <Button type="submit" loading={isPending}>Criar cupom</Button>
      </form>

      {coupons.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhum cupom ainda.</p>
      ) : (
        <ul className="space-y-2">
          {coupons.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-xl border border-surface-border bg-surface-card p-3 xs:flex-row xs:items-center xs:justify-between">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold text-white">
                  <span className="break-all">{c.code}</span>
                  {!c.is_active && <Badge variant="warning">Desativado</Badge>}
                </p>
                <p className="text-xs text-slate-400">
                  {discountLabel(c)} de desconto · {validityLabel(c)} · {c.uses}/{c.max_uses ?? '∞'} usos
                </p>
              </div>
              <Button type="button" size="sm" variant={c.is_active ? 'secondary' : 'primary'} disabled={isPending} onClick={() => toggle(c)} className="shrink-0">
                {c.is_active ? 'Desativar' : 'Ativar'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
