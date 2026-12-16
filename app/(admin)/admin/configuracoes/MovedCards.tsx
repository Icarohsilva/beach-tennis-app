// Os cinco blocos que moravam em Configurações e agora vivem na tela a que pertencem. Cada
// cartão lê só o que precisa e é renderizado pela página destino atrás de `isOwner`: Liga,
// Torneios, Integrações e Wellhub também são abertas pelo professor, e o cartão mexe em preço,
// pontuação e desconto. As actions por trás recusam quem não é dono (`requireOwnerAction`).
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
import { getLigaSettings } from '@/features/liga/settings'
import { isWellhubIntegrationConnected } from '@/features/checkin/appCheckinQueries'
import { APP_CHECKIN_SETTING } from '@/lib/checkin/appCheckin'
import { PAY_LATER_SETTING } from '@/features/aulas/quotaSettings'
import { CobrancaForm } from './CobrancaForm'
import { AppCheckinForm } from './AppCheckinForm'
import { VideoFeedUrlForm } from './VideoFeedUrlForm'
import { LigaSettingsForm } from './LigaSettingsForm'
import { TournamentDiscountForm } from './TournamentDiscountForm'

function Heading({ title, hint }: { title: string; hint: string }) {
  return (
    <div>
      <h2 className="text-lg font-bold text-white">{title}</h2>
      <p className="mt-1 text-sm text-slate-400">{hint}</p>
    </div>
  )
}

async function readSettings(keys: string[]) {
  const orgId = await getCurrentOrgId()
  const { data } = await createAdminClient()
    .from('system_settings')
    .select('key, value')
    .eq('organization_id', orgId)
    .in('key', keys)
  return { orgId, map: new Map((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value])) }
}

export async function CobrancaSettingsCard() {
  const { map } = await readSettings(['pix_key', 'pix_key_owner', 'debt_block_grace_days', PAY_LATER_SETTING])
  return (
    <section className="max-w-lg space-y-4">
      <Heading
        title="Regras da cobrança"
        hint="Se quem não tem plano pode agendar e pagar depois, a chave PIX para o aluno pagar aulas em aberto e a carência antes de bloquear novos agendamentos."
      />
      <CobrancaForm
        settings={{
          pix_key: map.get('pix_key') ?? '',
          pix_key_owner: map.get('pix_key_owner') ?? '',
          debt_block_grace_days: Number(map.get('debt_block_grace_days') ?? 7),
          // Ausente = ligado: é o comportamento de antes da chave (ver isPayLaterAllowed).
          pay_later_booking_enabled: map.get(PAY_LATER_SETTING) !== 'false',
        }}
      />
    </section>
  )
}

export async function AppCheckinSettingsCard() {
  const { orgId, map } = await readSettings([APP_CHECKIN_SETTING])
  const connected = orgId ? await isWellhubIntegrationConnected(createAdminClient(), orgId) : false
  return (
    <section className="max-w-lg space-y-4">
      <Heading
        title="Check-in Wellhub pelo app"
        hint="Para a arena sem a integração do Wellhub: o aluno registra o check-in do dia no app e anexa o print do Wellhub como comprovante."
      />
      <AppCheckinForm enabled={map.get(APP_CHECKIN_SETTING) === 'true'} integrationConnected={connected} />
    </section>
  )
}

export async function VideoFeedSettingsCard() {
  const { map } = await readSettings(['video_feed_url'])
  return (
    <section className="max-w-lg space-y-4">
      <Heading title="Vídeo das quadras" hint="URL do site de câmeras/gravações que os alunos acessam dentro da aba Liga." />
      <VideoFeedUrlForm videoFeedUrl={map.get('video_feed_url') ?? ''} />
    </section>
  )
}

export async function LigaSettingsCard() {
  const orgId = await getCurrentOrgId()
  // getLigaSettings, e não a leitura crua: a cadeia de fallback dos cortes por divisão mora lá,
  // e reproduzi-la aqui faria o formulário mostrar um número e o fechamento usar outro.
  const l = await getLigaSettings(orgId)
  return (
    <section className="max-w-lg space-y-4">
      <Heading
        title="Pesos e cortes da Liga"
        hint="Quanto vale cada coisa e qual o corte de cada divisão no fim do mês."
      />
      <LigaSettingsForm
        settings={{
          liga_enabled: l.enabled,
          liga_points_attendance: l.weights.attendance,
          liga_points_streak_week: l.weights.streakWeek,
          liga_points_tournament_entry: l.weights.tournamentEntry,
          liga_points_tournament_win: l.weights.tournamentWin,
          liga_kudos_weekly_cap: l.kudosWeeklyCap,
          liga_points_kudos_given: l.kudosPointsGiven,
          liga_points_kudos_received: l.kudosPointsReceived,
          liga_points_self_checkin: l.weights.selfCheckin,
          liga_points_cancel_in_time: l.weights.cancelInTime,
          liga_points_waitlist_accept: l.weights.waitlistAccept,
          liga_points_early_booking: l.weights.earlyBooking,
          liga_points_profile_complete: l.weights.profileComplete,
          liga_points_dayuse: l.weights.dayUse,
          cuts: l.cuts,
        }}
      />
    </section>
  )
}

export async function TournamentDiscountCard() {
  const orgId = await getCurrentOrgId()
  const { data } = await createAdminClient()
    .from('organizations')
    .select('tournament_discount_2_pct, tournament_discount_3_pct')
    .eq('id', orgId)
    .single()
  const o = (data ?? {}) as { tournament_discount_2_pct?: number | null; tournament_discount_3_pct?: number | null }
  return (
    <section className="max-w-lg space-y-4">
      <Heading title="Desconto progressivo" hint="Desconto para inscrições múltiplas na mesma semana." />
      <TournamentDiscountForm discount2Pct={o.tournament_discount_2_pct ?? 30} discount3Pct={o.tournament_discount_3_pct ?? 50} />
    </section>
  )
}
