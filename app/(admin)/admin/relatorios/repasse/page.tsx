export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { Wallet } from 'lucide-react'
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { getTeacherPayoutReport } from '@/features/relatorios/teacherPayoutQuery'
import { ReportTabs } from '@/features/relatorios/ReportTabs'
import { StatCard } from '@/components/ui/StatCard'
import { Reveal } from '@/components/ui/Reveal'
import { SectionHeader } from '@/components/ui/SectionHeader'
import { getMonthWindow, shiftWindow } from '@/lib/utils/monthWindow'
import { formatDate } from '@/lib/utils/dateHelpers'
import { requirePlatformAccess } from '@/lib/billing/guard'

interface PageProps {
  searchParams: { offset?: string }
}

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

export default async function RepassePage({ searchParams }: PageProps) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const orgId = await getCurrentOrgId()
  const staff = await getStaffContext()
  const offset = Number.parseInt(searchParams.offset ?? '0', 10) || 0

  const current = getMonthWindow(new Date())
  const window = offset === 0 ? current : shiftWindow(current, 'month', offset)
  const label = formatDate(window.from, "MMMM 'de' yyyy")

  const adminClient = createAdminClient()
  const report = await getTeacherPayoutReport(adminClient, {
    orgId: orgId!,
    window,
    onlyTeacherId: staff?.isOwner ? undefined : staff?.userId,
  })

  const linkFor = (nextOffset: number) => `/admin/relatorios/repasse?offset=${nextOffset}`

  return (
    <div className="space-y-6">
      <Reveal step={0}>
        <div>
          <h1 className="text-2xl font-bold text-white">Repasse de professor</h1>
          <p className="mt-1 text-sm text-slate-400">
            Valor fixo por aula dada, multiplicado pelo percentual de cada turma.
          </p>
        </div>
      </Reveal>

      <ReportTabs active="repasse" />

      <div className="flex items-center gap-2">
        <Link
          href={linkFor(offset - 1)}
          className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
        >
          ← anterior
        </Link>
        <span className="text-sm font-semibold capitalize text-white">{label}</span>
        {offset < 0 && (
          <Link
            href={linkFor(offset + 1)}
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            seguinte →
          </Link>
        )}
      </div>

      <StatCard label="Total de repasse do mês" value={formatCurrency(report.totalCents)} icon={Wallet} step={1} />

      <Reveal step={2} as="section">
        <SectionHeader title={staff?.isOwner ? 'Por professor' : 'Suas turmas'} />
        {report.rows.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma turma com repasse configurado neste período.</p>
        ) : (
          <div className="space-y-2">
            {report.rows.map((row) => (
              <div
                key={row.classId}
                className="glass flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{row.className}</p>
                  <p className="text-xs text-slate-400">
                    {staff?.isOwner ? `${row.teacherName} · ` : ''}
                    {row.completedSessions} {row.completedSessions === 1 ? 'aula dada' : 'aulas dadas'}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-bold text-emerald-400">
                  {formatCurrency(row.payoutCents)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Reveal>
    </div>
  )
}
