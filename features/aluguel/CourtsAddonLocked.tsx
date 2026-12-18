// features/aluguel/CourtsAddonLocked.tsx
// O aviso das telas do aluguel quando a academia não tem o adicional de quadras.
import { Lock } from 'lucide-react'
import { COURTS_ADDON_REQUIRED_MESSAGE } from '@/lib/billing/courtsAddon'

export function CourtsAddonLocked() {
  return (
    <div className="rounded-xl border border-surface-border bg-surface-card p-5 text-center">
      <Lock className="mx-auto mb-2 h-6 w-6 text-brand-400" aria-hidden />
      <h2 className="text-base font-semibold text-white">Aluguel de quadras é um adicional</h2>
      <p className="mt-1 text-sm text-slate-400">{COURTS_ADDON_REQUIRED_MESSAGE}</p>
    </div>
  )
}
