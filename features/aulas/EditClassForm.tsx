'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { Input } from '@/components/ui/Input'
import { updateClass } from './class-form-actions'
import { useConfirmConflicts } from '@/features/espacos/useConfirmConflicts'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import { AUDIENCE_OPTIONS, audienceOf, decodeAudience, type Audience } from './classAudience'
import type { Class, Space } from '@/types'
import type { TeacherOption } from './teacherOptions'
import { SpaceSelect } from '@/features/espacos/SpaceSelect'

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const SELECT_CLS = 'w-full bg-surface border border-surface-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-brand-500'

interface Props {
  spaces: Space[]
  class_: Class
  orgSports: string[]
  isOwner: boolean
  teachers: TeacherOption[]
}

export function EditClassForm({ class_: c, orgSports, isOwner, teachers, spaces }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { confirmConflicts, dialog: conflictDialog } = useConfirmConflicts()

  // Mantém a modalidade já gravada visível mesmo se a academia parou de oferecê-la
  // — senão o select cairia em "Sem modalidade" e apagaria o dado ao salvar.
  const sportOptions =
    c.sport && !orgSports.includes(c.sport) ? [c.sport, ...orgSports] : orgSports

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPending(true)
    setError(null)
    const fd = new FormData(e.currentTarget)
    const { type, gender_restriction } = decodeAudience(fd.get('audience') as Audience)
    const teacherId = (fd.get('teacher_id') as string) || null
    const teacherValueReais = fd.get('teacher_class_value') as string
    const teacherSplit = fd.get('teacher_split_percent') as string
    const payload = {
      name: fd.get('name') as string,
      description: fd.get('description') as string,
      type,
      gender_restriction,
      sport: (fd.get('sport') as string) || null,
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time') as string,
      end_time: fd.get('end_time') as string,
      max_students: Number(fd.get('max_students')),
      court: Number(fd.get('court')),
      teacher_id: teacherId,
      teacher_class_value_cents: teacherId && teacherValueReais ? Math.round(Number(teacherValueReais) * 100) : null,
      teacher_split_percent: teacherId && teacherSplit ? Number(teacherSplit) : null,
    }
    let result = await updateClass(c.id, payload)
    if (result.conflicts?.length) {
      if (!(await confirmConflicts(result.conflicts))) { setPending(false); return }
      result = await updateClass(c.id, payload, { allowConflicts: true })
    }
    setPending(false)
    if (result.conflicts) return
    if (result.error) { setError(result.error); return }
    startNavigation()
    router.push('/admin/grade')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
      <div>
        <label className="text-sm text-slate-400 block mb-1">Nome da turma *</label>
        <Input name="name" required placeholder="Ex: Terça 18h · Intermediário" defaultValue={c.name} />
      </div>
      <div>
        <label className="text-sm text-slate-400 block mb-1">Descrição (opcional)</label>
        <Input name="description" placeholder="Detalhes ou observações" defaultValue={c.description ?? ''} />
      </div>
      <div>
        <label className="text-sm text-slate-400 block mb-1">Tipo</label>
        <select
          name="audience"
          required
          className={SELECT_CLS}
          defaultValue={audienceOf(c.type, c.gender_restriction)}
        >
          {AUDIENCE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <p className="text-xs text-slate-500 mt-1">
          Feminino/Masculino barram qualquer aluno do outro sexo, sem exceção.
        </p>
      </div>
      <div>
        <label className="text-sm text-slate-400 block mb-1">Modalidade</label>
        <select name="sport" className={SELECT_CLS} defaultValue={c.sport ?? ''}>
          <option value="">Sem modalidade</option>
          {sportOptions.map((slug) => (
            <option key={slug} value={slug}>{sportEmoji(slug)} {sportLabel(slug)}</option>
          ))}
        </select>
        <p className="text-xs text-slate-500 mt-1">
          Só identifica a turma. Não impede nenhum aluno de reservar.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="text-sm text-slate-400 block mb-1">Dia da semana</label>
          <select name="day_of_week" required className={SELECT_CLS} defaultValue={c.day_of_week}>
            {DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1">Espaço</label>
          <SpaceSelect name="court" spaces={spaces} defaultValue={c.court} required />
        </div>
      </div>
      {/* Ver ClassForm: dois `type="time"` não caberiam em colunas de ~69px. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="min-w-0">
          <label className="text-sm text-slate-400 block mb-1">Início *</label>
          <Input name="start_time" type="time" required defaultValue={c.start_time} />
        </div>
        <div className="min-w-0">
          <label className="text-sm text-slate-400 block mb-1">Fim *</label>
          <Input name="end_time" type="time" required defaultValue={c.end_time} />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label className="text-sm text-slate-400 block mb-1">Vagas *</label>
          <Input name="max_students" type="number" required min="1" max="20" defaultValue={c.max_students} />
        </div>
      </div>
      {isOwner && (
        <div className="rounded-lg border border-surface-border p-3 space-y-3">
          <p className="text-sm font-semibold text-white">Repasse (opcional)</p>
          <p className="text-xs text-slate-500">
            Defina um professor e um valor por aula pra calcular o repasse mensal. Deixe
            em branco se esta turma não tem repasse.
          </p>
          <div>
            <label className="text-sm text-slate-400 block mb-1">Professor</label>
            <select name="teacher_id" className={SELECT_CLS} defaultValue={c.teacher_id ?? ''}>
              <option value="">Sem professor</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-slate-400 block mb-1">Valor da aula (R$)</label>
              <Input
                name="teacher_class_value"
                type="number"
                min="0"
                step="0.01"
                placeholder="40.00"
                defaultValue={c.teacher_class_value_cents != null ? (c.teacher_class_value_cents / 100).toFixed(2) : ''}
              />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">% do professor</label>
              <Input
                name="teacher_split_percent"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={c.teacher_split_percent ?? 50}
              />
            </div>
          </div>
        </div>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}
      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Salvando...' : 'Salvar Alterações'}
        </Button>
        <Button type="button" variant="secondary" onClick={() => {
            startNavigation()
            router.push('/admin/grade')
          }}>
          Cancelar
        </Button>
      </div>
      {conflictDialog}
    </form>
  )
}
