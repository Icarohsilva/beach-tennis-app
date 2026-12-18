// features/aluguel/availabilityQuery.ts
// Horários livres de um dia para uma duração: junta o cadastro dos espaços alugáveis, as
// faixas de preço e tudo que já ocupa a agenda (aula, day use, torneio, aluguel, moldes).
import { freeStarts, notBeforeFor, withinHorizon } from '@/lib/aluguel/availability'
import { rentalBaseCents } from '@/lib/aluguel/pricing'
import { toHHMM, toMinutes } from '@/lib/espacos/agendaDrag'
import { loadBusyForDate } from '@/features/espacos/conflictQueries'
import type { AdminClient } from '@/features/espacos/queries'
import { getRentalHorizonDays, listRentableSpaces } from './settingsQuery'

export interface StartOption {
  start: string
  end: string
  spaces: Array<{
    spaceId: string
    number: number
    name: string
    priceCents: number
    photoUrl: string | null
    covered: boolean
    lighting: boolean
  }>
}

export async function getDayAvailability(
  client: AdminClient,
  orgId: string,
  i: { date: string; durationMin: number; sport: string | null; now?: Date },
): Promise<StartOption[]> {
  const now = i.now ?? new Date()
  const notBefore = notBeforeFor(i.date, now)
  if (notBefore === 'past') return []

  const [horizon, allSpaces] = await Promise.all([
    getRentalHorizonDays(client, orgId),
    listRentableSpaces(client, orgId),
  ])
  if (!withinHorizon(i.date, now, horizon)) return []

  const spaces = allSpaces.filter(
    (s) => s.rental_durations.includes(i.durationMin) && (i.sport === null || s.sports.includes(i.sport)),
  )
  if (spaces.length === 0) return []

  const busyAll = await loadBusyForDate(client, orgId, i.date)
  const byStart = new Map<string, StartOption>()
  for (const s of spaces) {
    const busy = busyAll.filter((b) => b.spaceNumber === s.number)
    const starts = freeStarts({
      date: i.date, durationMin: i.durationMin, stepMin: s.rental_step_minutes,
      opening: s.opening_hours ?? {}, bands: s.bands, busy, notBefore,
    })
    for (const start of starts) {
      const priceCents = rentalBaseCents(s.bands, i.date, start, i.durationMin)
      if (priceCents === null) continue
      const opt = byStart.get(start)
        ?? { start, end: toHHMM(toMinutes(start) + i.durationMin), spaces: [] }
      opt.spaces.push({
        spaceId: s.id, number: s.number, name: s.name, priceCents,
        photoUrl: s.photo_url, covered: s.covered, lighting: s.lighting,
      })
      byStart.set(start, opt)
    }
  }
  return Array.from(byStart.values()).sort((a, b) => a.start.localeCompare(b.start))
}
