// lib/aulas/planQuota.ts
// O plano é um caminho possível para entrar numa aula? Com a cota desligada o plano é
// ilimitado, então sempre; com ela ligada, só enquanto sobrar cota. A Home e a /agenda
// montam a ficha da aula com esta MESMA regra.
export function planQuotaAvailable(a: {
  hasPlan: boolean
  quotaEnforced: boolean
  remaining: number | null
}): boolean {
  return a.hasPlan && (!a.quotaEnforced || (a.remaining ?? 0) > 0)
}
