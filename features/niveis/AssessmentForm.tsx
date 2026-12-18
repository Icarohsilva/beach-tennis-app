'use client'
// features/niveis/AssessmentForm.tsx
// Formulário de avaliação técnica na ficha do aluno (dono e professor). Notas de 1 a 5 por
// habilidade da modalidade, comentário curto e, opcionalmente, o nível novo do aluno.
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { skillsFor, MAX_ASSESSMENT_NOTES } from '@/lib/niveis/skills'
import { LEVEL_ORDER, levelLabel } from '@/lib/torneios/sportProfile'
import { sportLabel } from '@/lib/arenas/sports'
import { saveAssessment } from './assessmentActions'
import type { StudentLevel } from '@/types'

interface Props {
  studentId: string
  /** Modalidades que o aluno pratica; se vazio, as da academia. */
  sports: string[]
  currentLevel: StudentLevel
}

const FIELD =
  'min-h-[44px] w-full min-w-0 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none'

export function AssessmentForm({ studentId, sports, currentLevel }: Props) {
  const router = useRouter()
  const [sport, setSport] = useState(sports[0] ?? '')
  const [scores, setScores] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState('')
  const [level, setLevel] = useState<StudentLevel | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startTransition] = useTransition()

  const skills = useMemo(() => skillsFor(sport), [sport])

  function submit() {
    setError(null)
    setSaved(false)
    startTransition(async () => {
      const res = await saveAssessment({ studentId, sport, scores, notes, levelSet: level || null })
      if (res.error) return setError(res.error)
      setSaved(true)
      setScores({})
      setNotes('')
      setLevel('')
      router.refresh()
    })
  }

  if (sports.length === 0) {
    return <p className="text-sm text-slate-400">Cadastre a modalidade do aluno (ou da academia) para avaliar.</p>
  }

  return (
    <div className="space-y-4">
      {sports.length > 1 && (
        <label className="block space-y-1">
          <span className="text-xs text-slate-400">Modalidade</span>
          <select
            className={FIELD}
            value={sport}
            onChange={(e) => {
              setSport(e.target.value)
              setScores({})
            }}
          >
            {sports.map((s) => (
              <option key={s} value={s}>
                {sportLabel(s)}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
        {skills.map((s) => (
          <label key={s.key} className="block min-w-0 space-y-1">
            <span className="block truncate text-xs text-slate-400">{s.label}</span>
            <select
              className={FIELD}
              value={scores[s.key] ?? ''}
              onChange={(e) => setScores((prev) => ({ ...prev, [s.key]: e.target.value }))}
            >
              <option value="">Sem nota</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-slate-400">Nível do aluno (opcional)</span>
        <select className={FIELD} value={level} onChange={(e) => setLevel(e.target.value as StudentLevel | '')}>
          <option value="">Manter o atual ({levelLabel(currentLevel, sport)})</option>
          {LEVEL_ORDER.map((l) => (
            <option key={l} value={l}>
              {levelLabel(l, sport)}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-slate-400">Comentário (opcional, até {MAX_ASSESSMENT_NOTES} letras)</span>
        <textarea
          className={`${FIELD} resize-y`}
          rows={3}
          maxLength={MAX_ASSESSMENT_NOTES}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {saved && <p role="status" className="text-sm text-green-400">Avaliação salva.</p>}

      <Button type="button" onClick={submit} loading={pending} className="w-full xs:w-auto">
        Salvar avaliação
      </Button>
    </div>
  )
}
