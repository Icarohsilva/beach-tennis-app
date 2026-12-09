// lib/superAdmin/platformAlerts.ts
// Aviso por e-mail ao dono da plataforma quando uma academia nova se
// cadastra (features/organizations/actions.ts, createAcademy). Best-effort:
// a falha nunca derruba o cadastro que o acionou — mesmo padrão dos outros
// efeitos colaterais de createAcademy.
import { sendEmail } from '@/lib/notifications/email'
import { getSiteUrl } from '@/lib/utils/siteUrl'

// Fallback fixo: a feature funciona mesmo sem a env var configurada na
// Vercel — este projeto já teve mais de um caso de passo manual de deploy
// esquecido (ex.: VAPID keys do push).
const PLATFORM_ADMIN_EMAIL = process.env.PLATFORM_ADMIN_EMAIL?.trim() || 'contatoicarosilva@outlook.com'

export interface NewAcademyAlert {
  orgId: string
  name: string
  slug: string
  city?: string | null
  state?: string | null
  ownerName: string
  ownerEmail: string
  ownerPhone?: string | null
}

export function buildNewAcademyAlertHtml(alert: NewAcademyAlert): string {
  const location = [alert.city, alert.state].filter(Boolean).join('/') || 'não informado'
  const detailUrl = `${getSiteUrl()}/super-admin/${alert.orgId}`
  const phoneLine = alert.ownerPhone ? ` — ${alert.ownerPhone}` : ''
  return `
    <p>Uma academia nova acabou de se cadastrar no ArenaOrbi.</p>
    <ul>
      <li><strong>Nome:</strong> ${alert.name} (${alert.slug})</li>
      <li><strong>Local:</strong> ${location}</li>
      <li><strong>Dono:</strong> ${alert.ownerName} — ${alert.ownerEmail}${phoneLine}</li>
    </ul>
    <p><a href="${detailUrl}">Ver a academia no painel de plataforma</a></p>
  `.trim()
}

export async function notifyPlatformNewAcademy(alert: NewAcademyAlert): Promise<void> {
  try {
    await sendEmail({
      to: PLATFORM_ADMIN_EMAIL,
      subject: `Nova academia cadastrada: ${alert.name}`,
      html: buildNewAcademyAlertHtml(alert),
    })
  } catch (e) {
    console.error('[platformAlerts] falha ao avisar sobre academia nova', alert.orgId, e)
  }
}
