// Seletor de espaço dos formulários. Valor = número do espaço (as colunas
// `court` seguem numéricas). Sem 'use client': só marcação, serve nos dois lados.
// Quais espaços aparecem é regra de lib/espacos/spaceOptions.ts, a mesma que a agenda usa
// para aceitar um arrasto.
import { spaceLabel } from '@/lib/espacos/spaceLabel'
import { fallbackNumbers, isCourtOption } from '@/lib/espacos/spaceOptions'
import type { Space } from '@/types'

const SELECT_CLS =
  'w-full bg-surface border border-surface-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-brand-500'

interface Props {
  name: string
  /** Para o `<label htmlFor>` do formulário. */
  id?: string
  /**
   * O cadastro INTEIRO da academia (`listSpaces(..., { includeInactive: true })`): o seletor
   * filtra sozinho, e precisa dos inativos para saber que números já estão tomados.
   */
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
  id,
  spaces,
  defaultValue,
  allowInherit,
  required,
  value,
  onChange,
}: Props) {
  const courts = spaces.filter(isCourtOption)
  // Espaço atual inativo (ou que não é quadra) continua selecionável: salvar
  // não pode trocar a quadra em silêncio.
  const current =
    defaultValue != null && !courts.some((s) => s.number === defaultValue)
      ? spaces.find((s) => s.number === defaultValue)
      : undefined
  // Nenhuma quadra ativa: o seletor não pode ficar vazio. Oferece números que nenhum espaço
  // usa (a primeira gravação cria "Espaço N") e diz onde cadastrar de verdade.
  const fallback = courts.length === 0 && !current ? fallbackNumbers(spaces.map((s) => s.number)) : []

  const controlled = value !== undefined
  return (
    <>
      <select
        id={id}
        name={name}
        required={required && !allowInherit}
        className={SELECT_CLS}
        {...(controlled
          ? { value, onChange: (e) => onChange?.(e.target.value) }
          : { defaultValue: defaultValue ?? (allowInherit ? '' : undefined) })}
      >
        {allowInherit && <option value="">{allowInherit.label}</option>}
        {fallback.map((n) => (
          <option key={`livre-${n}`} value={n}>{spaceLabel(new Map(), n)}</option>
        ))}
        {current && (
          <option value={current.number}>{current.name} (inativo)</option>
        )}
        {courts.map((s) => (
          <option key={s.id} value={s.number}>{s.name}</option>
        ))}
      </select>
      {fallback.length > 0 && (
        <p className="mt-1 text-xs text-slate-400">Cadastre os espaços em Agenda de quadras › Espaços.</p>
      )}
    </>
  )
}
