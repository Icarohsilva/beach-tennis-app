// lib/superAdmin/academyContact.ts
// Contato do painel de plataforma com uma academia, via WhatsApp. Puro: quem
// monta a URL de verdade é buildWhatsAppUrl (lib/utils/whatsappLink.ts) —
// este arquivo só decide QUAL número usar e QUE TEXTO mandar.
import { firstName } from '@/lib/torneios/contactMessage'
import type { TenantSnapshot } from './metrics'

/** Academias criadas há até esse número de dias contam como "novas". */
export const RECENT_ACADEMY_DAYS = 7

/**
 * Número a usar no contato: o WhatsApp que a própria academia já divulga
 * (organizations.whatsapp) tem prioridade sobre o telefone pessoal do dono —
 * é o que ela já mostra para os alunos. `null` quando nenhum dos dois existe.
 */
export function resolveContactPhone(
  t: Pick<TenantSnapshot, 'whatsapp' | 'ownerPhone'>,
): string | null {
  const org = t.whatsapp?.trim()
  if (org) return org
  const owner = t.ownerPhone?.trim()
  return owner || null
}

/** Academia cadastrada há `RECENT_ACADEMY_DAYS` dias ou menos. */
export function isRecentAcademy(createdAt: string, now: Date, days = RECENT_ACADEMY_DAYS): boolean {
  const diffDays = (now.getTime() - new Date(createdAt).getTime()) / 86_400_000
  return diffDays >= 0 && diffDays <= days
}

/** Mensagem de rotina — "tudo bem, precisa de ajuda?". */
export function buildAcademyCheckinMessage(t: { name: string; ownerName: string | null }): string {
  const to = firstName(t.ownerName)
  const greeting = to ? `Oi, ${to}!` : 'Oi!'
  return `${greeting} Aqui é o suporte do ArenaOrbi. Passando pra saber como estão as coisas na ${t.name} — precisa de alguma ajuda?`
}

/** Mensagem de boas-vindas para academia nova, com o link do manual. */
export function buildAcademyWelcomeMessage(
  t: { name: string; ownerName: string | null },
  manualUrl: string,
): string {
  const to = firstName(t.ownerName)
  const greeting = to ? `Oi, ${to}!` : 'Oi!'
  return (
    `${greeting} Seja bem-vindo(a) ao ArenaOrbi! A ${t.name} já está cadastrada. ` +
    `Preparamos um manual com o passo a passo: ${manualUrl}\n\n` +
    'Qualquer dúvida, pode me chamar por aqui — estou à disposição para ajudar.'
  )
}
