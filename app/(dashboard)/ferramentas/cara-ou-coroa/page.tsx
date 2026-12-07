import { ToolShell } from '@/features/ferramentas/ToolShell'
import { CoinFlip } from '@/features/ferramentas/CoinFlip'

export default function Page() {
  return (
    <ToolShell area="aluno" title="Cara ou coroa">
      <CoinFlip />
    </ToolShell>
  )
}
