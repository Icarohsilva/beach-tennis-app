import { ToolShell } from '@/features/ferramentas/ToolShell'
import { Scoreboard } from '@/features/ferramentas/Scoreboard'

export default function Page() {
  return (
    <ToolShell area="aluno" title="Placar eletrônico">
      <Scoreboard />
    </ToolShell>
  )
}
