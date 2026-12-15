'use client'
// features/aluguel/RentalOrgSettingsForm.tsx
// O que vale para a academia inteira: desconto de aluno com plano e até quantos dias à
// frente se reserva.
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { updateRentalOrgSettings } from './adminActions'

export function RentalOrgSettingsForm({ studentDiscountPct, horizonDays }: { studentDiscountPct: number; horizonDays: number }) {
  const [pct, setPct] = useState(String(studentDiscountPct))
  const [horizon, setHorizon] = useState(String(horizonDays))
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  function save() {
    setMessage(null)
    startTransition(async () => {
      const r = await updateRentalOrgSettings({ studentDiscountPct: Number(pct), horizonDays: Number(horizon) })
      setMessage(r.error ? { ok: false, text: r.error } : { ok: true, text: 'Salvo.' })
    })
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
        <Input
          label="Desconto para aluno com plano (%)"
          hint="0 desliga. Vale só para quem tem plano ativo nesta arena."
          inputMode="numeric"
          value={pct}
          onChange={(e) => setPct(e.target.value)}
        />
        <Input
          label="Reservar até quantos dias à frente"
          hint="De 1 a 120 dias."
          inputMode="numeric"
          value={horizon}
          onChange={(e) => setHorizon(e.target.value)}
        />
      </div>
      {message && (
        <p role="status" className={message.ok ? 'text-sm text-green-400' : 'text-sm text-red-400'}>{message.text}</p>
      )}
      <Button type="button" onClick={save} loading={isPending}>Salvar</Button>
    </div>
  )
}
