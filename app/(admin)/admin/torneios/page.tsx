// app/(admin)/torneios/page.tsx
import { TournamentDiscountCard } from '../configuracoes/MovedCards'
import Link from 'next/link'
import { createAdminClient, getCurrentOrgId, getStaffContext } from '@/lib/supabase/server'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { formatDate } from '@/lib/utils/dateHelpers'
import { CreateTournamentForm } from './CreateTournamentForm'
import { TournamentStatusActions } from './TournamentStatusActions'
import { EventsPanel, type AdminEvent } from './EventsPanel'
import { EventPicker } from './EventPicker'
import { Trophy } from 'lucide-react'
import { CollapsibleCard } from '@/components/ui/CollapsibleCard'
import { groupTournamentsByStatus } from '@/lib/torneios/statusGroups'
import type { Tournament, TournamentStatus } from '@/types'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { getConnectedMpToken } from '@/lib/billing/gatewayAccounts'

const STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: 'Rascunho',
  open: 'Aberto',
  in_progress: 'Em Andamento',
  finished: 'Encerrado',
}

const STATUS_VARIANTS: Record<TournamentStatus, 'default' | 'success' | 'warning' | 'danger'> = {
  draft: 'default',
  open: 'success',
  in_progress: 'warning',
  finished: 'danger',
}

export default async function AdminTorneiosPage() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  const staff = await getStaffContext()

  // Com Mercado Pago conectado, a chave PIX do torneio é dispensável — e o
  // formulário precisa DIZER isso: o texto que estava lá pedia os dois campos
  // para cobrar, e foi por ele que uma arena com gateway ligado deixou a chave
  // vazia e criou torneio pago que saiu de graça.
  const [{ data, error }, { data: eventRows }, mpToken] = await Promise.all([
    adminClient
      .from('tournaments')
      .select('*')
      .eq('organization_id', orgId)
      .order('date', { ascending: false }),
    adminClient
      .from('tournament_events')
      .select('id, name, slug, starts_on, ends_on, is_published, description, rules, venue, cover_image_url')
      .eq('organization_id', orgId)
      .order('starts_on', { ascending: false }),
    orgId ? getConnectedMpToken(orgId) : Promise.resolve(null),
  ])
  const hasMpToken = mpToken !== null

  const tournaments = (data ?? []) as Tournament[]

  // Quantos torneios já estão em cada evento — é o número que diz se a capa
  // tem conteúdo para ser publicada.
  const events: AdminEvent[] = (
    (eventRows ?? []) as Array<Omit<AdminEvent, 'tournamentCount'>>
  ).map((e) => ({
    ...e,
    tournamentCount: tournaments.filter((t) => t.event_id === e.id).length,
  }))
  const eventOptions = events.map((e) => ({ id: e.id, name: e.name }))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-white">Torneios</h1>
      </div>

      <EventsPanel events={events} />

      {/* Fechado ao abrir: o formulário inteiro empurrava a lista de torneios
          para a segunda rolagem, e criar torneio é raro perto de gerenciar. */}
      <CollapsibleCard title="Novo Torneio" subtitle="Toque para criar um torneio.">
        <CreateTournamentForm hasMpToken={hasMpToken} />
      </CollapsibleCard>

      {error && (
        <p className="text-red-400 text-sm">Erro ao carregar torneios.</p>
      )}

      {/* Tournament list */}
      {tournaments.length === 0 ? (
        <EmptyState icon={Trophy} title="Nenhum torneio cadastrado ainda." description="Use o formulário acima para criar o primeiro torneio." />
      ) : (
        <div className="space-y-6">
          {groupTournamentsByStatus(tournaments).map((group) => (
            <section key={group.status} className="space-y-3">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {group.label}
                <span className="rounded-full bg-surface-card px-2 py-0.5 text-[11px] text-slate-300">
                  {group.items.length}
                </span>
              </h2>
              {group.items.map((tournament) => (
                <Card key={tournament.id}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <Link
                          href={`/admin/torneios/${tournament.id}`}
                          className="text-white font-semibold hover:text-brand-500 transition-colors"
                        >
                          {tournament.name}
                        </Link>
                        <Badge variant={STATUS_VARIANTS[tournament.status]}>
                          {STATUS_LABELS[tournament.status]}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-400">
                        {formatDate(tournament.date, "dd 'de' MMMM 'de' yyyy")} ·{' '}
                        {tournament.modality === 'dupla_fixa' ? 'Dupla Fixa' : 'Dupla Revezando'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {eventOptions.length > 0 && (
                        <EventPicker
                          tournamentId={tournament.id}
                          currentEventId={tournament.event_id ?? null}
                          options={eventOptions}
                        />
                      )}
                      <Link href={`/admin/torneios/${tournament.id}`}>
                        <Button variant="secondary" size="sm">
                          Gerenciar
                        </Button>
                      </Link>
                      <TournamentStatusActions
                        tournamentId={tournament.id}
                        currentStatus={tournament.status}
                      />
                    </div>
                  </div>
                </Card>
              ))}
            </section>
          ))}
        </div>
      )}

      {staff?.isOwner && <TournamentDiscountCard />}
    </div>
  )
}
