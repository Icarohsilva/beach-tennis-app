// lib/billing/mpExpiration.ts
// `expiration_date_to` da preferência do Mercado Pago: ISO 8601 COM offset. Brasília é UTC-3
// fixo (sem horário de verão desde 2019), então o offset vai cravado.

export function mpExpirationIso(holdUntil: Date): string {
  const shifted = new Date(holdUntil.getTime() - 3 * 3_600_000)
  return `${shifted.toISOString().slice(0, 23)}-03:00`
}
