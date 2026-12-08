// Seletor de espaço dos formulários. Valor = número do espaço (as colunas
// `court` seguem numéricas). Sem 'use client': só marcação, serve nos dois lados.
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import type { Space } from '@/types'

const SELECT_CLS =
  'w-full bg-surface border border-surface-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-brand-500'

interface Props {
  name: string
  spaces: Space[]
  defaultValue?: number | null
  /** Primeira opção com valor '' (ex.: override da sessão: "da turma (Quadra Central)"). */
  allowInherit?: { label: string }
  required?: boolean
  /** Controlado (SessionOverrideForm); sem isto o select é não-controlado. */
  value?: string
  onChange?: (value: string) => void
}

export function SpaceSelect({
  name,
  spaces,
  defaultValue,
  allowInherit,
  required,
  value,
  onChange,
}: Props) {
  const courts = spaces.filter((s) => s.kind === 'court' && s.is_active)
  // Espaço atual inativo (ou que não é quadra) continua selecionável: salvar
  // não pode trocar a quadra em silêncio.
  const current =
    defaultValue != null && !courts.some((s) => s.number === defaultValue)
      ? spaces.find((s) => s.number === defaultValue)
      : undefined
  const empty = courts.length === 0 && !current

  const controlled = value !== undefined
  return (
    <select
      name={name}
      required={required && !allowInherit}
      className={SELECT_CLS}
      {...(controlled
        ? { value, onChange: (e) => onChange?.(e.target.value) }
        : { defaultValue: defaultValue ?? (allowInherit ? '' : undefined) })}
    >
      {allowInherit && <option value="">{allowInherit.label}</option>}
      {empty && <option value="1">{spaceLabel(new Map(), 1)}</option>}
      {current && (
        <option value={current.number}>{current.name} (inativo)</option>
      )}
      {courts.map((s) => (
        <option key={s.id} value={s.number}>{s.name}</option>
      ))}
    </select>
  )
}
