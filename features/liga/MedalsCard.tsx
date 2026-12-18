'use client'
// features/liga/MedalsCard.tsx
import { useState, useTransition } from 'react'
import { Card } from '@/components/ui/Card'
import { cn } from '@/lib/utils/cn'
import { medalsForScope, MEDAL_BY_KEY, type MedalDef } from '@/lib/liga/medals'
import { MEDAL_FAMILIES, familyOfKey, familyProgress, rarityText } from '@/lib/liga/medalTiers'
import { sportLabel } from '@/lib/arenas/sports'
import { loadMedalRarity } from './actions'
import { MedalIcon } from './MedalIcon'
import type { LigaMedal } from '@/types'

interface Props {
  medals: LigaMedal[]
  sport: string
  /** Valor atual de cada família (`familyValues`): é o que mede "quanto falta". */
  familyValues: Record<string, number>
}

/** Quantas bloqueadas mostrar como próximo objetivo. */
const PROXIMAS = 3

/**
 * Vitrine das medalhas.
 *
 * Conquistadas em destaque, e só TRÊS como próximo objetivo. A primeira versão listava o
 * catálogo inteiro numa grade: dava meia tela de ícones cinza, o que comunica "quanto você
 * ainda não tem" em vez de "o que você conquistou". Vitrine é troféu, não checklist.
 *
 * Medalhas de uma mesma família (10/50/100/250 aulas) aparecem como UMA, no nível mais alto
 * conquistado, e a próxima do mesmo grupo vira objetivo com barra de progresso. Tocar numa
 * conquistada abre o detalhe NA PÁGINA (nunca folha `fixed`: a Liga mora dentro do
 * PullToRefresh, cujo `transform` prenderia o modal), com a raridade lida sob demanda.
 */
export function MedalsCard({ medals, sport, familyValues }: Props) {
  const earnedKeys = new Set(medals.map((m) => `${m.medal_key}::${m.sport ?? ''}`))
  const scopeKey = (m: MedalDef) => `${m.key}::${m.scope === 'sport' ? sport : ''}`
  const isEarned = (m: MedalDef) => earnedKeys.has(scopeKey(m))

  const catalog = [...medalsForScope('sport'), ...medalsForScope('global')]
  const conquistadas = catalog.filter(isEarned)

  // Vitrine: da família só a medalha de maior nível; as soltas ficam todas.
  const highestOfFamily = new Set<string>()
  for (const f of MEDAL_FAMILIES) {
    const top = [...f.tiers].reverse().find((t) => earnedKeys.has(`${t.key}::${f.scope === 'sport' ? sport : ''}`))
    if (top) highestOfFamily.add(top.key)
  }
  const vitrine = conquistadas.filter((m) => !familyOfKey(m.key) || highestOfFamily.has(m.key))

  // Próximas: o degrau seguinte de cada família com progresso (mais perto primeiro) e, depois,
  // as medalhas soltas ainda não conquistadas.
  const familyNext = MEDAL_FAMILIES.map((f) => familyProgress(f, familyValues[f.id] ?? 0))
    .filter((p) => p.next)
    // O degrau seguinte só vale se o aluno de fato o ainda não tem (a sync pode estar um passo atrás).
    .filter((p) => !isEarned(MEDAL_BY_KEY.get(p.next!.key)!))
    .sort((a, b) => b.pct - a.pct)
  const looseNext = catalog.filter((m) => !familyOfKey(m.key) && !isEarned(m))
  const proximas = [
    ...familyNext.map((p) => ({ kind: 'familia' as const, p })),
    ...looseNext.map((def) => ({ kind: 'solta' as const, def })),
  ].slice(0, PROXIMAS)

  const [selected, setSelected] = useState<string | null>(null)
  const [rarity, setRarity] = useState<Record<string, string | null>>({})
  const [pending, startTransition] = useTransition()

  const open = (def: MedalDef) => {
    const key = scopeKey(def)
    if (selected === key) return setSelected(null)
    setSelected(key)
    if (key in rarity) return
    startTransition(async () => {
      const res = await loadMedalRarity(def.key, def.scope === 'sport' ? sport : null)
      setRarity((r) => ({ ...r, [key]: res.error ? null : rarityText(res.percent) }))
    })
  }
  const selectedDef = vitrine.find((m) => scopeKey(m) === selected) ?? null
  const selectedFamily = selectedDef ? familyOfKey(selectedDef.key) : null
  const selectedLevel = selectedFamily ? selectedFamily.tiers.findIndex((t) => t.key === selectedDef!.key) + 1 : 0

  return (
    <Card>
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-xs tracking-wide text-slate-400">MEDALHAS</p>
        <p className="text-xs text-slate-500">
          <span className="font-bold text-brand-500">{conquistadas.length}</span> de {catalog.length}
        </p>
      </div>

      {vitrine.length === 0 ? (
        <p className="mb-4 text-sm text-slate-300">
          Nenhuma ainda. A primeira chega na sua 10ª aula de {sportLabel(sport)}.
        </p>
      ) : (
        <ul className="no-scrollbar rail-fade -mx-4 mb-3 flex gap-3 overflow-x-auto px-4">
          {vitrine.map((medal) => {
            const family = familyOfKey(medal.key)
            const level = family ? family.tiers.findIndex((t) => t.key === medal.key) + 1 : 0
            return (
              <li key={scopeKey(medal)} className="w-[68px] shrink-0">
                <button
                  type="button"
                  onClick={() => open(medal)}
                  aria-expanded={selected === scopeKey(medal)}
                  aria-label={`${medal.label}${family ? `, nível ${level} de ${family.tiers.length}` : ''}`}
                  className="flex min-h-[44px] w-full flex-col items-center gap-1.5 text-center"
                >
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-gradient-to-br from-brand-400 via-brand-600 to-brand-800 shadow-lg shadow-brand-900/50">
                    <MedalIcon name={medal.icon} className="h-6 w-6 text-white" />
                    {family && (
                      <span className="absolute -bottom-1 -right-1 rounded-full border border-surface-border bg-surface px-1.5 text-[9px] font-bold leading-4 text-brand-400">
                        {level}/{family.tiers.length}
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] font-medium leading-tight text-slate-200">{medal.label}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selectedDef && (
        <div className="mb-4 rounded-xl border border-surface-border bg-surface p-3" role="region" aria-label={`Detalhe de ${selectedDef.label}`}>
          <p className="text-sm font-semibold text-white">{selectedDef.label}</p>
          <p className="mt-0.5 text-xs text-slate-300">{selectedDef.description}</p>
          {selectedFamily && (
            <p className="mt-1 text-xs text-brand-400">
              {selectedFamily.label}: nível {selectedLevel} de {selectedFamily.tiers.length}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-400">
            {selectedDef.key in rarity || rarity[scopeKey(selectedDef)] !== undefined
              ? (rarity[scopeKey(selectedDef)] ?? 'A raridade aparece quando a arena tiver mais alunos.')
              : pending
                ? 'Calculando raridade…'
                : ''}
          </p>
        </div>
      )}

      {proximas.length > 0 && (
        <>
          <p className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Próximas</p>
          <ul className="space-y-2">
            {proximas.map((item) => {
              if (item.kind === 'solta') {
                const medal = item.def
                return (
                  <li key={`p-${scopeKey(medal)}`} className="flex items-center gap-2.5">
                    <Locked icon={medal.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-300">{medal.label}</span>
                      <span className="block truncate text-[11px] text-slate-500">{medal.description}</span>
                    </span>
                  </li>
                )
              }
              const { p } = item
              const def = MEDAL_BY_KEY.get(p.next!.key)!
              const unit = p.next!.remaining === 1 ? p.family.unit.one : p.family.unit.other
              return (
                <li key={`p-${def.key}`} className="flex items-center gap-2.5">
                  <Locked icon={def.icon} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-slate-300">{def.label}</span>
                    <span className="block truncate text-[11px] text-slate-500">
                      Faltam {p.next!.remaining} {unit}
                    </span>
                    <span
                      role="progressbar"
                      aria-label={`Progresso para ${def.label}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={p.pct}
                      className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-border"
                    >
                      <span className="block h-full rounded-full bg-brand-500" style={{ width: `${p.pct}%` }} />
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}

function Locked({ icon }: { icon: string }) {
  return (
    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-surface-border bg-surface')}>
      <MedalIcon name={icon} className="h-4 w-4 text-slate-600" />
    </span>
  )
}
