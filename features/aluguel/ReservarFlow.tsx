'use client'
// features/aluguel/ReservarFlow.tsx
// Fluxo público de reserva: modalidade -> dia -> duração -> horário -> espaço -> checkout.
// Chips de seleção: controle de escolha, não ação. Por isso são <button type="button"> com
// aria-pressed (o mesmo padrão de TournamentFilters e ArenaWeek) e não <Button>; as ações
// (Pagar, Aplicar, Entrar) usam <Button> no RentalCheckout.
// A seleção vive na URL (history.replaceState, sem novo render do servidor) para o login e o cadastro voltarem ao mesmo ponto.
import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { Card } from '@/components/ui/Card'
import { cn } from '@/lib/utils/cn'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import { formatDate } from '@/lib/utils/dateHelpers'
import { addDaysStr } from '@/lib/utils/gridSchedule'
import { formatBRL, selectionUrl, type ReservarSelection } from '@/lib/aluguel/reservarView'
import { getAvailabilityAction } from './bookActions'
import { RentalCheckout } from './RentalCheckout'
import type { StartOption } from './availabilityQuery'

export type { ReservarSelection }

interface Props {
  slug: string
  orgName: string
  sports: string[]
  durations: number[]
  initial: ReservarSelection
  /** Hoje em BRT e o horizonte de reserva da academia (dias). */
  today: string
  horizonDays: number
  loggedIn: boolean
  /** Só da bancada responsiva (app/dev/responsivo): horários fixos, sem consultar o servidor. */
  previewOptions?: StartOption[]
}

const QUICK_DAYS = 14

const chip = (on: boolean) => cn(
  'rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
  on
    ? 'border-brand-500 bg-brand-500/20 text-white'
    : 'border-surface-border bg-surface-card text-slate-300 hover:border-brand-600/60',
)

function SpacePhoto({ url, alt }: { url: string; alt: string }) {
  let host = ''
  try { host = new URL(url).hostname } catch { /* URL inválida cai no <img> */ }
  // next/image só com host conhecido (next.config.js: *.supabase.co); outro host quebraria a página.
  if (host.endsWith('.supabase.co')) {
    return <Image src={url} alt={alt} width={96} height={72} className="h-[72px] w-24 shrink-0 rounded-lg object-cover" />
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} width={96} height={72} className="h-[72px] w-24 shrink-0 rounded-lg object-cover" />
}

export function ReservarFlow({ slug, orgName, sports, durations, initial, today, horizonDays, loggedIn, previewOptions }: Props) {
  const [sel, setSel] = useState<ReservarSelection>(initial)
  const [options, setOptions] = useState<StartOption[] | null>(null)
  const [error, setError] = useState('')
  const seq = useRef(0)

  const lastDay = addDaysStr(today, horizonDays)
  const quickDays = useMemo(() => {
    const n = Math.min(QUICK_DAYS, horizonDays + 1)
    return Array.from({ length: n }, (_, i) => addDaysStr(today, i))
  }, [today, horizonDays])

  useEffect(() => {
    const mine = ++seq.current
    if (previewOptions) { setOptions(previewOptions); setError(''); return }
    setOptions(null)
    setError('')
    getAvailabilityAction({ slug, date: sel.date, durationMin: sel.durationMin, sport: sel.sport })
      .then((r) => {
        if (mine !== seq.current) return
        if ('error' in r) { setError(r.error); setOptions([]) } else setOptions(r.options)
      })
      .catch(() => {
        if (mine !== seq.current) return
        setError('Não foi possível carregar os horários. Tente novamente.')
        setOptions([])
      })
  }, [slug, sel.date, sel.durationMin, sel.sport, previewOptions])

  // Horário ou espaço que deixou de existir para a busca atual sai da seleção.
  useEffect(() => {
    if (!options) return
    const opt = options.find((o) => o.start === sel.start)
    if (sel.start && !opt) setSel((s) => ({ ...s, start: null, spaceId: null }))
    else if (opt && sel.spaceId && !opt.spaces.some((s) => s.spaceId === sel.spaceId)) {
      setSel((s) => ({ ...s, spaceId: null }))
    }
  }, [options, sel.start, sel.spaceId])

  const url = selectionUrl(slug, sel)
  useEffect(() => {
    const cur = window.location.pathname + window.location.search
    if (cur !== url) window.history.replaceState(window.history.state, '', url)
  }, [url])

  const visible = (options ?? []).filter((o) => o.spaces.length > 0)
  const chosen = visible.find((o) => o.start === sel.start) ?? null
  const space = chosen?.spaces.find((s) => s.spaceId === sel.spaceId) ?? null

  const pick = (patch: Partial<ReservarSelection>) => setSel((s) => ({ ...s, ...patch }))

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-6">
      <header>
        <h1 className="text-xl font-extrabold text-white">Reservar quadra</h1>
        <p className="text-sm text-slate-400">{orgName}</p>
      </header>

      {sports.length > 0 && (
        <section aria-label="Modalidade" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-300">Modalidade</h2>
          <div className="flex flex-wrap gap-2">
            {sports.map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={sel.sport === sp}
                className={chip(sel.sport === sp)}
                onClick={() => pick({ sport: sel.sport === sp ? null : sp, start: null, spaceId: null })}
              >
                <span aria-hidden>{sportEmoji(sp)}</span> {sportLabel(sp)}
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Dia" className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-slate-300">Dia</h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {quickDays.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={sel.date === d}
              className={cn(chip(sel.date === d), 'shrink-0')}
              onClick={() => pick({ date: d, start: null, spaceId: null })}
            >
              {formatDate(d, 'EEE dd/MM')}
            </button>
          ))}
        </div>
        <input
          type="date"
          aria-label="Outra data"
          min={today}
          max={lastDay}
          value={sel.date}
          onChange={(e) => e.target.value && pick({ date: e.target.value, start: null, spaceId: null })}
          className="w-full rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-white"
        />
      </section>

      <section aria-label="Duração" className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-slate-300">Duração</h2>
        <div className="flex flex-wrap gap-2">
          {durations.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={sel.durationMin === d}
              className={chip(sel.durationMin === d)}
              onClick={() => pick({ durationMin: d, start: null, spaceId: null })}
            >
              {d} min
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Horário" className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-slate-300">Horário</h2>
        {options === null && <p className="text-sm text-slate-400">Carregando horários…</p>}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {options !== null && !error && visible.length === 0 && (
          <p className="text-sm text-slate-400">Nenhum horário livre neste dia. Tente outro dia ou outra duração.</p>
        )}
        <div className="grid grid-cols-2 gap-2 xs:grid-cols-3">
          {visible.map((o) => {
            const from = Math.min(...o.spaces.map((s) => s.priceCents))
            return (
              <button
                key={o.start}
                type="button"
                aria-pressed={sel.start === o.start}
                className={cn(chip(sel.start === o.start), 'flex flex-col items-center gap-0.5')}
                onClick={() => pick({ start: o.start, spaceId: o.spaces.length === 1 ? o.spaces[0].spaceId : null })}
              >
                <span className="font-semibold">{o.start}</span>
                <span className="text-xs text-slate-400">{formatBRL(from)}</span>
              </button>
            )
          })}
        </div>
      </section>

      {chosen && (
        <section aria-label="Espaço" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-300">Espaço</h2>
          <ul className="grid grid-cols-1 gap-2">
            {chosen.spaces.map((s) => (
              <li key={s.spaceId}>
                <button
                  type="button"
                  aria-pressed={sel.spaceId === s.spaceId}
                  className={cn(chip(sel.spaceId === s.spaceId), 'flex w-full items-center gap-3 text-left')}
                  onClick={() => pick({ spaceId: s.spaceId })}
                >
                  {s.photoUrl && <SpacePhoto url={s.photoUrl} alt={s.name} />}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold text-white">{s.name}</span>
                    <span className="text-xs text-slate-400">
                      {[s.covered ? 'Coberta' : 'Descoberta', s.lighting ? 'Iluminação' : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-white">{formatBRL(s.priceCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {chosen && space && (
        <RentalCheckout
          slug={slug}
          spaceId={space.spaceId}
          spaceName={space.name}
          date={sel.date}
          start={chosen.start}
          end={chosen.end}
          durationMin={sel.durationMin}
          loggedIn={loggedIn}
          returnTo={url}
        />
      )}
      {!chosen && options !== null && visible.length > 0 && (
        <Card><p className="text-sm text-slate-400">Escolha um horário para ver os espaços livres.</p></Card>
      )}
    </div>
  )
}
