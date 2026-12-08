'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { Input } from '@/components/ui/Input'
import { createClass } from './class-form-actions'
import { useConfirmConflicts } from '@/features/espacos/useConfirmConflicts'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import { AUDIENCE_OPTIONS, decodeAudience, type Audience } from './classAudience'
import type { TeacherOption } from './teacherOptions'
import { SpaceSelect } from '@/features/espacos/SpaceSelect'
import type { Space } from '@/types'

const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const SELECT_CLS = 'w-full bg-surface border border-surface-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-1 focus:ring-brand-500'

interface ClassFormProps {
  spaces: Space[]
  orgSports: string[]
  isOwner: boolean
  teachers: TeacherOption[]
}

export function ClassForm({ orgSports, isOwner, teachers, spaces }: ClassFormProps) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { confirmConflicts, dialog: conflictDialog } = useConfirmConflicts()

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
    let result = await createClass(payload)
    if (result.conflicts?.length) {
      if (!(await confirmConflicts(result.conflicts))) { setPending(false); return }
      result = await createClass(payload, { allowConflicts: true })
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
        <Input name="name" required placeholder="Ex: Terça 18h · Intermediário" />
      </div>
      <div>
        <label className="text-sm text-slate-400 block mb-1">Descrição (opcional)</label>
        <Input name="description" placeholder="Detalhes ou observações" />
      </div>
      <div>
        <label className="text-sm text-slate-400 block mb-1">Tipo</label>
        <select name="audience" required className={SELECT_CLS} defaultValue="livre">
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
        <select name="sport" className={SELECT_CLS} defaultValue="">
          <option value="">Sem modalidade</option>
          {orgSports.map((slug) => (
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
          <select name="day_of_week" required className={SELECT_CLS}>
            {DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="text-sm text-slate-400 block mb-1">Espaço</label>
          <SpaceSelect name="court" spaces={spaces} required />
        </div>
      </div>
      {/* 2 colunas em celular: o controle nativo `type="time"` do iOS tem largura
          mínima intrínseca de ~95-110px que `w-full` não encolhe, então três deles
          numa coluna de ~69px estouravam o card e davam rolagem horizontal na
          página. Início e Fim ficam lado a lado (é como se leem) e Vagas ocupa a
          linha de baixo. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="min-w-0">
          <label className="text-sm text-slate-400 block mb-1">Início *</label>
          <Input name="start_time" type="time" required />
        </div>
        <div className="min-w-0">
          <label className="text-sm text-slate-400 block mb-1">Fim *</label>
          <Input name="end_time" type="time" required />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label className="text-sm text-slate-400 block mb-1">Vagas *</label>
          <Input name="max_students" type="number" required min="1" max="20" defaultValue="8" />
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
            <select name="teacher_id" className={SELECT_CLS} defaultValue="">
              <option value="">Sem professor</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-slate-400 block mb-1">Valor da aula (R$)</label>
              <Input name="teacher_class_value" type="number" min="0" step="0.01" placeholder="40.00" />
            </div>
            <div>
              <label className="text-sm text-slate-400 block mb-1">% do professor</label>
              <Input name="teacher_split_percent" type="number" min="0" max="100" step="1" defaultValue="50" />
            </div>
          </div>
        </div>
      )}

      {error && <p className="text-red-400 text-sm">{error}</p>}
      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Criando...' : 'Criar Turma'}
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
