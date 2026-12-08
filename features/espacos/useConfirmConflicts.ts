'use client'
// features/espacos/useConfirmConflicts.ts
// Confirmação "Esse horário já está ocupado" dos formulários de turma e day use.
// O formulário chama a action; se voltar `conflicts`, pergunta aqui e, confirmado,
// chama a action de novo com `{ allowConflicts: true }`.
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { conflictMessage, type ConflictLine } from '@/lib/espacos/conflictText'

export function useConfirmConflicts() {
  const { confirm, dialog } = useConfirm()

  async function confirmConflicts(conflicts: ConflictLine[]): Promise<boolean> {
    const { ok } = await confirm({
      title: 'Esse horário já está ocupado',
      message: conflictMessage(conflicts),
      confirmLabel: 'Salvar mesmo assim',
      destructive: true,
    })
    return ok
  }

  return { confirmConflicts, dialog }
}
