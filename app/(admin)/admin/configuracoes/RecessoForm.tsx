'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarOff } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { continueRecess, createRecess, previewRecess, removeRecess } from '@/features/aulas/recessActions'
import type { RecessRow } from '@/features/aulas/recessQueries'
import type { RecessCancelResult } from '@/features/aulas/recessCancel'
import { MAX_RECESS_DAYS, MAX_RECESS_NAME, recessPeriodLabel } from '@/lib/aulas/recess'

interface Props {
  /** Hoje em BRT (yyyy-MM-dd), calculado no servidor: o relógio do navegador pode estar noutro fuso. */
  today: string
  recesses: RecessRow[]
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** O que o admin lê depois de criar ou continuar: o que mudou e, se for o caso, o que falta. */
function resumo(r: RecessCancelResult): string {
  const partes: string[] = []
  partes.push(
    r.sessionsCancelled > 0
      ? `${plural(r.sessionsCancelled, 'aula cancelada', 'aulas canceladas')}`
      : 'Nenhuma aula havia sido gerada neste período',
  )
  if (r.bookingsCancelled > 0) partes.push(`${plural(r.bookingsCancelled, 'reserva encerrada', 'reservas encerradas')}`)
  if (r.creditsRefunded > 0) partes.push(`${plural(r.creditsRefunded, 'crédito devolvido', 'créditos devolvidos')}`)
  if (r.notified > 0) partes.push(`${plural(r.notified, 'aluno avisado', 'alunos avisados')}`)
  let txt = partes.join(', ') + '.'
  if (r.alreadyStarted > 0) {
    txt += ` ${plural(r.alreadyStarted, 'aula de hoje já tinha começado e foi mantida', 'aulas de hoje já tinham começado e foram mantidas')}.`
  }
  return txt
}

export function RecessoForm({ today, recesses }: Props) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [busyId, setBusyId] = useState<string | null>(null)

  function refresh() {
    startNavigation()
    router.refresh()
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSuccess(null)
    startTransition(async () => {
      const prev = await previewRecess({ name, start, end })
      if (prev.error) return setError(prev.error)

      const sessions = prev.sessions ?? 0
      const bookings = prev.bookings ?? 0
      const periodo = recessPeriodLabel(start, end)
      const { ok } = await confirm({
        title: `Fechar a arena de ${periodo}?`,
        message:
          `${plural(prev.days ?? 0, 'dia', 'dias')} sem aula. ` +
          (sessions > 0
            ? `Isso cancela ${plural(sessions, 'aula já gerada', 'aulas já geradas')} e encerra ${plural(bookings, 'reserva', 'reservas')}: quem usou crédito recebe de volta, ninguém leva falta e cada aluno recebe um aviso.`
            : 'Não há aula gerada nesse período, então ninguém precisa ser avisado.') +
          '\nA grade deixa de criar aulas nesses dias e volta ao normal no dia seguinte ao fim do recesso.',
        confirmLabel: 'Fechar a arena',
        destructive: sessions > 0,
      })
      if (!ok) return

      const r = await createRecess({ name, start, end })
      if (r.error) return setError(r.error)
      setName('')
      setStart('')
      setEnd('')
      setSuccess(`Recesso salvo. ${r.result ? resumo(r.result) : ''}`.trim())
      refresh()
    })
  }

  async function handleContinue(id: string) {
    setError(null)
    setSuccess(null)
    setBusyId(id)
    const r = await continueRecess(id)
    setBusyId(null)
    if (r.error) return setError(r.error)
    if (r.result) setSuccess(resumo(r.result))
    refresh()
  }

  async function handleRemove(rec: RecessRow) {
    setError(null)
    setSuccess(null)
    const { ok } = await confirm({
      title: `Desfazer o recesso "${rec.name}"?`,
      message:
        'Os dias voltam a ser dias normais e a grade volta a criar aulas neles. As aulas já canceladas continuam canceladas: ' +
        'gere a grade de novo para reabri-las (os alunos fixos voltam sozinhos).',
      confirmLabel: 'Desfazer recesso',
      destructive: true,
    })
    if (!ok) return
    setBusyId(rec.id)
    const r = await removeRecess(rec.id)
    setBusyId(null)
    if (r.error) return setError(r.error)
    setSuccess('Recesso desfeito.')
    refresh()
  }

  return (
    <div className="space-y-6">
      {dialog}

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>
          )}
          {success && (
            <p className="rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-400">
              {success}
            </p>
          )}

          <Input
            label="Nome do recesso"
            placeholder="Ex.: Férias de verão"
            value={name}
            maxLength={MAX_RECESS_NAME}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
            <Input
              label="Primeiro dia"
              type="date"
              value={start}
              min={today}
              onChange={(e) => {
                setStart(e.target.value)
                // Fim antes do início é o erro mais comum: acompanha o início até o admin mexer.
                if (!end || end < e.target.value) setEnd(e.target.value)
              }}
              required
            />
            <Input
              label="Último dia"
              type="date"
              value={end}
              min={start || today}
              onChange={(e) => setEnd(e.target.value)}
              required
            />
          </div>
          <p className="text-xs text-slate-400">
            Nesses dias a grade não cria aula e a agenda do aluno marca o recesso. As aulas que já
            foram geradas dentro do período são canceladas: quem usou crédito recebe de volta, a aula
            não conta na cota do plano e ninguém leva falta. Cada aluno recebe um aviso só, com o
            período. Máximo de {MAX_RECESS_DAYS} dias por recesso. Day use e torneio não são afetados.
          </p>
          <Button type="submit" variant="primary" loading={pending} disabled={!name.trim() || !start || !end}>
            Marcar recesso
          </Button>
        </form>
      </Card>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-300">Recessos programados</h3>
        {recesses.length === 0 && (
          <p className="rounded-xl border border-surface-border bg-surface-card px-4 py-3 text-sm text-slate-400">
            Nenhum recesso marcado.
          </p>
        )}
        {recesses.map((r) => {
          const emAndamento = r.start <= today && today <= r.end
          return (
            <Card key={r.id} className="space-y-3">
              <div className="flex flex-col gap-1 xs:flex-row xs:items-start xs:justify-between xs:gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-white">
                    <CalendarOff className="h-4 w-4 shrink-0 text-brand-400" aria-hidden />
                    <span className="min-w-0 break-words">{r.name}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-slate-400">{recessPeriodLabel(r.start, r.end)}</p>
                </div>
                {emAndamento && (
                  <span className="w-fit shrink-0 rounded-full bg-brand-500/15 px-2.5 py-1 text-xs font-semibold text-brand-300">
                    Em andamento
                  </span>
                )}
              </div>

              {r.pendingSessions > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
                  Ainda {r.pendingSessions === 1 ? 'há 1 aula agendada' : `há ${r.pendingSessions} aulas agendadas`} dentro do período.
                  O cancelamento não terminou: continue para devolver os créditos e avisar os alunos.
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2 w-full"
                    loading={busyId === r.id}
                    onClick={() => handleContinue(r.id)}
                  >
                    Continuar cancelamento
                  </Button>
                </div>
              )}

              <Button size="sm" variant="ghost" className="w-full" loading={busyId === r.id} onClick={() => handleRemove(r)}>
                Desfazer recesso
              </Button>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
