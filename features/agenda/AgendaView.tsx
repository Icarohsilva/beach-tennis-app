'use client'
// features/agenda/AgendaView.tsx
// A Agenda do aluno: a faixa da semana e o calendário do mês, que moravam na Home, atrás de um
// seletor Semana | Mês. Os dois componentes são os mesmos de sempre; aqui só se escolhe qual mostrar.
import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { ArenaWeek } from '@/features/home/ArenaWeek'
import { ArenaCalendar } from '@/features/home/ArenaCalendar'
import type { AgendaSession } from '@/features/home/agendaTypes'
import type { ArenaEvent } from '@/lib/home/arenaAgenda'
import type { HolidayMap } from '@/lib/aulas/holidays'
import { ScheduleHub } from './ScheduleHub'
import { HistoryList } from './HistoryList'
import type { HistoryItem } from '@/lib/agenda/history'
import type { HubGroup } from '@/lib/agenda/scheduleHub'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils/cn'

interface Props {
  todayISO: string
  sessions: AgendaSession[]
  weekEvents: ArenaEvent[]
  weekHolidays: HolidayMap
  monthEvents: ArenaEvent[]
  currentMonth: string
  orgHolidays: { date: string; name: string; recess?: boolean }[]
  hub: HubGroup[]
  history: HistoryItem[]
}

type Vista = 'semana' | 'mes' | 'passados'

const TABS: { id: Vista; label: string }[] = [
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mês' },
  { id: 'passados', label: 'Passados' },
]

export function AgendaView({ todayISO, sessions, weekEvents, weekHolidays, monthEvents, currentMonth, orgHolidays, hub, history }: Props) {
  const [vista, setVista] = useState<Vista>('semana')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-xl font-extrabold text-white">Agenda</h1>
        <div
          role="tablist"
          aria-label="Vista da agenda"
          className="inline-flex shrink-0 rounded-full border border-surface-border bg-surface-card p-1 shadow-md shadow-black/30"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={vista === t.id}
              onClick={() => setVista(t.id)}
              className={cn(
                'rounded-full px-3 py-1.5 text-sm font-semibold transition-colors',
                vista === t.id ? 'bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30' : 'text-slate-400 hover:text-white',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* O hub marca o que vem aí; no histórico ele só atrapalharia. */}
      {vista !== 'passados' && <ScheduleHub groups={hub} onPickWeek={() => setVista('semana')} />}

      {vista === 'passados' ? (
        <HistoryList items={history} />
      ) : vista === 'semana' ? (
        sessions.length > 0 || weekEvents.length > 0 ? (
          <ArenaWeek todayISO={todayISO} sessions={sessions} events={weekEvents} holidays={weekHolidays} />
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="Nada marcado nesta semana"
            description="Quando a academia abrir turmas, torneios ou day use, eles aparecem aqui."
          />
        )
      ) : monthEvents.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Nada marcado neste mês"
          description="Quando a academia abrir turmas, torneios ou day use, eles aparecem aqui."
        />
      ) : (
        <ArenaCalendar todayISO={todayISO} initialMonth={currentMonth} initialEvents={monthEvents} orgHolidays={orgHolidays} />
      )}
    </div>
  )
}
