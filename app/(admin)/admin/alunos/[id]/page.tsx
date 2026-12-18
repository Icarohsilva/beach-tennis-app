// app/(admin)/alunos/[id]/page.tsx
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
import { getMonthWindow } from '@/lib/utils/monthWindow'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StudentProfileClient } from './StudentProfileClient'
import { StudentIdentityCard } from './StudentIdentityCard'
import { StudentMedicalCard } from './StudentMedicalCard'
import { DeleteStudentPermanentlyButton } from './DeleteStudentPermanentlyButton'
import { RecommendPlanCard } from './RecommendPlanCard'
import { getOrgDefaultCheckinTarget } from '@/lib/checkin/orgCheckinTarget'
import { getOrgSports } from '@/lib/arenas/orgSports'
import { formatDate } from '@/lib/utils/dateHelpers'
import type { Profile, Membership, Enrollment, Class, StudentLevel, PlanBillingOption } from '@/types'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { VacationPanel } from '@/features/aulas/VacationPanel'
import { CollapsibleCard } from '@/components/ui/CollapsibleCard'
import { AssessmentForm } from '@/features/niveis/AssessmentForm'
import { AssessmentList } from '@/features/niveis/AssessmentList'
import { getStudentAssessments } from '@/features/niveis/queries'
import { listStudentVacations } from '@/features/aulas/vacationQueries'

interface Props {
  params: { id: string }
}

const paymentLabel: Record<string, string> = {
  subscriber: 'Mensalista',
  per_class: 'Avulso',
  wellhub: 'Wellhub',
  totalpass: 'Totalpass',
}

export default async function StudentProfilePage({ params }: Props) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  const adminClient = createAdminClient()
  const orgId = await getCurrentOrgId()
  if (!orgId) notFound()

  // Campos por-academia vêm da membership da academia ativa: um aluno
  // multi-vínculo só é gerenciável aqui se tiver membership nesta org, e seus
  // valores (nível, tipo, créditos, etc.) são os desta academia.
  const { data: membership } = await adminClient
    .from('memberships')
    .select(
      // `archived_at` entra, mas a ficha NÃO filtra por ele: é justamente aqui que o
      // admin vê que o cadastro está inativo e o reativa.
      'level, sports, payment_type, contract_active, is_dependent, parent_id, age_group, credits_balance, monthly_checkin_target, pending_partner, wellhub_id, totalpass_id, partner, archived_at',
    )
    .eq('user_id', params.id)
    .eq('organization_id', orgId)
    .eq('role', 'student')
    .single()

  if (!membership) notFound()

  // Identidade (compartilhada entre academias) vem de profiles.
  const { data: profile } = await adminClient
    .from('profiles')
    .select('id, full_name, phone, avatar_url, gender, deleted_at')
    .eq('id', params.id)
    .single()

  if (!profile) notFound()

  // Identidade (profiles) + campos por-academia (membership da org ativa).
  const student = {
    ...(profile as Pick<Profile, 'id' | 'full_name' | 'phone' | 'avatar_url' | 'gender' | 'deleted_at'>),
    ...(membership as Pick<
      Membership,
      'level' | 'sports' | 'payment_type' | 'contract_active' | 'is_dependent' | 'parent_id' | 'age_group' | 'credits_balance' | 'monthly_checkin_target' | 'pending_partner' | 'wellhub_id' | 'totalpass_id' | 'partner' | 'archived_at'
    >),
    organization_id: orgId,
  }

  // E-mail (login) vive em auth.users — user_emails é a view de leitura só
  // para service role (ver 20260714000100_user_emails_view.sql). null =
  // cadastro gerenciado, sem login.
  const { data: emailRow } = await adminClient
    .from('user_emails')
    .select('email')
    .eq('id', params.id)
    .maybeSingle()
  const studentEmail = (emailRow?.email as string | null) ?? null

  // Ficha médica: leitura só (quem edita é o próprio aluno em /perfil).
  const { data: medicalRow } = await adminClient
    .from('medical_profiles')
    .select('birth_date, blood_type, emergency_name, emergency_phone, health_notes')
    .eq('profile_id', params.id)
    .maybeSingle()

  // Cardápio de modalidades da academia — domínio do seletor de esportes do aluno.
  const orgSports = await getOrgSports(orgId)
  const assessments = await getStudentAssessments(orgId, student.id)
  const vacations = await listStudentVacations(adminClient, params.id, orgId)

  // Meta mensal padrão da academia: pré-preenche o campo de meta quando o aluno
  // ainda não tem uma própria (ex.: recém-vinculado a parceiro).
  const orgDefaultTarget = await getOrgDefaultCheckinTarget(adminClient, orgId)

  // Fetch active enrollments with class info
  const { data: enrollmentsRaw } = await adminClient
    .from('enrollments')
    .select('*, class:classes(id, name, level, type, day_of_week, start_time, end_time)')
    .eq('student_id', params.id)
    .eq('organization_id', orgId)
    .eq('is_active', true)
    .order('class(day_of_week)', { ascending: true })

  type EnrollmentWithClass = Enrollment & {
    class: Pick<Class, 'id' | 'name' | 'level' | 'type' | 'day_of_week' | 'start_time' | 'end_time'>
  }
  const enrollments = (enrollmentsRaw ?? []) as EnrollmentWithClass[]

  // Fetch all active classes (for enrollment picker)
  const { data: allClassesRaw } = await adminClient
    .from('classes')
    .select('id, name, level, type, day_of_week, start_time, end_time, max_students, is_active')
    .eq('is_active', true)
    .eq('organization_id', orgId)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true })

  const allClasses = (allClassesRaw ?? []) as Class[]

  // Get enrollment counts to filter full classes
  const classIds = allClasses.map((c) => c.id)
  const { data: enrollCountsRaw } =
    classIds.length > 0
      ? await adminClient
          .from('enrollments')
          .select('class_id')
          .in('class_id', classIds)
          .eq('is_active', true)
      : { data: [] }

  const enrollCountMap = new Map<string, number>()
  for (const e of (enrollCountsRaw ?? []) as { class_id: string }[]) {
    enrollCountMap.set(e.class_id, (enrollCountMap.get(e.class_id) ?? 0) + 1)
  }

  const availableClasses = allClasses
    .filter((c) => {
      // Kids classes only available if student is a dependent (admin override)
      if (c.type === 'kids' && !student.is_dependent) return false
      // Adult classes only for non-dependents
      if (c.type === 'adult' && student.is_dependent) return false
      const count = enrollCountMap.get(c.id) ?? 0
      return count < c.max_students
    })
    .map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      type: c.type,
      day_of_week: c.day_of_week,
      start_time: c.start_time,
      end_time: c.end_time,
    }))

  // Fetch dependents (if student is not a dependent themselves). Vínculo
  // pai/dependente é por-academia: vem das memberships desta org. Identidade
  // (full_name) vem de profiles via join.
  // Inclui os inativos, marcados: escondê-los aqui deixaria o admin sem nenhum
  // caminho para reativar um dependente que ele mesmo inativou (a listagem geral
  // também os filtra). Quem separa ativo de inativo é a UI.
  const dependents: { id: string; full_name: string; level: StudentLevel; archivedAt: string | null }[] = []
  if (!student.is_dependent) {
    const { data: depsRaw } = await adminClient
      .from('memberships')
      .select('user_id, level, archived_at, profiles:profiles!memberships_user_id_fkey!inner(full_name)')
      .eq('parent_id', params.id)
      .eq('is_dependent', true)
      .eq('organization_id', orgId)

    type DepRow = {
      user_id: string
      level: StudentLevel
      archived_at: string | null
      profiles: { full_name: string } | { full_name: string }[] | null
    }
    for (const d of (depsRaw ?? []) as unknown as DepRow[]) {
      const prof = Array.isArray(d.profiles) ? d.profiles[0] : d.profiles
      dependents.push({
        id: d.user_id,
        full_name: prof?.full_name ?? '',
        level: d.level,
        archivedAt: d.archived_at,
      })
    }
    dependents.sort((a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'))
  }

  // Responsável do dependente: a ficha precisa dizer de quem ele é e dar o
  // caminho de volta. `parent_id` já vinha na membership e nunca era usado.
  let guardian: { id: string; full_name: string } | null = null
  if (student.is_dependent && student.parent_id) {
    const { data: guardianRaw } = await adminClient
      .from('profiles')
      .select('id, full_name')
      .eq('id', student.parent_id)
      .maybeSingle()
    if (guardianRaw) guardian = guardianRaw as { id: string; full_name: string }
  }

  // Fetch active subscription plans (for plan assignment)
  const { data: plansRaw } = await adminClient
    .from('subscription_plans')
    .select('id, name, classes_per_week, is_active')
    .eq('is_active', true)
    .eq('organization_id', orgId)
    .order('classes_per_week', { ascending: true })

  const availablePlans = (plansRaw ?? []) as {
    id: string
    name: string
    classes_per_week: number
    is_active: boolean
  }[]

  // Opções de cobrança à venda (para o card "Indicar plano")
  const { data: billingOptionsRaw } = await adminClient
    .from('plan_billing_options')
    .select('*')
    .eq('organization_id', orgId)
    .eq('is_enabled', true)

  // Fetch current subscription for this student — inclui pending_payment e
  // past_due, não só active: sem isso a academia não vê (nem consegue
  // cancelar) uma assinatura travada aguardando pagamento.
  const { data: currentSubRaw } = await adminClient
    .from('student_subscriptions')
    .select('id, plan_id, status, starts_at, gateway, current_period_end, plan:subscription_plans(id, name)')
    .eq('student_id', params.id)
    .eq('organization_id', orgId)
    .in('status', ['active', 'past_due', 'pending_payment'])
    .order('starts_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const currentSubscription = currentSubRaw as {
    id: string
    plan_id: string
    status: string
    starts_at: string
    gateway: string
    current_period_end: string | null
    plan: { id: string; name: string } | null
  } | null

  // Recent credit transactions (always fetched, for all payment types)
  const { data: creditsRaw } = await adminClient
    .from('credit_transactions')
    .select('id, type, amount, reason, created_at, expires_at')
    .eq('student_id', params.id)
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false })
    .limit(15)

  const credits = (creditsRaw ?? []) as {
    id: string
    type: string
    amount: number
    reason: string
    created_at: string
    expires_at: string | null
  }[]

  // Check-ins do mês corrente (Wellhub/TotalPass)
  const { from: monthFrom, to: monthTo } = getMonthWindow(new Date())
  const { data: checkinsRaw } = await adminClient
    .from('checkins')
    .select('id, partner, checkin_date, session_id, validation, created_at')
    .eq('student_id', params.id)
    .eq('organization_id', orgId)
    .gte('checkin_date', monthFrom)
    .lte('checkin_date', monthTo)
    .order('checkin_date', { ascending: false })

  const checkins = (checkinsRaw ?? []) as {
    id: string
    partner: 'wellhub' | 'totalpass'
    checkin_date: string
    session_id: string | null
    validation: string
    created_at: string
  }[]

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Breadcrumb — o responsável entra como degrau para o admin saber de onde
          o dependente vem e voltar num toque. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
        <Link href="/admin/alunos" className="hover:text-white transition-colors">
          Alunos
        </Link>
        {guardian && (
          <>
            <span>/</span>
            <Link
              href={`/admin/alunos/${guardian.id}`}
              className="max-w-[12rem] truncate hover:text-white transition-colors"
            >
              {guardian.full_name}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="min-w-0 truncate text-white">{student.full_name}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold text-white break-words">
              {student.full_name}
            </h1>
            {student.is_dependent && <Badge variant="kids">KIDS</Badge>}
            {student.deleted_at ? (
              <Badge variant="danger">EXCLUÍDO</Badge>
            ) : (
              student.archived_at && <Badge variant="default">INATIVO</Badge>
            )}
          </div>

          {guardian && (
            <p className="mb-1.5 text-sm text-slate-400">
              Responsável:{' '}
              <Link
                href={`/admin/alunos/${guardian.id}`}
                className="font-semibold text-brand-500 hover:text-brand-400 transition-colors"
              >
                {guardian.full_name}
              </Link>
            </p>
          )}
          <div className="flex flex-wrap gap-3 text-sm text-slate-400">
            {student.phone && <span>📞 {student.phone}</span>}
            <span
              className={
                student.payment_type !== 'subscriber' || student.contract_active
                  ? 'text-green-400'
                  : 'text-red-400'
              }
            >
              {paymentLabel[student.payment_type] ?? student.payment_type}
              {student.payment_type === 'subscriber' && !student.contract_active && ' (inativo)'}
            </span>
            {student.payment_type === 'subscriber' && (
              <span className="text-slate-300">
                {student.credits_balance} crédito{student.credits_balance !== 1 ? 's' : ''}
              </span>
            )}
            {student.partner && (
              <Badge variant="default">
                {student.partner === 'wellhub' ? 'Wellhub' : 'TotalPass'}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Excluído permanentemente: identidade já foi anonimizada e o login
          removido — não há mais o que editar, matricular ou cobrar. A ficha
          para por aqui de propósito, em vez de mostrar seções em branco. */}
      {student.deleted_at ? (
        <div className="rounded-xl border border-red-900/50 bg-red-950/20 px-4 py-3">
          <p className="text-sm font-semibold text-white">
            Cadastro excluído permanentemente em {formatDate(student.deleted_at)}.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            O login foi removido e a identidade (nome, telefone, ficha médica) foi apagada.
            Presenças, pagamentos, créditos e pontos da Liga seguem guardados, sem nome ligado
            a eles. Não é possível reativar — só um cadastro novo dá acesso de volta.
          </p>
        </div>
      ) : (
        <>
          {/* Aviso de cadastro inativo. Fica ANTES do painel: quem abre esta ficha para
              matricular numa turma precisa saber, antes de tentar, que este aluno saiu da
              academia. */}
          {student.archived_at && (
            <div className="rounded-xl border border-slate-600/50 bg-slate-800/40 px-4 py-3">
              <p className="text-sm font-semibold text-white">
                Cadastro inativo nesta academia desde {formatDate(student.archived_at)}.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                O aluno não aparece nas listas, na chamada nem na Liga, e não pode ser
                agendado. O histórico de presenças e o extrato de créditos seguem
                intactos. Matrícula em turma e plano não voltam sozinhos ao reativar.
              </p>
            </div>
          )}

          {/* Identidade + ficha médica: fora do StudentProfileClient de propósito,
              mesmo motivo do VacationPanel — aquele componente já carrega 20+ props. */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StudentIdentityCard
              studentId={student.id}
              fullName={student.full_name}
              phone={student.phone}
              gender={student.gender}
              email={studentEmail}
            />
            <StudentMedicalCard medical={medicalRow ?? null} />
          </div>

          {/* Férias: fica FORA do StudentProfileClient de propósito — aquele
              componente já carrega 20 props, e férias é um assunto fechado em si. */}
          <VacationPanel mode="admin" studentId={student.id} vacations={vacations} />

          {/* Avaliação técnica: fechada por padrão (a ficha já é longa) e fora do StudentProfileClient
              pelo mesmo motivo das férias. Dependente não tem login para ler, mas o professor avalia. */}
          <CollapsibleCard
            title="Avaliação técnica"
            subtitle="Notas por habilidade e nível do aluno"
            meta={assessments.length > 0 ? `${assessments.length} registrada${assessments.length > 1 ? 's' : ''}` : undefined}
          >
            <div className="space-y-5">
              <AssessmentForm
                studentId={student.id}
                sports={(student.sports ?? []).length > 0 ? (student.sports as string[]) : orgSports}
                currentLevel={student.level as StudentLevel}
              />
              {assessments.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase text-slate-500">Histórico</p>
                  <AssessmentList items={assessments} emptyText="" />
                </div>
              )}
            </div>
          </CollapsibleCard>

          {/* Interactive section (level, enrollments, dependents, subscription) */}
          <Card>
            <StudentProfileClient
          studentId={student.id}
          organizationId={student.organization_id}
          currentLevel={student.level as StudentLevel}
          currentAgeGroup={student.age_group === 'kids' ? 'kids' : 'adult'}
          currentSports={student.sports ?? []}
          orgSports={orgSports}
          currentCreditsBalance={student.credits_balance}
          enrollments={enrollments}
          availableClasses={availableClasses}
          dependents={dependents}
          isDependent={student.is_dependent}
          availablePlans={availablePlans}
          currentSubscription={currentSubscription}
          paymentType={student.payment_type}
          partner={student.partner}
          wellhubId={student.wellhub_id}
          totalpassId={student.totalpass_id}
          monthlyTarget={student.monthly_checkin_target}
          orgDefaultTarget={orgDefaultTarget}
          pendingPartner={student.pending_partner}
          archivedAt={student.archived_at}
          hasActivePlan={Boolean(currentSubscription)}
          activeEnrollmentCount={enrollments.length}
          checkins={checkins}
        />
      </Card>

      <RecommendPlanCard
        studentId={params.id}
        plans={availablePlans.map((p) => ({ id: p.id, name: p.name }))}
        options={(billingOptionsRaw ?? []) as PlanBillingOption[]}
        mpSubscription={currentSubscription
          ? {
              status: currentSubscription.status,
              gateway: currentSubscription.gateway,
              current_period_end: currentSubscription.current_period_end,
            }
          : null}
      />

      {/* Credit management + history — visible for all students */}
      <section>
        <h2 className="text-base font-semibold text-white mb-3">Créditos</h2>
        <div className="space-y-2">
          {credits.length === 0 && (
            <p className="text-slate-500 text-sm px-1">Nenhuma transação de crédito.</p>
          )}
          {credits.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 px-4 py-3 bg-surface-card border border-surface-border rounded-xl text-sm"
            >
              <div className="min-w-0">
                <p className="text-white truncate">{t.reason}</p>
                <p className="text-slate-500 text-xs mt-0.5">
                  {new Date(t.created_at).toLocaleDateString('pt-BR')}
                  {t.expires_at &&
                    ` · expira ${new Date(t.expires_at).toLocaleDateString('pt-BR')}`}
                </p>
              </div>
              <span
                className={[
                  'font-semibold shrink-0',
                  t.amount > 0 ? 'text-green-400' : 'text-red-400',
                ].join(' ')}
              >
                {t.amount > 0 ? `+${t.amount}` : t.amount}
              </span>
            </div>
          ))}
        </div>
      </section>

          {/* Zona de risco: só existe depois de inativado nesta academia
              (canPermanentlyDelete). */}
          {student.archived_at && (
            <DeleteStudentPermanentlyButton studentId={student.id} fullName={student.full_name} />
          )}
        </>
      )}
    </div>
  )
}
