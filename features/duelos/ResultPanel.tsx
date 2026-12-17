'use client'
// features/duelos/ResultPanel.tsx
// O placar no detalhe do duelo (spec §7 "Placar"). Duelo agendado: qualquer jogador lança, com os
// dois campos e a dica do modo. Placar pendente: SÓ quem é do lado oposto a quem lançou confirma
// ou contesta (`viewerActions`, espelho da RPC); quem lançou e o lado dele esperam. Finalizado:
// os pontos que o duelo deu a quem olha, lidos do extrato. Em dupla, cada lado aparece com os dois
// nomes ("Você + Davi").
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { scoreUnit } from '@/lib/torneios/matchScore'
import { DUEL_LIMITS } from '@/lib/duelos/rules'
import { duelScoreHint, validateDuelScore } from '@/lib/duelos/scoring'
import {
  confirmedPointsText,
  dueInText,
  effectiveDuelStatus,
  sideNames,
  viewerActions,
  type DuelInfo,
} from '@/lib/duelos/duelView'
import { confirmDuelResult, contestDuelResult, submitDuelResult } from '@/features/duelos/resultActions'

function pointsText(duel: DuelInfo): string {
  if (!duel.ranked) return 'Amistoso: entra no retrospecto, mas não vale pontos.'
  if (!duel.myPoints) return 'Os pontos deste duelo já foram para o ranking.'
  if (duel.myPoints.capped) {
    return `Conta no retrospecto, mas não soma pontos: já foram ${DUEL_LIMITS.pairMonthlyCap} duelos valendo contra a mesma pessoa neste mês.`
  }
  return `+${duel.myPoints.points} pontos para você.`
}

export function ResultPanel({ duel, viewerId, now }: { duel: DuelInfo; viewerId: string; now: Date }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [error, setError] = useState('')
  // O aviso de "feito" vale para o duelo como estava ao agir: quando o refresh traz o estado novo
  // (placar pendente, pontos do extrato), o aviso sai e a tela mostra o duelo de verdade.
  const stamp = `${duel.status}|${duel.result?.status ?? ''}|${duel.result?.submittedBy ?? ''}`
  const [doneAt, setDoneAt] = useState<{ text: string; stamp: string } | null>(null)
  const done = doneAt && doneAt.stamp === stamp ? doneAt.text : ''
  const setDone = (text: string) => setDoneAt({ text, stamp })
  const [busy, setBusy] = useState<'submit' | 'confirm' | 'contest' | null>(null)

  const actions = viewerActions(duel, viewerId, now)
  const status = effectiveDuelStatus(duel, now)
  const config = { scoring_mode: duel.scoringMode, scoring_target: duel.scoringTarget }
  const unit = scoreUnit(duel.scoringMode)
  const nameA = sideNames(duel, 'A', viewerId)
  const nameB = sideNames(duel, 'B', viewerId)
  const r = duel.result

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const sa = Number(a)
    const sb = Number(b)
    const check = a === '' || b === '' ? { ok: false, error: 'Preencha o placar dos dois lados.' } : validateDuelScore(config, sa, sb)
    if (!check.ok) {
      setError(check.error ?? 'Placar inválido.')
      return
    }
    setBusy('submit')
    setError('')
    const res = await submitDuelResult(duel.id, sa, sb)
    setBusy(null)
    if (res.error) return setError(res.error)
    setDone('Placar enviado. Agora o adversário confirma.')
    router.refresh()
  }

  async function doConfirm() {
    setBusy('confirm')
    setError('')
    const res = await confirmDuelResult(duel.id)
    setBusy(null)
    if (res.error) return setError(res.error)
    setDone(confirmedPointsText(res.points))
    router.refresh()
  }

  async function doContest() {
    const { ok } = await confirm({
      title: 'Contestar o placar?',
      message: 'O duelo é anulado e ninguém pontua. Não há árbitro: use só se o placar estiver errado.',
      confirmLabel: 'Contestar',
      destructive: true,
    })
    if (!ok) return
    setBusy('contest')
    setError('')
    const res = await contestDuelResult(duel.id)
    setBusy(null)
    if (res.error) return setError(res.error)
    setDone('Placar contestado. O duelo foi anulado, sem pontos.')
    router.refresh()
  }

  const score = r && (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-center">
      <p className="truncate text-sm text-slate-300">{nameA}</p>
      <p className="text-3xl font-extrabold text-white">
        {r.scoreA} <span className="text-sm font-normal text-slate-400">x</span> {r.scoreB}
      </p>
      <p className="truncate text-sm text-slate-300">{nameB}</p>
    </div>
  )

  let body: React.ReactNode = null
  if (done) {
    body = <p className="text-sm text-emerald-400">{done}</p>
  } else if (actions.canSubmitResult) {
    body = (
      <form onSubmit={submit} className="space-y-3">
        <p className="text-xs text-slate-400">{duelScoreHint(config)}</p>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
          <Input
            label={nameA}
            aria-label={`${unit} de ${nameA}`}
            type="number"
            inputMode="numeric"
            min={0}
            value={a}
            onChange={(e) => setA(e.target.value)}
            className="text-center text-lg font-bold"
          />
          <span className="pb-2 text-sm text-slate-400">x</span>
          <Input
            label={nameB}
            aria-label={`${unit} de ${nameB}`}
            type="number"
            inputMode="numeric"
            min={0}
            value={b}
            onChange={(e) => setB(e.target.value)}
            className="text-center text-lg font-bold"
          />
        </div>
        <Button type="submit" className="w-full" loading={busy === 'submit'}>
          Enviar para confirmação
        </Button>
      </form>
    )
  } else if (r && status === 'awaiting_confirmation') {
    body = (
      <div className="space-y-3">
        {score}
        {actions.canConfirm ? (
          <>
            <p className="text-xs text-slate-400">
              Confirme se o placar está certo · {dueInText(r.confirmBy, now)}. Sem resposta no prazo, o duelo não pontua
              para ninguém.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button loading={busy === 'confirm'} disabled={busy !== null} onClick={doConfirm}>
                Confirmar
              </Button>
              <Button variant="secondary" loading={busy === 'contest'} disabled={busy !== null} onClick={doContest}>
                Contestar
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-300">
            Aguardando confirmação do adversário · {dueInText(r.confirmBy, now)}.
          </p>
        )}
      </div>
    )
  } else if (r && status === 'finished') {
    body = (
      <div className="space-y-2">
        {score}
        <p className="text-sm text-emerald-400">{pointsText(duel)}</p>
      </div>
    )
  } else if (r && status === 'contested') {
    body = (
      <div className="space-y-2">
        {score}
        <p className="text-sm text-slate-300">Placar contestado: o duelo foi anulado, sem pontos.</p>
      </div>
    )
  } else if (r && status === 'expired') {
    body = (
      <div className="space-y-2">
        {score}
        <p className="text-sm text-slate-300">Ninguém confirmou a tempo: o duelo expirou sem pontos.</p>
      </div>
    )
  }

  if (!body && !error) return null

  return (
    <Card className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Resultado</p>
      {body}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {dialog}
    </Card>
  )
}
