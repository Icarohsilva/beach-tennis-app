'use client'
// features/super-admin/DeleteAcademySection.tsx
// Seção "Zona de risco" da ficha da academia: exclusão completa e
// irreversível. useConfirm (não window.confirm) pede o nome exato da
// academia como texto de confirmação — o servidor revalida de novo
// (deleteAcademyCompletely), defesa em profundidade.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { deleteAcademyCompletely } from './actions'

export function DeleteAcademySection({
  orgId,
  orgName,
  blocked,
  blockReason,
}: {
  orgId: string
  orgName: string
  blocked: boolean
  blockReason?: string
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [orphanedPaths, setOrphanedPaths] = useState<string[] | null>(null)

  async function handleDelete() {
    const { ok, text } = await confirm({
      title: `Excluir ${orgName} definitivamente?`,
      message:
        'Isso apaga a academia, suas turmas, sessões, presenças, financeiro e torneios. Não tem volta.\nDigite o nome exato da academia para confirmar.',
      input: { label: 'Nome da academia', placeholder: orgName, required: true },
      confirmLabel: 'Excluir definitivamente',
      destructive: true,
    })
    if (!ok) return
    setError(null)
    startTransition(async () => {
      const res = await deleteAcademyCompletely(orgId, text)
      if (res.error) {
        setError(res.error)
        return
      }
      // Postgres não apaga arquivo de storage por SQL (só a Storage API) —
      // com caminho órfão, mostra o que falta limpar na mão antes de sair da
      // página; sem nenhum, a saída imediata é o caminho mais comum.
      if (res.orphanedStoragePaths && res.orphanedStoragePaths.length > 0) {
        setOrphanedPaths(res.orphanedStoragePaths)
        return
      }
      router.push('/super-admin/academias')
    })
  }

  if (orphanedPaths) {
    return (
      <section className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
        <h2 className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
          Academia excluída — falta limpar arquivos
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          Esses arquivos continuam no Storage e precisam ser apagados pelo painel do Supabase
          (Storage → bucket → caminho), um por um:
        </p>
        <ul className="mt-2 space-y-1">
          {orphanedPaths.map((p) => (
            <li key={p} className="rounded bg-surface px-2 py-1 text-xs text-slate-400">
              <code>{p}</code>
            </li>
          ))}
        </ul>
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          onClick={() => router.push('/super-admin/academias')}
        >
          Voltar para academias
        </Button>
      </section>
    )
  }

  return (
    <section className="rounded-xl border border-red-500/30 bg-red-500/[0.04] p-4">
      <h2 className="text-[10px] font-bold uppercase tracking-wider text-red-300">Zona de risco</h2>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {error}
        </p>
      )}
      {blocked ? (
        <p className="mt-2 text-sm text-slate-300">{blockReason}</p>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Trash2 className="h-4 w-4 shrink-0 text-red-400" />
          <span className="text-sm text-slate-300">Exclui a academia e todos os dados dela permanentemente.</span>
          <Button size="sm" variant="danger" loading={isPending} onClick={handleDelete}>
            Excluir definitivamente
          </Button>
        </div>
      )}
      {dialog}
    </section>
  )
}
