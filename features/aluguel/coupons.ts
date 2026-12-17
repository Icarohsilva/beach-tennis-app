// features/aluguel/coupons.ts
// Devolução do uso do cupom quando a reserva cai sem ter sido paga. Sem 'use server':
// tudo exportado de um arquivo 'use server' vira endpoint público.
import type { createAdminClient } from '@/lib/supabase/server'

type AdminClient = ReturnType<typeof createAdminClient>

/**
 * Devolve um uso do cupom. Sem RPC de decremento, o update é otimista (só grava se o
 * contador não mudou desde a leitura) e tenta de novo algumas vezes. Best-effort: falhar
 * aqui custa um uso de cupom à arena, não dinheiro a ninguém.
 */
export async function releaseCouponUse(admin: AdminClient, couponId: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await admin.from('rental_coupons').select('id, uses').eq('id', couponId).maybeSingle()
    const coupon = data as { id: string; uses: number } | null
    if (!coupon || coupon.uses <= 0) return
    const { data: done } = await admin
      .from('rental_coupons')
      .update({ uses: coupon.uses - 1 })
      .eq('id', couponId)
      .eq('uses', coupon.uses)
      .select('id')
      .maybeSingle()
    if (done) return
  }
  console.error('[aluguel] não foi possível devolver o uso do cupom', { couponId })
}

/** Deadlock (40P01): a baixa e o webhook travam espaço e linha em ordens opostas. */
export function isDeadlock(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === '40P01' || /deadlock detected/i.test(error.message ?? ''))
}
