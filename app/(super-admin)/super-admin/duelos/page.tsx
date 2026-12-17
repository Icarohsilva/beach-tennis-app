export const dynamic = 'force-dynamic'

// app/(super-admin)/super-admin/duelos/page.tsx
// Fila de denúncias dos Duelos (módulo global, sem academia: por isso não vai para a fila de
// feedback). O gate de `is_platform_admin` é do layout, e as ações reconferem no banco. Lê por
// service role (`duel_reports` não tem policy) e só o nome das pessoas: telefone, e-mail e data de
// nascimento nunca entram na consulta.
import { createAdminClient } from '@/lib/supabase/server'
import { chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { sportLabel } from '@/lib/arenas/sports'
import { statusLabel, DUEL_STATUSES, type DuelStatus } from '@/lib/duelos/rules'
import { ReportList, type DuelReportRow, type DuelReportStatus } from '@/features/duelos/ReportList'

/** Quantas denúncias a página mostra (as mais novas). O total vem por contagem, sem trafegar linhas. */
const PAGE_LIMIT = 200

const FORMAT_LABEL: Record<string, string> = { singles: 'simples', doubles: 'dupla', mixed: 'mista' }

interface ReportQueryRow {
  id: string
  reporter_id: string
  reported_id: string
  duel_id: string | null
  reason: string
  status: DuelReportStatus
  created_at: string
}

function duelLabel(d: { sport: string; format: string; status: string }): string {
  const status = (DUEL_STATUSES as readonly string[]).includes(d.status) ? statusLabel(d.status as DuelStatus) : d.status
  return [sportLabel(d.sport), FORMAT_LABEL[d.format] ?? d.format, status.toLowerCase()].join(' · ')
}

export default async function DuelosModeracaoPage() {
  const admin = createAdminClient()
  const [{ data, error }, total, unread] = await Promise.all([
    admin
      .from('duel_reports')
      .select('id, reporter_id, reported_id, duel_id, reason, status, created_at')
      .order('created_at', { ascending: false })
      .limit(PAGE_LIMIT),
    admin.from('duel_reports').select('id', { count: 'exact', head: true }),
    admin.from('duel_reports').select('id', { count: 'exact', head: true }).eq('status', 'novo'),
  ])
  if (error) return <p className="text-sm text-red-400">Erro ao carregar as denúncias.</p>

  const reports = (data ?? []) as ReportQueryRow[]
  const profileIds = Array.from(new Set(reports.flatMap((r) => [r.reporter_id, r.reported_id])))
  const duelIds = Array.from(new Set(reports.map((r) => r.duel_id).filter((id): id is string => !!id)))

  const names = new Map<string, string>()
  for (const ids of chunk(profileIds, IN_CHUNK_SIZE)) {
    const { data: rows } = await admin.from('profiles').select('id, full_name').in('id', ids)
    for (const p of (rows ?? []) as Array<{ id: string; full_name: string | null }>) {
      names.set(p.id, p.full_name?.trim() || 'Sem nome')
    }
  }
  const duels = new Map<string, string>()
  for (const ids of chunk(duelIds, IN_CHUNK_SIZE)) {
    const { data: rows } = await admin.from('duels').select('id, sport, format, status').in('id', ids)
    for (const d of (rows ?? []) as Array<{ id: string; sport: string; format: string; status: string }>) {
      duels.set(d.id, duelLabel(d))
    }
  }

  const rows: DuelReportRow[] = reports.map((r) => ({
    id: r.id,
    status: r.status,
    reason: r.reason,
    createdAt: r.created_at,
    reporterName: names.get(r.reporter_id) ?? 'Conta removida',
    reportedId: r.reported_id,
    reportedName: names.get(r.reported_id) ?? 'Conta removida',
    duelLabel: r.duel_id ? (duels.get(r.duel_id) ?? 'duelo removido') : null,
  }))

  const totalCount = total.count ?? rows.length
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold">Duelos</h1>
        <p className="text-sm text-slate-400">
          Denúncias entre jogadores dos Duelos. {unread.count ?? 0} nova(s)
          {totalCount > rows.length ? ` · mostrando as ${rows.length} mais recentes de ${totalCount}` : ''}.
        </p>
      </header>
      <ReportList rows={rows} />
    </div>
  )
}
