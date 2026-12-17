// app/(dashboard)/home/page.tsx
// force-dynamic explícito: o puxar-para-atualizar do app (PullToRefresh) chama
// router.refresh() e precisa que este RSC seja sempre rebuscado, nunca servido
// de cache — senão o gesto anima mas devolve os mesmos dados.
export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, createAdminClient, getActiveMembership, getActiveOrgId, getAuthUser, getMemberships } from '@/lib/supabase/server'
import { hasStudentAccess } from '@/lib/org/activeOrg'
import { formatDate } from '@/lib/utils/dateHelpers'
import { HeroHeader } from '@/features/home/HeroHeader'
import { SpotlightRow } from '@/features/home/SpotlightRow'
import type { AgendaSession } from '@/features/home/agendaTypes'
import { SelfCheckinCard, type SelfCheckinCandidate } from '@/features/home/SelfCheckinCard'
import { SelfCheckinModal } from '@/features/home/SelfCheckinModal'
import { Reveal } from '@/components/ui/Reveal'
import { computeProgress } from '@/lib/checkin/progress'
import { getMonthWindow } from '@/lib/utils/monthWindow'
import { countDistinctCheckinDays } from '@/lib/checkin/monthlyProgress'
import {
  summarizeMissedCheckins,
  type MissedCheckinSummary,
} from '@/lib/checkin/missedCheckins'
import { getMissedCheckinSettings } from '@/features/checkin/missedCheckinSettings'
import { getStudentFrequency } from '@/features/relatorios/query'
import { StudentFrequencyCard } from '@/features/relatorios/StudentFrequencyCard'
import { CalendarDays } from 'lucide-react'
import { RecommendationBanner } from '@/features/financeiro/RecommendationBanner'
import { PERIODICITY_LABELS } from '@/lib/billing/periodicity'
import { getClassRules } from '@/features/aulas/classRulesQuery'
import { getBookingContext, EMPTY_BOOKING_CONTEXT, loadWeekAgendaSessions } from '@/features/agenda/studentAgendaQuery'
import { buttonClasses } from '@/components/ui/Button'
import { RulesCard } from '@/features/home/RulesCard'
import { brtToday } from '@/lib/utils/gridSchedule'
import { AppCheckinCard } from '@/features/checkin/AppCheckinCard'
import { getAppCheckinState } from '@/features/checkin/appCheckinQueries'
import { RetroEntryCard } from '@/features/retrospectiva/RetroEntryCard'
import { getRetroEntryTreinos } from '@/features/retrospectiva/loaders'
import { shouldShowEntry } from '@/lib/retrospectiva/period'
import type { Profile, Periodicity, MissedCheckinStatus } from '@/types'

// O check-in pelo app (server action desta página) lê o print com OCR. A leitura
// tem teto de 6 s (lib/checkin/receiptReader.ts); isto só garante que a função
// não seja cortada antes, na partida a frio, quando o leitor ainda sobe.
export const maxDuration = 20

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export default async function HomePage() {
  const supabase = createClient()
  const user = await getAuthUser()
  if (!user) redirect('/login')

  // Quem ainda não é aluno de nenhuma academia não tem agenda, plano nem
  // presença: a Home inteira sairia vazia. O lugar dele é a descoberta.
  const memberships = await getMemberships()
  if (!hasStudentAccess(memberships)) redirect('/explorar')

  // brtToday, não toISOString: a Vercel roda em UTC, então das 21h à meia-noite
  // BRT o "hoje" cru já era amanhã — a agenda pulava o dia e o corte de
  // `attendanceReport` tratava as aulas de amanhã como passadas.
  const today = brtToday(new Date())
  const adminClient = createAdminClient()

  // Campos por-academia vêm da membership da academia ativa; identidade (full_name) de profiles.
  const orgId = await getActiveOrgId()

  // Porta da Retrospectiva 2026: a leitura começa aqui, em paralelo com o resto da página, e
  // só é aguardada na hora de renderizar. É enfeite (nunca o que o aluno veio fazer): se a
  // leitura falhar, a home sai sem o card, e o erro vai para o log em vez de sumir.
  const retroEntry = orgId
    ? getRetroEntryTreinos(adminClient, { orgId, studentId: user.id, today }).catch((error: unknown) => {
        console.error('[retrospectiva] entrada da home falhou', error)
        return null
      })
    : null

  const membership = await getActiveMembership()

  // Plano, cota e confirmação de presença da academia: a mesma leitura que a /agenda usa.
  const { plan, quotaOn, quota, hasPlanQuota, selfCheckinEnabled } = orgId
    ? await getBookingContext(adminClient, { orgId, userId: user.id, today })
    : EMPTY_BOOKING_CONTEXT

  const { data: recRaw } = await adminClient
    .from('plan_recommendations')
    .select('id, plan_id, billing_option_id, subscription_plans(name), plan_billing_options(periodicity, price)')
    .eq('student_id', user.id)
    .eq('organization_id', orgId)
    .eq('status', 'pending')
    .maybeSingle()

  const recPlan = recRaw
    ? ((Array.isArray(recRaw.subscription_plans) ? recRaw.subscription_plans[0] : recRaw.subscription_plans) as { name: string } | null)
    : null
  const recOption = recRaw
    ? ((Array.isArray(recRaw.plan_billing_options) ? recRaw.plan_billing_options[0] : recRaw.plan_billing_options) as { periodicity: Periodicity; price: number } | null)
    : null

  // CTA de assinatura: só para quem não é Wellhub/TotalPass puro (esses não
  // precisam assinar no app) e ainda não tem plano ativo/pendente. Aluno
  // híbrido (parceiro + assinatura própria) cai fora do CTA porque já tem sub.
  const { data: existingSub } = await adminClient
    .from('student_subscriptions')
    .select('id')
    .eq('student_id', user.id)
    .eq('organization_id', orgId)
    .in('status', ['active', 'past_due', 'pending_payment'])
    .maybeSingle()

  const [{ data: profileData }, { count: weeklyClassesCount }] = await Promise.all([
    supabase
      .from('profiles')
      .select('full_name, gender')
      .eq('id', user.id)
      .single(),
    supabase
      .from('enrollments')
      .select('id', { count: 'exact', head: true })
      .eq('student_id', user.id)
      .eq('organization_id', orgId)
      .eq('is_active', true),
  ])

  const profile = profileData as Pick<Profile, 'full_name' | 'gender'> | null
  const showCredits = !membership?.partner
  const isPartner = !!membership?.partner
  // Não mostra o CTA genérico se já existe uma recomendação de plano do admin
  // (mais específica) ou se o aluno já tem plano/pendência em andamento.
  const showPlanCTA = !isPartner && !existingSub && !recRaw
  // Check-in Wellhub pelo app: só na arena que ligou a função e não tem a
  // integração conectada, e só para o aluno do plano Wellhub.
  const appCheckin = isPartner && orgId
    ? await getAppCheckinState(adminClient, {
        orgId,
        studentId: user.id,
        partner: membership?.partner ?? null,
        today,
      })
    : null
  let checkinProgress: ReturnType<typeof computeProgress> | null = null
  let missedCheckins: MissedCheckinSummary | null = null
  if (isPartner && membership && orgId) {
    // Dias DISTINTOS, não linhas: duas aulas na terça contam 1 pra meta do mês
    // (spec 2026-07-29-checkin-diario-unico).
    const done = await countDistinctCheckinDays(
      adminClient,
      user.id,
      orgId,
      getMonthWindow(new Date()),
    )
    checkinProgress = computeProgress(membership.monthly_checkin_target, done)

    const [{ data: missedRaw }, { blockLimit }] = await Promise.all([
      adminClient
        .from('missed_checkins')
        .select('id, session_date, amount, status')
        .eq('student_id', user.id)
        .eq('organization_id', orgId)
        .eq('status', 'open'),
      getMissedCheckinSettings(adminClient, orgId),
    ])
    const summary = summarizeMissedCheckins(
      ((missedRaw ?? []) as {
        id: string
        session_date: string
        amount: number | string
        status: MissedCheckinStatus
      }[]).map((r) => ({
        id: r.id,
        sessionDate: r.session_date,
        amount: Number(r.amount),
        status: r.status,
      })),
      blockLimit,
    )
    if (summary.openCount > 0) missedCheckins = summary
  }
  const frequencyWindow = getMonthWindow(new Date())
  const frequency = orgId
    ? await getStudentFrequency(orgId, user.id, frequencyWindow, today)
    : null
  // Regras do sistema para o modal do dashboard — derivadas da MESMA
  // configuração usada acima (lib/aulas/classRules.ts), nunca texto fixo.
  const ruleSections = orgId
    ? await getClassRules(adminClient, {
        orgId,
        plan,
        quotaEnforced: quotaOn,
        isPartner,
        selfCheckinEnabled,
      })
    : []

  // A ficha da aula (quem vai, fila, minha reserva, linhas dos dependentes) é montada em
  // features/agenda/studentAgendaQuery.ts: a /agenda abre o MESMO modal, e duas montagens
  // separadas divergiriam.
  const agendaSessions: AgendaSession[] = await loadWeekAgendaSessions(
    { supabase, adminClient },
    {
      orgId: orgId!,
      userId: user.id,
      today,
      partner: membership?.partner ?? null,
      creditsBalance: membership?.credits_balance ?? 0,
      gender: profile?.gender ?? null,
      context: { plan, quotaOn, quota, hasPlanQuota, selfCheckinEnabled },
    },
  )

  // Destaque: as aulas do aluno vêm primeiro; sem nenhuma, oferece as que ainda
  // têm vaga. O card final é escolhido no cliente, pelo relógio do aluno.
  //
  // Vai a sessão INTEIRA, não um resumo: o card abre a mesma ficha da agenda, e
  // ela precisa de quem vai, fila de espera e a reserva do aluno para poder
  // oferecer entrar ou sair.
  const mySessions = agendaSessions.filter((s) => s.mine || s.fixed)
  // Aula cancelada nunca vai para o destaque: a home existe para dizer "é aqui
  // que você vai agora", e apontar para uma aula que não vai acontecer é o
  // oposto do objetivo. Ela continua visível na faixa da semana, marcada.
  const spotlightCandidates: AgendaSession[] = (
    mySessions.length > 0
      ? mySessions.filter((s) => !s.cancelled)
      : agendaSessions.filter((s) => !s.cancelled && s.booked < s.capacity)
  ).slice(0, 6)

  // Candidatas ao atalho de confirmação na home. Qual (se alguma) tem a janela
  // aberta é decisão do cliente, pelo relógio do aluno.
  const selfCheckinCandidates: SelfCheckinCandidate[] = mySessions
    .filter((s) => s.selfCheckin)
    .map((s) => ({
      sessionId: s.id,
      className: s.className,
      start: s.start,
      end: s.end,
      view: s.selfCheckin!,
    }))

  // null = sem academia, entrada já encerrada (depois de ENTRY_UNTIL nem toca o banco) ou falha.
  const retroTreinos = retroEntry ? await retroEntry : null

  return (
    <div className="space-y-5 p-4 pb-24">
      {recRaw && (
        <RecommendationBanner
          recommendationId={recRaw.id as string}
          planName={recPlan?.name ?? 'Plano'}
          periodicityLabel={PERIODICITY_LABELS[recOption?.periodicity ?? 'monthly']}
          price={recOption?.price ?? 0}
        />
      )}

      <Reveal step={0}>
        <div data-tour="tour-aluno-progresso">
          <HeroHeader
            name={profile?.full_name?.split(' ')[0] ?? 'atleta'}
            stats={[
              ...(showCredits
                ? [{ label: 'Créditos', value: membership?.credits_balance ?? 0 }]
                : [{ label: 'Plano', value: membership?.partner === 'wellhub' ? 'Wellhub' : 'TotalPass' }]),
              { label: 'Aulas/semana', value: weeklyClassesCount ?? 0 },
              // A terceira pastilha responde "quanto do meu mês já usei". Para
              // quem é Wellhub/TotalPass isso é a meta de check-ins (o que ele
              // precisa bater para não ser cobrado); para quem assina plano, a
              // cota de aulas. São a mesma pergunta com fonte diferente, então
              // ocupam o mesmo lugar em vez de um card extra só para o parceiro.
              ...(checkinProgress && checkinProgress.target > 0
                ? [{
                    label: `Check-ins do mês · ${membership?.partner === 'wellhub' ? 'Wellhub' : 'TotalPass'}`,
                    value: `${checkinProgress.done}/${checkinProgress.target}`,
                    progress: checkinProgress.done / checkinProgress.target,
                    hint:
                      checkinProgress.remaining > 0
                        ? `Faltam ${checkinProgress.remaining} para a meta`
                        : 'Meta do mês batida!',
                  }]
                : quota
                  ? [{
                      label: `Aulas do plano ${plan?.cycle === 'weekly' ? 'nesta semana' : 'neste mês'}`,
                      value: `${quota.used}/${quota.limit}`,
                      progress: quota.limit > 0 ? quota.used / quota.limit : undefined,
                    }]
                  : [{ label: 'Nesta semana', value: mySessions.length }]),
            ]}
          />
        </div>
      </Reveal>

      {/* Parceiro (Wellhub/TotalPass) é isento da cota mesmo com plano híbrido
          vinculado — mesma regra de resolveClassAccess. Mostra o "X de Y" pro
          aluno acompanhar, mas nunca o aviso de bloqueio, que não se aplica. */}
      {quota?.remaining === 0 && !isPartner && (
        <Reveal step={1}>
          <p className="text-xs text-brand-400 -mt-2">
            Cota esgotada. Cancele uma aula futura ou compre uma avulsa.
          </p>
        </Reveal>
      )}

      {/* Saldo acumulado: sem esta linha o total cresce sem explicação ("por que
          tenho 13 aulas se meu plano é de 8?") e vira dúvida no grupo. */}
      {!!quota?.carriedIn && !isPartner && (
        <Reveal step={1}>
          <p className="-mt-2 text-xs text-slate-400">
            Inclui {quota.carriedIn} {quota.carriedIn === 1 ? 'aula guardada' : 'aulas guardadas'}{' '}
            {plan?.cycle === 'weekly' ? 'da semana anterior' : 'do mês anterior'}.
          </p>
        </Reveal>
      )}

      {appCheckin?.available && (
        <Reveal step={1}>
          <AppCheckinCard today={appCheckin.today} />
        </Reveal>
      )}

      <Reveal step={1}>
        <RulesCard sections={ruleSections} />
      </Reveal>

      {selfCheckinCandidates.length > 0 && (
        <Reveal step={1}>
          <SelfCheckinCard candidates={selfCheckinCandidates} />
          <SelfCheckinModal candidates={selfCheckinCandidates} />
        </Reveal>
      )}

      {/* Check-in que não aconteceu: a academia perdeu o repasse daquela aula.
          Bloqueado ganha o card em destaque; quem só acumulou, a linha discreta —
          mesma gradação do aviso de cota acima. */}
      {missedCheckins && (
        <Reveal step={2}>
          {missedCheckins.blocked ? (
            <Link href="/financeiro" className="group block">
              <div className="sheen relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-brand-600 to-brand-800 p-4 shadow-[0_18px_44px_-26px_rgb(var(--brand-600)/0.95)] transition-transform duration-200 group-hover:-translate-y-0.5">
                <div className="relative flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-white">Agendamento bloqueado</p>
                    <p className="mt-0.5 text-xs text-white/80">
                      {missedCheckins.openCount} check-in
                      {missedCheckins.openCount !== 1 ? 's' : ''} do parceiro em aberto
                      {missedCheckins.openAmount > 0
                        ? ` · ${BRL.format(missedCheckins.openAmount)}`
                        : ''}
                      . Resolva para voltar a agendar.
                    </p>
                  </div>
                  <span className="text-lg text-white transition-transform duration-200 group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
              </div>
            </Link>
          ) : (
            <Link href="/financeiro" className="block text-xs text-brand-400 hover:text-brand-300">
              {missedCheckins.openCount} check-in
              {missedCheckins.openCount !== 1 ? 's' : ''} do parceiro em aberto
              {missedCheckins.openAmount > 0
                ? ` (${BRL.format(missedCheckins.openAmount)})`
                : ''}
              {missedCheckins.untilBlock !== null && missedCheckins.untilBlock > 0
                ? `. Mais ${missedCheckins.untilBlock} e seu agendamento é bloqueado.`
                : '.'}{' '}
              Resolver →
            </Link>
          )}
        </Reveal>
      )}

      {/* Próxima aula e frequência dividem a linha: são os dois retratos do
          "como estou" e nenhum dos dois precisa da largura inteira. Sem aula à
          frente, o SpotlightRow devolve só a frequência, ocupando tudo. */}
      <Reveal step={1}>
        <SpotlightRow candidates={spotlightCandidates} todayISO={today}>
          <StudentFrequencyCard totals={frequency} periodLabel={formatDate(today, 'MMMM')} />
        </SpotlightRow>
        {/* A agenda inteira (semana e mês) saiu da Home e vive em /agenda. */}
        <Link href="/agenda" className={buttonClasses({ variant: 'ghost', className: 'mt-3 w-full gap-2' })}>
          <CalendarDays aria-hidden className="h-4 w-4 shrink-0 text-brand-500" />
          Ver agenda
        </Link>
      </Reveal>

      {/* Retrospectiva 2026: do deploy até ENTRY_UNTIL e só para quem passa do piso de treinos
          (shouldShowEntry). Mesmo passo da cascata do CTA de plano logo abaixo. */}
      {retroTreinos !== null && shouldShowEntry(retroTreinos, today) && (
        <Reveal step={2}>
          <RetroEntryCard treinos={retroTreinos} />
        </Reveal>
      )}

      {showPlanCTA && (
        <Reveal step={2}>
          <Link href="/financeiro" className="group block">
            <div className="sheen relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-brand-600 to-brand-800 p-4 shadow-[0_18px_44px_-26px_rgb(var(--brand-600)/0.95)] transition-transform duration-200 group-hover:-translate-y-0.5">
              <div className="relative flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-white">Assine um plano</p>
                  <p className="mt-0.5 text-xs text-white/80">
                    Aulas incluídas todo mês, sem pagar aula avulsa.
                  </p>
                </div>
                <span className="shrink-0 text-xl text-white transition-transform group-hover:translate-x-1">
                  →
                </span>
              </div>
            </div>
          </Link>
        </Reveal>
      )}
    </div>
  )
}
