'use client'
// features/espacos/SpaceForm.tsx
// Formulário de espaço (novo ou edição). As fotos sobem direto do navegador ao
// bucket público `space-images`, como a capa do day use; a action só grava a URL.
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SportsPicker } from '@/components/ui/SportsPicker'
import { createClient } from '@/lib/supabase/client'
import { compressImage } from '@/lib/utils/compressImage'
import type { OpeningHours, Space, SpaceKind } from '@/types'
import { createSpace, updateSpace } from './actions'

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

interface DayRow { open: boolean; from: string; to: string }

function rowsFrom(h: OpeningHours | undefined): DayRow[] {
  return DAYS.map((_, d) => {
    const v = h?.[String(d) as keyof OpeningHours]
    return v ? { open: true, from: v[0], to: v[1] } : { open: false, from: '06:00', to: '22:00' }
  })
}

function hoursFrom(rows: DayRow[]): OpeningHours {
  // Nenhum dia aberto = "sem horário cadastrado" = `{}`. Um objeto com os sete dias nulos
  // diria "cadastrado e fechado o tempo todo", e o aluguel (rentalWindow) não ofereceria
  // horário nenhum, enquanto `{}` deixa só as faixas de preço decidirem.
  if (!rows.some((r) => r.open)) return {}
  const out: OpeningHours = {}
  rows.forEach((r, d) => {
    out[String(d) as keyof OpeningHours] = r.open ? [r.from, r.to] : null
  })
  return out
}

const selectCls =
  'rounded-lg bg-surface-card border border-surface-border px-2 py-1.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-brand-500'

export function SpaceForm({
  orgId,
  space,
  sportOptions,
  onDone,
  onCancel,
}: {
  orgId: string
  space?: Space
  sportOptions: string[]
  onDone: () => void
  onCancel: () => void
}) {
  const [kind, setKind] = useState<SpaceKind>(space?.kind ?? 'court')
  const [name, setName] = useState(space?.name ?? '')
  const [sports, setSports] = useState<string[]>(space?.sports ?? [])
  const [covered, setCovered] = useState(space?.covered ?? false)
  const [lighting, setLighting] = useState(space?.lighting ?? false)
  const [capacity, setCapacity] = useState(space?.capacity_people != null ? String(space.capacity_people) : '')
  const [rows, setRows] = useState<DayRow[]>(rowsFrom(space?.opening_hours))
  const [photo, setPhoto] = useState<string | null>(space?.photo_url ?? null)
  const [photo360, setPhoto360] = useState<string | null>(space?.photo_360_url ?? null)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [isPending, startTransition] = useTransition()

  function setRow(d: number, patch: Partial<DayRow>) {
    setRows((prev) => prev.map((r, i) => (i === d ? { ...r, ...patch } : r)))
  }

  function copyToAll() {
    const first = rows.find((r) => r.open) ?? rows[0]
    setRows(rows.map(() => ({ ...first })))
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>, is360: boolean) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      const small = await compressImage(file, is360 ? { maxSide: 4096 } : {})
      if (small.size > 8 * 1024 * 1024) { setError('Imagem muito grande. Use até 8 MB.'); return }
      const supabase = createClient()
      const ext = (small.name.split('.').pop() ?? 'jpg').toLowerCase()
      const path = `${orgId}/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('space-images').upload(path, small)
      if (upErr) { setError('Erro ao enviar a imagem. Tente de novo.'); return }
      const url = supabase.storage.from('space-images').getPublicUrl(path).data.publicUrl
      if (is360) setPhoto360(url)
      else setPhoto(url)
    } finally {
      setUploading(false)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const input = {
      kind,
      name,
      sports: kind === 'court' ? sports : [],
      covered: kind === 'court' && covered,
      lighting: kind === 'court' && lighting,
      capacity_people: kind === 'other' && capacity.trim() ? Number(capacity) : null,
      opening_hours: hoursFrom(rows),
      photo_url: photo,
      photo_360_url: photo360,
    }
    startTransition(async () => {
      const r = space ? await updateSpace(space.id, input) : await createSpace(input)
      if (r.error) { setError(r.error); return }
      onDone()
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-base font-semibold text-white">{space ? 'Editar espaço' : 'Novo espaço'}</h2>

      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-slate-300">Tipo</span>
        <div className="flex gap-2">
          {(['court', 'other'] as const).map((k) => (
            <Button
              key={k}
              type="button"
              size="sm"
              variant={kind === k ? 'primary' : 'secondary'}
              onClick={() => setKind(k)}
            >
              {k === 'court' ? 'Quadra' : 'Outro espaço'}
            </Button>
          ))}
        </div>
      </div>

      <Input
        label="Nome"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        placeholder={kind === 'court' ? 'Quadra 1' : 'Churrasqueira'}
        required
      />

      {kind === 'court' ? (
        <>
          <SportsPicker
            value={sports}
            onChange={setSports}
            options={sportOptions}
            allowCustom={false}
            label="Modalidades que cabem nesta quadra"
          />
          <div className="flex flex-wrap gap-4 text-sm text-slate-200">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={covered} onChange={(e) => setCovered(e.target.checked)} /> Coberta
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={lighting} onChange={(e) => setLighting(e.target.checked)} /> Com iluminação
            </label>
          </div>
        </>
      ) : (
        <Input
          label="Capacidade (pessoas)"
          type="number"
          inputMode="numeric"
          min={1}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
        />
      )}

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-300">Horário de funcionamento</legend>
        {rows.map((r, d) => (
          <div key={d} className="flex flex-wrap items-center gap-2">
            <label className="flex w-24 shrink-0 items-center gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={r.open} onChange={(e) => setRow(d, { open: e.target.checked })} />
              {DAYS[d]}
            </label>
            {r.open ? (
              <>
                <input
                  type="time"
                  aria-label={`Abre ${DAYS[d]}`}
                  className={selectCls}
                  value={r.from}
                  onChange={(e) => setRow(d, { from: e.target.value })}
                />
                <span className="text-slate-500">às</span>
                <input
                  type="time"
                  aria-label={`Fecha ${DAYS[d]}`}
                  className={selectCls}
                  value={r.to}
                  onChange={(e) => setRow(d, { to: e.target.value })}
                />
              </>
            ) : (
              <span className="text-xs text-slate-500">Fechado</span>
            )}
          </div>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={copyToAll}>
          Copiar o primeiro dia aberto para todos os dias
        </Button>
      </fieldset>

      <ImageField label="Foto" url={photo} onPick={(e) => upload(e, false)} onRemove={() => setPhoto(null)} disabled={uploading} />
      <ImageField
        label="Foto 360°"
        url={photo360}
        onPick={(e) => upload(e, true)}
        onRemove={() => setPhoto360(null)}
        disabled={uploading}
        hint="Precisa ser uma foto panorâmica na proporção 2:1 (o dobro de largura em relação à altura)."
      />

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={isPending} disabled={uploading}>
          {uploading ? 'Enviando imagem…' : 'Salvar'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}

function ImageField({
  label,
  url,
  hint,
  disabled,
  onPick,
  onRemove,
}: {
  label: string
  url: string | null
  hint?: string
  disabled: boolean
  onPick: (e: React.ChangeEvent<HTMLInputElement>) => void
  onRemove: () => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-slate-300">{label}</span>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="max-h-48 w-full rounded-lg bg-black/20 object-contain" />
      )}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={onPick}
          disabled={disabled}
          className="min-w-0 max-w-full text-xs text-slate-300"
        />
        {url && (
          <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
            Remover
          </Button>
        )}
      </div>
    </div>
  )
}
