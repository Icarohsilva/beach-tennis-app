// features/niveis/AssessmentList.tsx
// As avaliações técnicas de um aluno, da mais recente à mais antiga, com a última de cada
// modalidade em destaque. Só desenha: nada de leitura aqui, serve ao aluno (Perfil › Minha
// avaliação) e à ficha do admin.
import { skillsFor, averageScore } from '@/lib/niveis/skills'
import { levelLabel } from '@/lib/torneios/sportProfile'
import { sportLabel } from '@/lib/arenas/sports'
import { formatDate } from '@/lib/utils/dateHelpers'
import type { AssessmentView } from './queries'

function ScoreBar({ label, score }: { label: string; score: number }) {
  return (
    <li className="flex items-center gap-2">
      <span className="w-28 min-w-0 shrink-0 truncate text-xs text-slate-300">{label}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={5}
        aria-valuenow={score}
        className="flex h-1.5 min-w-0 flex-1 gap-0.5"
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= score ? 'h-full flex-1 rounded-full bg-brand-500' : 'h-full flex-1 rounded-full bg-surface-border'} />
        ))}
      </span>
      <span className="w-4 shrink-0 text-right text-xs font-bold text-white">{score}</span>
    </li>
  )
}

function Card({ a, highlight }: { a: AssessmentView; highlight: boolean }) {
  const skills = skillsFor(a.sport).filter((s) => a.scores[s.key] !== undefined)
  const avg = averageScore(a.scores)
  return (
    <article className="rounded-xl border border-surface-border bg-surface-card p-4" aria-label={`Avaliação de ${sportLabel(a.sport)} em ${formatDate(a.assessedOn)}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">{sportLabel(a.sport)}</p>
          <p className="text-xs text-slate-400">
            {formatDate(a.assessedOn)}
            {a.evaluatorName ? ` · ${a.evaluatorName}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {avg !== null && <p className="text-lg font-extrabold leading-none text-brand-400">{avg.toFixed(1).replace('.', ',')}</p>}
          {highlight && <p className="mt-1 text-[10px] font-semibold uppercase text-slate-500">Mais recente</p>}
        </div>
      </header>
      <ul className="mt-3 space-y-1.5">
        {skills.map((s) => (
          <ScoreBar key={s.key} label={s.label} score={a.scores[s.key]} />
        ))}
      </ul>
      {a.levelSet && (
        <p className="mt-3 text-xs text-brand-400">Nível definido: {levelLabel(a.levelSet, a.sport)}</p>
      )}
      {a.notes && <p className="mt-2 whitespace-pre-line break-words text-xs text-slate-300">{a.notes}</p>}
    </article>
  )
}

export function AssessmentList({ items, emptyText }: { items: AssessmentView[]; emptyText: string }) {
  if (items.length === 0) return <p className="text-sm text-slate-400">{emptyText}</p>
  // A mais recente de cada modalidade ganha o selo: é a que vale para o nível de hoje.
  const latest = new Set<string>()
  const seen = new Set<string>()
  for (const a of items) {
    if (!seen.has(a.sport)) {
      seen.add(a.sport)
      latest.add(a.id)
    }
  }
  return (
    <div className="space-y-3">
      {items.map((a) => (
        <Card key={a.id} a={a} highlight={latest.has(a.id)} />
      ))}
    </div>
  )
}
