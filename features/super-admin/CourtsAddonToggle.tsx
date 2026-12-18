'use client'
// features/super-admin/CourtsAddonToggle.tsx
// Interruptor do adicional de quadras (aluguel) por academia, como cortesia.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { setCourtsAddonComped } from '@/features/super-admin/actions'

const STATUS_LABEL: Record<string, string> = {
  none: 'Desligado',
  comped: 'Liberado (cortesia)',
  trial: 'Em teste',
  active: 'Ativo (pago)',
  cancelled: 'Revogado',
}

export function CourtsAddonToggle({ orgId, status }: { orgId: string; status: string }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  // Cobrança de verdade (trial/ativo) não se mexe por cortesia: a fase de cobrança manda.
  const billed = status === 'trial' || status === 'active'
  const on = status === 'comped'

  async function toggle() {
    setError(null)
    const { ok, text } = await confirm({
      title: on ? 'Revogar o adicional de quadras?' : 'Liberar o adicional de quadras?',
      message: on
        ? 'A academia deixa de poder criar novas reservas de quadra. Aluguéis já feitos continuam valendo.'
        : 'A academia passa a poder vender o aluguel de quadras, sem cobrança (cortesia).',
      confirmLabel: on ? 'Revogar' : 'Liberar',
      destructive: on,
      input: { label: 'Observação (vai para a auditoria)', required: false },
    })
    if (!ok) return
    startTransition(async () => {
      const res = await setCourtsAddonComped(orgId, !on, text)
      if (res.error) {
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-surface-border pt-4 xs:flex-row xs:items-center xs:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">Adicional de quadras</p>
        <p className="text-xs text-slate-400">{STATUS_LABEL[status] ?? status}</p>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-300">
            {error}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant={on ? 'ghost' : 'primary'}
        disabled={isPending || billed}
        onClick={toggle}
        className="shrink-0"
      >
        {on ? 'Revogar cortesia' : 'Liberar como cortesia'}
      </Button>
      {dialog}
    </div>
  )
}
