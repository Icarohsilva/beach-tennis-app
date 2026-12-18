'use client'
// Check-ins que chegaram do parceiro sem aluno casado. O admin vincula uma vez:
// o código fica gravado na ficha e os próximos check-ins da pessoa caem sozinhos.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { resolvePendingCheckin } from '@/features/checkin/actions'
import type { UnmatchedCheckin } from '@/features/checkin/partnerPageQueries'

interface Props {
  rows: UnmatchedCheckin[]
  students: { id: string; full_name: string }[]
}

export function UnmatchedCheckinList({ rows, students }: Props) {
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <UnmatchedRow key={r.id} row={r} students={students} />
      ))}
    </div>
  )
}

function UnmatchedRow({ row, students }: { row: UnmatchedCheckin; students: Props['students'] }) {
  const router = useRouter()
  const [studentId, setStudentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleLink() {
    if (!studentId) return
    setError('')
    setBusy(true)
    const res = await resolvePendingCheckin(row.id, studentId)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="border border-surface-border rounded-lg p-3 space-y-2">
      <div className="space-y-1 min-w-0">
        <div className="text-sm flex flex-wrap items-center gap-2">
          {row.memberName ? (
            <span className="text-white font-medium break-words min-w-0">{row.memberName}</span>
          ) : (
            <span className="text-slate-400 italic">Nome não informado pelo parceiro</span>
          )}
          <span className="text-slate-400 shrink-0">{row.checkinDate}</span>
          {row.validated && <Badge variant="success">Validado</Badge>}
        </div>
        <div className="text-xs text-slate-500 break-all">
          Código <span className="text-brand-400 font-mono">{row.memberId}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className="flex-1 min-w-0 basis-48 bg-surface-card border border-surface-border rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-brand-500"
        >
          <option value="">Selecione um aluno…</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.full_name}
            </option>
          ))}
        </select>
        <Button onClick={handleLink} loading={busy} disabled={!studentId} size="sm">
          Vincular
        </Button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  )
}
