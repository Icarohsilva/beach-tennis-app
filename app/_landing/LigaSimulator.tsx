'use client'
// app/_landing/LigaSimulator.tsx
//
// O visitante monta uma temporada e vê o que o motor da Liga pagaria. Cada
// número vem de lib/landing/ligaSimulator.ts (que usa as funções reais do
// app); nenhum peso é digitado aqui. A divisão aparece como regra de posição
// ("os N primeiros sobem"), porque é assim que o app promove.
import { useId, useState } from 'react'
import s from './liga-simulator.module.css'
import {
  ladderCutNotes,
  simulateSeason,
  SIMULATOR_LIMITS,
  type SimulatorInput,
} from '@/lib/landing/ligaSimulator'

const INICIAL: SimulatorInput = { classes: 12, streakWeeks: 4, tournaments: 1, wins: 0 }

export function LigaSimulator() {
  const [v, setV] = useState<SimulatorInput>(INICIAL)
  const id = useId()
  const r = simulateSeason(v)
  const wins = r.rows.find((x) => x.key === 'wins')?.count ?? 0

  const set = (patch: Partial<SimulatorInput>) => setV((cur) => ({ ...cur, ...patch }))

  return (
    <div className={s.sim} aria-labelledby={`${id}-t`}>
      <div className={s.controls}>
        <h3 id={`${id}-t`} className={s.title}>Monte uma temporada</h3>
        <p className={s.sub}>Mexa nos controles e veja quanto o aluno soma, do jeito que o sistema calcula.</p>

        <Range
          id={`${id}-classes`}
          label="Aulas com presença"
          value={v.classes}
          {...SIMULATOR_LIMITS.classes}
          onChange={(n) => set({ classes: n })}
        />
        <Range
          id={`${id}-streak`}
          label="Semanas seguidas sem faltar"
          value={v.streakWeeks}
          {...SIMULATOR_LIMITS.streakWeeks}
          onChange={(n) => set({ streakWeeks: n })}
        />
        <Range
          id={`${id}-tournaments`}
          label="Torneios disputados"
          value={v.tournaments}
          {...SIMULATOR_LIMITS.tournaments}
          onChange={(n) => set({ tournaments: n })}
        />
        <Range
          id={`${id}-wins`}
          label="Torneios vencidos"
          value={wins}
          min={0}
          max={v.tournaments}
          onChange={(n) => set({ wins: n })}
        />
      </div>

      <div className={s.result} aria-live="polite">
        <div className={s.total}>
          <span className={s.totalValue}>{r.total}</span>
          <span className={s.totalUnit}>pontos na temporada</span>
        </div>

        <ul className={s.rows}>
          {r.rows.map((row) => (
            <li key={row.key} className={s.row}>
              <span className={s.rowLabel}>{row.label}</span>
              <span className={s.rowValue}>{row.points}</span>
            </li>
          ))}
        </ul>

        <div className={s.medals}>
          <span className={s.medalsTitle}>Medalhas conquistadas</span>
          {r.medals.length === 0 ? (
            <span className={s.medalsEmpty}>Nenhuma ainda. Aumente as presenças e a sequência.</span>
          ) : (
            <ul className={s.medalList}>
              {r.medals.map((m) => (
                <li key={m} className={s.medal}>{m}</li>
              ))}
            </ul>
          )}
          <span className={s.medalsNote}>Medalha não vale ponto, vale orgulho.</span>
        </div>

        <ul className={s.cuts}>
          {ladderCutNotes().map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <p className={s.fine}>Pesos de fábrica. Cada arena pode ajustar os dela, e as promoções acontecem no fechamento da temporada.</p>
      </div>
    </div>
  )
}

function Range(props: {
  id: string
  label: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  const { id, label, value, min, max, onChange } = props
  return (
    <div className={s.field}>
      <label htmlFor={id} className={s.fieldLabel}>
        <span>{label}</span>
        <output htmlFor={id} className={s.fieldValue}>{value}</output>
      </label>
      <input
        id={id}
        className={s.range}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={max === min}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}
