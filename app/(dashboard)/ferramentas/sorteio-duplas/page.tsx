import { ToolShell } from '@/features/ferramentas/ToolShell'
import { PairDraw } from '@/features/ferramentas/PairDraw'

export default function Page() {
  return (
    <ToolShell area="aluno" title="Sorteio de duplas">
      <PairDraw />
    </ToolShell>
  )
}
