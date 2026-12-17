// app/(admin)/layout.tsx
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { Sparkles, Clock } from 'lucide-react'
import { createAdminClient, getStaffContext, getAuthUser } from '@/lib/supabase/server'
import Link from 'next/link'
import { Logo } from '@/components/ui/Logo'
import { AdminSidebar } from '@/components/nav/AdminSidebar'
import { AdminBottomNav } from '@/components/nav/AdminBottomNav'
import { AuroraBackground } from '@/components/ui/AuroraBackground'
import { buildAdminNav } from '@/lib/nav/adminNav'
import { getPlatformAccess } from '@/lib/billing/access'
import { accentVars } from '@/lib/branding/theme'
import { SuspendedNotice } from '@/components/ui/SuspendedNotice'
import { TourProvider } from '@/components/tour/TourProvider'
import { InstallGate } from '@/components/pwa/InstallGate'
import { hasCourtsAddon } from '@/lib/billing/courtsAddonAccess'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')
  if (user.user_metadata?.must_change_password === true) redirect('/definir-senha')

  // Contexto de staff da academia ATIVA (papel/dono vêm da membership, não de profiles).
  const ctx = await getStaffContext()
  if (!ctx) redirect('/home')

  // Use admin client for role check — bypasses RLS, gets ground-truth role
  const adminClient = createAdminClient()
  // Gate de papel: a membership da academia ativa precisa ser admin.
  const { data: membership } = await adminClient
    .from('memberships')
    .select('role')
    .eq('user_id', ctx.userId)
    .eq('organization_id', ctx.organizationId)
    .single()

  if (membership?.role !== 'admin') redirect('/home')

  const { data: org } = await adminClient
    .from('organizations')
    .select('owner_id, name, slug, onboarding_completed, brand_color, logo_url, status')
    .eq('id', ctx.organizationId)
    .single()

  // Academia suspensa: bloqueia o painel admin (precede gates de onboarding/cobrança).
  if (org?.status === 'suspended') return <SuspendedNotice />

  const isOwner = ctx.isOwner

  const { data: tourProfile } = await adminClient
    .from('profiles')
    .select('tour_admin_seen_at, full_name')
    .eq('id', ctx.userId)
    .single()

  // Gate: academia sem onboarding concluído não acessa o painel. Só o dono é
  // mandado pra /onboarding (só ele conclui); professor não fica em loop de
  // redirect — embora esse estado seja inalcançável (professor só é criado de
  // dentro do painel, já com onboarding concluído).
  if (org && org.onboarding_completed === false && isOwner) redirect('/onboarding')

  // Gate de cobrança da plataforma (academia→plataforma). Academia sem assinatura em
  // dia não acessa o painel — exceto a própria /admin/assinatura (senão loop). Alunos
  // não são afetados (este gate é só do painel admin). O pathname chega via header
  // setado no middleware.ts.
  const pathname = headers().get('x-pathname') ?? ''
  const isAssinaturaRoute = pathname.startsWith('/admin/assinatura')
  const access = await getPlatformAccess(ctx.organizationId)
  if (!access.allowed && !isAssinaturaRoute) redirect('/admin/assinatura')
  // Banner do trial: visível durante TODO o mês grátis (desde o 1º login), ficando
  // mais urgente nos últimos 7 dias. Não repete na própria página de assinatura.
  const isTrialing = !isAssinaturaRoute && access.status === 'trialing'
  const trialUrgent = isTrialing && access.daysLeft <= 7
  const trialDaysLabel =
    access.daysLeft <= 0 ? 'hoje' : access.daysLeft === 1 ? 'em 1 dia' : `em ${access.daysLeft} dias`

  // Item do aluguel só para quem tem o adicional (e só o dono o enxerga, via canAccessArea).
  const hasCourts = isOwner && access.allowed && (await hasCourtsAddon(ctx.organizationId))
  // O menu inteiro (itens, grupos, barra do celular, filtro por papel) vem de um modelo só,
  // lib/nav/adminNav.ts, lido pelo menu lateral, pela barra de baixo e pelo tour. Academia
  // bloqueada só enxerga a página de assinatura: o modelo devolve vazio, sem link para clicar.
  // O gate por página (lib/billing/guard.ts) é quem garante o bloqueio de fato; esconder o menu
  // é a parte visível, não a tranca.
  const nav = buildAdminNav({ isOwner, allowed: access.allowed, hasCourts })
  const roleLabel = isOwner ? 'Dono' : 'Professor'
  const orgName = org?.name ?? 'Painel Admin'
  const orgSlug = org?.slug ?? ''

  return (
    <div
      style={accentVars(org?.brand_color)}
      className="min-h-screen bg-surface text-white flex flex-col md:flex-row"
    >
      <AuroraBackground />
      <AdminSidebar
        nav={nav}
        orgName={orgName}
        orgSlug={orgSlug}
        logoUrl={org?.logo_url ?? null}
        personName={tourProfile?.full_name ?? null}
        roleLabel={roleLabel}
      />
      {/* Topo do celular: só a marca. O admin não tem sino ("Notificações" é a tela de enviar
          avisos), e Ajuda e Ferramentas moram na folha "Mais" da barra de baixo. */}
      <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-surface-border bg-surface-card px-4 md:hidden">
        <Logo variant="icon" size="sm" logoUrl={org?.logo_url ?? null} orgName={org?.name ?? undefined} />
        <span className="min-w-0 truncate text-sm font-semibold text-white">{orgName}</span>
      </header>
      {/* p-4 em celular: o p-6 fixo cobrava 48px de padding horizontal, sobrando
          272px de conteúdo em 320px — era um imposto sobre TODA tela do admin, e a
          causa de metade dos estouros de tabela e de grade de 3 colunas.
          O respiro de baixo (6rem + área segura) é da barra flutuante do celular, que não
          ocupa espaço no fluxo. Por isso `sm:px-6 sm:pt-6` e não `sm:p-6`: este zeraria o
          respiro entre 640 e 767px, onde a barra ainda aparece (o corte dela é o `md`). */}
      <main className="min-w-0 flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 md:pb-6">
        <InstallGate manual="academia" />
        {isTrialing && (
          <div
            className={
              'mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-4 py-3 text-sm ' +
              (trialUrgent
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
                : 'border-brand-600/40 bg-brand-600/10 text-brand-100')
            }
          >
            {trialUrgent ? (
              <Clock className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0 text-brand-400" />
            )}
            <span>
              {trialUrgent ? (
                <>
                  Seu mês grátis termina <strong>{trialDaysLabel}</strong>, assine para não
                  perder o acesso ao painel.
                </>
              ) : (
                <>
                  Você está no <strong>mês grátis</strong>. Termina{' '}
                  <strong>{trialDaysLabel}</strong>.
                </>
              )}
            </span>
            <Link
              href="/admin/assinatura"
              className={
                'font-semibold underline underline-offset-2 ' +
                (trialUrgent
                  ? 'text-amber-300 hover:text-amber-200'
                  : 'text-brand-300 hover:text-brand-200')
              }
            >
              Assinar agora
            </Link>
          </div>
        )}
        {children}
      </main>
      <AdminBottomNav nav={nav} orgName={orgName} orgSlug={orgSlug} roleLabel={roleLabel} />
      <TourProvider variant="admin" seenAt={tourProfile?.tour_admin_seen_at ?? null} />
    </div>
  )
}
