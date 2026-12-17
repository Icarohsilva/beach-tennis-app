'use client'
// features/duelos/ReportList.tsx
// Fila de denúncias dos Duelos no painel da plataforma (/super-admin/duelos). Duas ações por
// denúncia, as duas confirmadas por `useConfirm`: "Marcar como lida" e "Remover dos Duelos" (o
// denunciado sai dos Duelos como se tivesse saído sozinho, e as denúncias contra ele são
// resolvidas). Mostra só nome, duelo, motivo, situação e data: telefone, e-mail e nascimento nunca
// chegam aqui (a página nem os lê).
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { markDuelReportRead, removeFromDuelos } from '@/features/duelos/safetyActions'

export type DuelReportStatus = 'novo' | 'lido' | 'resolvido'

export interface DuelReportRow {
  id: string
  status: DuelReportStatus
  reason: string
  createdAt: string
  reporterName: string
  reportedId: string
  reportedName: string
  /** Resumo do duelo citado ("Padel · simples · finalizado"), ou `null` se a denúncia não citou um. */
  duelLabel: string | null
}

const STATUS_LABEL: Record<DuelReportStatus, string> = { novo: 'Nova', lido: 'Lida', resolvido: 'Resolvida' }
const STATUS_VARIANT: Record<DuelReportStatus, 'warning' | 'default' | 'success'> = {
  novo: 'warning',
  lido: 'default',
  resolvido: 'success',
}

export function ReportList({ rows }: { rows: DuelReportRow[] }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [pending, start] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function run(id: string, action: () => Promise<{ error?: string }>) {
    setError(null)
    setBusyId(id)
    start(async () => {
      const r = await action()
      setBusyId(null)
      if (r.error) setError(r.error)
      else router.refresh()
    })
  }

  async function onMarkRead(row: DuelReportRow) {
    const { ok } = await confirm({
      title: 'Marcar como lida?',
      message: `A denúncia contra ${row.reportedName} sai da contagem de novas. Nada muda para o jogador.`,
      confirmLabel: 'Marcar como lida',
    })
    if (ok) run(row.id, () => markDuelReportRead(row.id))
  }

  async function onRemove(row: DuelReportRow) {
    const { ok } = await confirm({
      title: `Remover ${row.reportedName} dos Duelos?`,
      message:
        'O jogador some da busca e do ranking, e os duelos abertos dele são cancelados com aviso aos outros jogadores. Placar já lançado segue para confirmação.\nTodas as denúncias em aberto contra ele ficam como resolvidas, e a ação vai para a auditoria.',
      confirmLabel: 'Remover dos Duelos',
      destructive: true,
    })
    if (ok) run(row.id, () => removeFromDuelos(row.reportedId))
  }

  return (
    <div className="space-y-3">
      {dialog}
      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-surface-border px-4 py-12 text-center">
          <p className="text-sm font-semibold text-slate-300">Nenhuma denúncia</p>
          <p className="mt-1 text-xs text-slate-500">As denúncias feitas nos Duelos aparecem aqui.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => {
            const busy = pending && busyId === r.id
            return (
              <li key={r.id} className="space-y-2 rounded-xl border border-surface-border bg-surface-card p-4">
                <div className="flex flex-col gap-2 xs:flex-row xs:items-start xs:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-white">
                      {r.reportedName}
                      <span className="font-normal text-slate-400"> denunciado por </span>
                      {r.reporterName}
                    </p>
                    {r.duelLabel && <p className="text-xs text-slate-400">Duelo: {r.duelLabel}</p>}
                  </div>
                  <Badge variant={STATUS_VARIANT[r.status]} className="shrink-0 self-start">
                    {STATUS_LABEL[r.status]}
                  </Badge>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm text-slate-200">{r.reason}</p>
                <p className="text-[11px] text-slate-500">
                  {new Date(r.createdAt).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    year: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'America/Sao_Paulo',
                  })}
                </p>
                {r.status !== 'resolvido' && (
                  <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
                    {r.status === 'novo' && (
                      <Button variant="secondary" size="sm" disabled={pending} loading={busy} onClick={() => onMarkRead(r)}>
                        Marcar como lida
                      </Button>
                    )}
                    <Button variant="danger" size="sm" disabled={pending} loading={busy} onClick={() => onRemove(r)}>
                      Remover dos Duelos
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
