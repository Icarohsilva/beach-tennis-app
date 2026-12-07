// lib/checkin/partnerRequestMessage.ts
// Mensagem pronta para o admin pedir à Wellhub as credenciais da Access
// Control API, via WhatsApp ou copiada para outro canal. A Wellhub não tem
// API de registro de webhook (confirmado em developers.wellhub.com: quem
// entrega o token é um humano do lado deles) — então o pedido também precisa
// ser humano, feito pelo próprio admin da academia. Pura e testável.
export function buildWellhubRequestMessage(input: { orgName: string; webhookUrl: string }): string {
  return (
    `Olá! Sou da ${input.orgName} e preciso configurar a integração de check-in com a ` +
    `Wellhub (Access Control API). Poderiam me enviar o Gym ID da nossa unidade, o webhook ` +
    `secret e a API key de Access Control? Também preciso que cadastrem esta URL como webhook ` +
    `de check-in: ${input.webhookUrl}. Obrigado!`
  )
}
