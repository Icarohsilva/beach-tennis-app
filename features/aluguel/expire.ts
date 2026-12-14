// features/aluguel/expire.ts
// Vencimento dos holds do aluguel (reserva esperando pagamento que passou do prazo).
//
// O trabalho todo é do banco (`expire_rental_holds`, migração 20261210120300): marca
// `expired`, falha o pagamento pendente, devolve o uso do cupom e o saldo da carteira, sob
// o advisory lock de cada espaço. Aqui só se chama. Quem usa: o cron diário (base inteira)
// e as telas que leem aluguel (uma academia), antes de ler — a ocupação vencida já não
// conta em leitura nenhuma (`expires_at`), mas o cupom e a carteira só voltam quando a
// linha é varrida.
//
// Sem 'use server': tudo exportado de um arquivo 'use server' vira endpoint público.
import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

/**
 * Derruba os holds vencidos (de uma academia, ou de todas sem `orgId`) e devolve quantos.
 *
 * Erro do banco vira exceção: o cron registra e segue com o resto, e a tela decide se
 * mostra a lista mesmo assim (a ocupação vencida já não aparece como ocupada).
 */
export async function expireStaleRentals(
  client: AdminClient,
  opts: { orgId?: string } = {},
): Promise<number> {
  const { data, error } = await client.rpc('expire_rental_holds', { p_org: opts.orgId ?? null })
  if (error) throw new Error(`[aluguel] expire_rental_holds falhou: ${error.message}`)
  return Number(data ?? 0)
}
