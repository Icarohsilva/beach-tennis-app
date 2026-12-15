'use client'
// features/aluguel/CounterRentalLayer.tsx
// Liga a agenda ao aluguel de balcão: o botão "Novo aluguel" no topo e o toque numa célula
// vazia abrem o mesmo diálogo. Só o dono com o adicional ligado recebe esta camada.
import { useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { AgendaGrid, type AgendaSpace } from '@/features/espacos/AgendaGrid'
import { NewRentalDialog } from './NewRentalDialog'
import { nextFullHour } from '@/lib/aluguel/nextSlot'
import type { AgendaBlock } from '@/lib/espacos/agendaLayout'
import type { SpaceWithBands } from './settingsQuery'

interface Props {
  spaces: AgendaSpace[]
  blocks: AgendaBlock[]
  range: [string, string]
  date: string
  /** Quadras ativas com as faixas de preço (o diálogo calcula o total antes de salvar). */
  rentSpaces: SpaceWithBands[]
  /** Instante de hoje em BRT já formatado ('YYYY-MM-DD' e minutos), para o "próximo horário cheio". */
  todayBrt: string
  nowMinutes: number
  children?: ReactNode
}

export function CounterRentalLayer({ spaces, blocks, range, date, rentSpaces, todayBrt, nowMinutes, children }: Props) {
  const [target, setTarget] = useState<{ spaceNumber: number; start: string } | null>(null)
  const first = rentSpaces[0]

  return (
    <>
      {children}
      {first && (
        <div className="flex">
          <Button
            size="sm"
            onClick={() => setTarget({
              spaceNumber: first.number,
              start: nextFullHour({ date, today: todayBrt, nowMinutes, range }),
            })}
          >
            <Plus className="mr-1.5 h-4 w-4" />Novo aluguel
          </Button>
        </div>
      )}
      <AgendaGrid
        spaces={spaces}
        blocks={blocks}
        range={range}
        canDrag
        onEmptyTap={(spaceNumber, start) => setTarget({ spaceNumber, start })}
      />
      {target && (
        <NewRentalDialog
          open
          spaceNumber={target.spaceNumber}
          spaces={rentSpaces}
          date={date}
          start={target.start}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  )
}
