import { ToolShell } from '@/features/ferramentas/ToolShell'
import { CourtTimer } from '@/features/ferramentas/CourtTimer'

export default function Page() {
  return (
    <ToolShell area="aluno" title="Cronômetro de quadra">
      <CourtTimer />
    </ToolShell>
  )
}
