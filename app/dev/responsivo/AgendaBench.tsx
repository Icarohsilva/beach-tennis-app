'use client'
// Bancada da agenda de quadras: LivePlan + AgendaGrid com fixtures fixas e um `onMove`
// FALSO (a bancada não toca no Supabase). Todo soltar passa primeiro pelo "Mover aula?"
// (da própria grade, antes de chamar `onMove`); o fake devolve conflito no primeiro mover
// confirmado e sucesso depois, para exercitar as duas confirmações e o aviso de sucesso.
import { useRef } from 'react'
import { AgendaGrid, type MoveFn } from '@/features/espacos/AgendaGrid'
import { LivePlan } from '@/features/espacos/LivePlan'
import type { AgendaBlock } from '@/lib/espacos/agendaLayout'

const SPACES = [
  { number: 1, name: 'Quadra Central Coberta', tappable: true },
  { number: 2, name: 'Quadra 2', tappable: true },
  { number: 3, name: 'Quadra 3', tappable: true },
  { number: 4, name: 'Churrasqueira do Pátio Leste' },
]
const RANGE: [string, string] = ['17:00', '22:00']

function blk(id: string, spaceNumber: number, start: string, end: string, over: Partial<AgendaBlock>): AgendaBlock {
  return {
    id, spaceNumber, start, end, kind: 'aula', source: 'class_session', sourceId: `sess-${id}`,
    title: 'Aula', detail: '', href: '/dev/responsivo', forced: false, forcedReason: null, draggable: false,
    ...over,
  }
}

// Quadra 1: aula arrastável e um encaixe forçado sobreposto (2 faixas). Títulos longos de propósito.
const BLOCKS: AgendaBlock[] = [
  blk('a1', 1, '18:00', '19:00', {
    title: 'Beach Tennis Intermediário — Quadra Coberta', detail: 'Prof. Maria Fernanda Albuquerque · 6/8', draggable: true,
    href: '/dev/responsivo?aberto=1', expectedCount: 6,
  }),
  blk('f1', 1, '18:30', '19:30', {
    kind: 'torneio', source: 'tournament', title: 'Torneio Aberto de Verão da Arena', detail: 'Torneio',
    forced: true, forcedReason: 'admin',
  }),
  blk('d1', 2, '17:30', '19:00', { kind: 'dayuse', source: 'dayuse_slot', title: 'Day use', detail: '11/16' }),
  // Fora da grade de 30 min de propósito: arrastar só para o lado tem de manter 20:15.
  blk('a2', 3, '20:15', '21:15', { title: 'Kids', detail: 'Prof. Ana · 7/8', draggable: true, expectedCount: 7 }),
  blk('r1', 2, '20:00', '21:30', {
    kind: 'aluguel', source: 'rental', title: 'Carlos Eduardo de Albuquerque Neto', detail: 'Pagar na arena',
    href: '/admin/aluguel/r1',
  }),
  blk('a3', 4, '19:00', '20:30', { title: 'Vôlei Adulto Avançado', detail: 'Prof. Léo · 10/12' }),
]

export function AgendaBench() {
  const drops = useRef(0)
  const onMove: MoveFn = async (_id, to, opts) => {
    if (!opts?.allowConflicts) {
      drops.current += 1
      if (drops.current === 1) {
        return {
          conflicts: [{ date: '2030-01-01', start: to.start, end: to.end, spaceLabel: 'Quadra 2', label: 'Day use' }],
        }
      }
    }
    return { affected: 7 }
  }
  return (
    <div className="space-y-4">
      <LivePlan spaces={SPACES} blocks={BLOCKS} range={RANGE} date="2030-01-01" />
      <AgendaGrid spaces={SPACES} blocks={BLOCKS} range={RANGE} canDrag onMove={onMove} onEmptyTap={() => {}} />
    </div>
  )
}
