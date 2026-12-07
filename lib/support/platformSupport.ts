// lib/support/platformSupport.ts
// Suporte da PLATAFORMA para quem administra uma academia — o botão "Fale
// com o suporte" no painel admin abre WhatsApp já identificando qual
// academia está escrevendo, para quem recebe saber de quem é antes de abrir
// o app (HelpButton, components/tour/HelpButton.tsx).
export const PLATFORM_SUPPORT_WHATSAPP =
  process.env.PLATFORM_SUPPORT_WHATSAPP?.trim() || '5531996313913'

export function buildSupportRequestMessage(orgName: string, orgSlug: string): string {
  const where = orgSlug ? ` (${orgSlug})` : ''
  return `Oi! Sou da academia ${orgName}${where} e preciso de ajuda.`
}
