// Uma seção do Perfil por vez. Antes a página lia TUDO (assinatura, pagamentos, dependentes,
// frequência, férias...) para montar 15 blocos; agora cada seção lê só o que mostra.
import Link from 'next/link'
import {
  createAdminClient,
  getActiveMembership,
  getActiveOrgId,
  getAuthUser,
  getCurrentOrg,
} from '@/lib/supabase/server'
import { SubscriptionCard } from '@/features/financeiro/SubscriptionCard'
import { PaymentHistory } from '@/features/financeiro/PaymentHistory'
import { MedicalForm } from '@/features/perfil/MedicalForm'
import { GenderForm } from '@/features/perfil/GenderForm'
import { SportsForm } from '@/features/perfil/SportsForm'
import { LigaOptOutForm } from '@/features/perfil/LigaOptOutForm'
import { AvatarForm } from '@/features/perfil/AvatarForm'
import { PersonalDataForm } from '@/features/perfil/PersonalDataForm'
import { AccountSecurityForm } from '@/features/perfil/AccountSecurityForm'
import { NotificationToggle } from '@/features/perfil/NotificationToggle'
import { CalendarSyncForm } from '@/features/perfil/CalendarSyncForm'
import { DependentsSection } from '@/features/aulas/DependentsSection'
import { VacationPanel } from '@/features/aulas/VacationPanel'
import { listStudentVacations } from '@/features/aulas/vacationQueries'
import { SelfPartnerForm } from '@/features/checkin/SelfPartnerForm'
import { StudentFrequencyCard } from '@/features/relatorios/StudentFrequencyCard'
import { getStudentFrequency } from '@/features/relatorios/query'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { calendarFeedUrl } from '@/lib/aulas/calendarFeedUrl'
import { getMonthWindow } from '@/lib/utils/monthWindow'
import { formatDate } from '@/lib/utils/dateHelpers'
import { brtToday } from '@/lib/utils/gridSchedule'
import { StatCard } from '@/components/ui/StatCard'
import { AssessmentList } from '@/features/niveis/AssessmentList'
import { getStudentAssessments } from '@/features/niveis/queries'
import { levelLabel } from '@/lib/torneios/sportProfile'
import type { ProfileSlug } from '@/lib/perfil/profileNav'
import type { StudentSubscription, SubscriptionPlan, Payment, StudentLevel } from '@/types'

const CARD = 'bg-surface-card border border-surface-border rounded-xl p-4'

function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h1 className="text-xl font-bold text-white">{title}</h1>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

export async function renderProfileSection(slug: ProfileSlug) {
  const user = await getAuthUser()
  if (!user) return null
  const admin = createAdminClient()
  const orgId = await getActiveOrgId()
  const membership = await getActiveMembership()

  const identity = async () =>
    (await admin.from('profiles').select('full_name, gender, phone, avatar_url').eq('id', user.id).single()).data
  const medical = async () =>
    (
      await admin
        .from('medical_profiles')
        .select('birth_date, blood_type, emergency_name, emergency_phone, health_notes')
        .eq('profile_id', user.id)
        .maybeSingle()
    ).data

  switch (slug) {
    case 'dados': {
      const [i, m] = await Promise.all([identity(), medical()])
      return (
        <div className="space-y-4">
          <Heading title="Dados pessoais" />
          <div className={CARD}>
            <AvatarForm name={i?.full_name ?? ''} avatarUrl={i?.avatar_url ?? null} />
          </div>
          <div className={CARD}>
            <PersonalDataForm
              showBirthDate={!!orgId}
              initial={{ full_name: i?.full_name ?? '', phone: i?.phone ?? null, birth_date: m?.birth_date ?? null }}
            />
          </div>
        </div>
      )
    }
    case 'seguranca':
      return (
        <div className="space-y-4">
          <Heading title="Conta e segurança" />
          <div className={CARD}>
            <p className="mb-4 text-xs text-slate-500">
              Altere seu email de acesso ou defina uma nova senha. A troca de email exige confirmação por um link enviado ao
              novo endereço.
            </p>
            <AccountSecurityForm currentEmail={user.email ?? ''} />
          </div>
        </div>
      )
    case 'notificacoes':
      return (
        <div className="space-y-4">
          <Heading title="Notificações" />
          <div className={CARD}>
            <NotificationToggle />
          </div>
        </div>
      )
    case 'genero': {
      const i = await identity()
      return (
        <div className="space-y-4">
          <Heading title="Gênero" />
          <div className={CARD}>
            <p className="mb-4 text-xs text-slate-500">
              Usado para inscrição em torneios das categorias masculino/feminino/misto.
            </p>
            <GenderForm current={(i?.gender ?? null) as 'M' | 'F' | null} />
          </div>
        </div>
      )
    }
    case 'saude': {
      const m = await medical()
      return (
        <div className="space-y-4">
          <Heading title="Ficha médica" />
          <div className={CARD}>
            <p className="mb-4 text-xs text-slate-500">
              Informações de saúde para uso em caso de emergência durante a aula. Visível apenas para você e o professor.
            </p>
            <MedicalForm initial={m ?? null} />
          </div>
        </div>
      )
    }
    case 'plano': {
      const { data: raw } = await admin
        .from('student_subscriptions')
        .select('*, plan:subscription_plans(*)')
        .eq('student_id', user.id)
        .eq('organization_id', orgId)
        .eq('status', 'active')
        .order('starts_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      const subscription: StudentSubscription | null = raw
        ? ({
            id: raw.id,
            student_id: raw.student_id,
            payer_id: raw.payer_id,
            plan_id: raw.plan_id,
            status: raw.status,
            starts_at: raw.starts_at,
            ends_at: raw.ends_at,
            next_billing_at: raw.next_billing_at,
            discount_pct: raw.discount_pct,
            gateway_subscription_id: raw.gateway_subscription_id,
          } as StudentSubscription)
        : null
      const plan: SubscriptionPlan | null = raw?.plan ?? null
      const partner = membership?.partner ?? null
      const credits = membership?.credits_balance ?? 0

      const { data: txRaw } = partner
        ? { data: [] }
        : await admin
            .from('credit_transactions')
            .select('id, type, amount, reason, created_at, expires_at')
            .eq('student_id', user.id)
            .eq('organization_id', orgId)
            .eq('type', 'refunded')
            .gt('amount', 0)
            .order('created_at', { ascending: false })
            .limit(20)
      const tx = (txRaw ?? []) as { id: string; amount: number; reason: string; created_at: string; expires_at: string | null }[]

      return (
        <div className="space-y-4">
          <Heading title="Plano e créditos" />
          {/* Sempre visível: mesmo quem é de parceiro pode ter pendência de check-in pra resolver em
              /financeiro, e sem esse link fixo o único caminho até lá era o banner da Home. */}
          <Link href="/financeiro" className="block text-sm font-medium text-brand-500">
            Ver financeiro completo (planos, pagamentos) →
          </Link>
          {partner ? (
            <div className={CARD}>
              <p className="text-sm text-slate-300">
                Você acessa via <span className="font-medium capitalize text-brand-500">{partner}</span>. O check-in é
                registrado automaticamente.
              </p>
            </div>
          ) : (
            <>
              <StatCard label="Créditos" value={credits} />
              <SubscriptionCard subscription={subscription} plan={plan} creditsBalance={credits} />
              {tx.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-sm font-semibold text-white">Meus créditos</h2>
                  {tx.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-card px-4 py-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-white">{t.reason}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{new Date(t.created_at).toLocaleDateString('pt-BR')}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold text-green-400">+{t.amount}</p>
                        {t.expires_at ? (
                          <p className="text-xs text-slate-500">Expira {new Date(t.expires_at).toLocaleDateString('pt-BR')}</p>
                        ) : (
                          <p className="text-xs text-green-500">Sem vencimento</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )
    }
    case 'pagamentos': {
      const { data } = await admin
        .from('payments')
        .select('*')
        .eq('student_id', user.id)
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(50)
      const payments: Payment[] = data ?? []
      return (
        <div className="space-y-4">
          <Heading title="Pagamentos" />
          <PaymentHistory payments={payments} />
        </div>
      )
    }
    case 'frequencia': {
      // brtToday, não toISOString: em servidor UTC o "hoje" cru vira amanhã depois das 21h BRT, e a
      // janela do mês (getMonthWindow) já é BRT — misturar as bases fazia o corte discordar da janela.
      const hoje = brtToday(new Date())
      const ano = { from: `${hoje.slice(0, 4)}-01-01`, to: `${hoje.slice(0, 4)}-12-31` }
      const [mes, anoTot] = orgId
        ? await Promise.all([
            getStudentFrequency(orgId, user.id, getMonthWindow(new Date()), hoje),
            getStudentFrequency(orgId, user.id, ano, hoje),
          ])
        : [null, null]
      return (
        <div className="space-y-4">
          <Heading title="Minha frequência" />
          <StudentFrequencyCard totals={mes} periodLabel={formatDate(hoje, 'MMMM')} />
          <StudentFrequencyCard totals={anoTot} periodLabel={hoje.slice(0, 4)} />
        </div>
      )
    }
    case 'esportes': {
      const orgSports = await getOrgSports(orgId)
      return (
        <div className="space-y-4">
          <Heading title="Meus esportes" />
          <div className={CARD}>
            <p className="mb-4 text-xs text-slate-500">
              Define de quais rankings você participa nesta academia. Não limita quais aulas você pode reservar.
            </p>
            <SportsForm current={membership?.sports ?? []} orgSports={orgSports} />
          </div>
        </div>
      )
    }
    case 'liga':
      return (
        <div className="space-y-4">
          <Heading title="Liga" />
          <LigaOptOutForm optedOut={membership?.liga_opted_out ?? false} />
        </div>
      )
    case 'ferias': {
      const vacations = orgId ? await listStudentVacations(admin, user.id, orgId) : []
      return (
        <div className="space-y-4">
          <VacationPanel mode="student" vacations={vacations} />
        </div>
      )
    }
    case 'parceiro': {
      const partner = membership?.partner ?? null
      const partnerId =
        partner === 'wellhub' ? (membership?.wellhub_id ?? null) : partner === 'totalpass' ? (membership?.totalpass_id ?? null) : null
      // Mensalista ativo ⇒ trava o autoatendimento.
      const { data: active } = await admin
        .from('student_subscriptions')
        .select('id')
        .eq('student_id', user.id)
        .eq('organization_id', orgId)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle()
      return (
        <div className="space-y-4">
          <Heading title="Acesso por parceiro" />
          <div className={CARD}>
            <p className="mb-4 text-xs text-slate-500">
              Informe seu ID do Wellhub ou TotalPass para registrar seus check-ins automaticamente.
            </p>
            <SelfPartnerForm currentPartner={partner} currentPartnerId={partnerId} isActiveSubscriber={!!active} />
          </div>
        </div>
      )
    }
    case 'dependentes': {
      // Os dependentes têm membership na MESMA academia ativa. Inativado pela academia sai da lista:
      // ele não agenda nem pontua mais, e mantê-lo visível sugeriria o contrário.
      const { data: memRaw } = await admin
        .from('memberships')
        .select('user_id, level')
        .eq('parent_id', user.id)
        .eq('organization_id', orgId)
        .eq('is_dependent', true)
        .is('archived_at', null)
      const mems = (memRaw ?? []) as { user_id: string; level: StudentLevel }[]
      const ids = mems.map((d) => d.user_id)
      const { data: namesRaw } = ids.length > 0 ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] }
      const nameById = new Map<string, string>(((namesRaw ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]))
      const dependents = mems.map((d) => ({ id: d.user_id, full_name: nameById.get(d.user_id) ?? '', level: d.level }))
      return (
        <div className="space-y-4">
          <Heading title="Dependentes (Kids)" />
          <div className={CARD}>
            <DependentsSection initialDependents={dependents} />
          </div>
        </div>
      )
    }
    case 'avaliacao': {
      if (!orgId) return null
      const items = await getStudentAssessments(orgId, user.id)
      return (
        <div className="space-y-4">
          <Heading title="Minha avaliação" hint="O professor registra notas por habilidade e, se for o caso, atualiza o seu nível." />
          {membership && (
            <div className={CARD}>
              <p className="text-xs text-slate-400">Seu nível hoje</p>
              <p className="mt-0.5 text-lg font-bold text-white">{levelLabel(membership.level as StudentLevel, null)}</p>
            </div>
          )}
          <AssessmentList items={items} emptyText="Você ainda não foi avaliado. Quando o professor registrar uma avaliação, ela aparece aqui." />
        </div>
      )
    }
    case 'agenda': {
      const org = await getCurrentOrg()
      return (
        <div className="space-y-4">
          <Heading title="Agenda externa" />
          <div className={CARD}>
            <CalendarSyncForm
              enabled={membership?.calendar_sync_enabled ?? false}
              url={membership?.calendar_feed_token ? calendarFeedUrl(membership.calendar_feed_token) : null}
              calendarName={`Agenda ${org?.name ?? 'ArenaOrbi'}`}
            />
          </div>
        </div>
      )
    }
  }
}
