// app/api/cron/complete-past-sessions/route.ts
// Fecha (`scheduled` -> `completed`) toda sessão de uma data que já passou.
//
// Até 2026-08 isto era um clique: o professor confirmava a chamada
// (markAttendanceBulk) e SÓ NESSE MOMENTO a sessão virava 'completed'. A
// chamada em si deixou de exigir esse clique — o professor já marca
// presença/falta a qualquer momento em AttendanceSheet, sem precisar "iniciar"
// nem "confirmar" nada — então precisava de outro jeito de fechar a sessão,
// senão os quatro pontos que dependem de 'completed' (setSessionCancelled
// recusando cancelar, SessionOverrideForm escondendo o formulário de editar a
// data, addStudentToSession recusando matrícula avulsa, e a confirmação de
// presença pelo app recusando novo envio) ficariam destravados para sempre em
// qualquer aula passada.
//
// Não precisa de fetchAllPages/mapWithConcurrency como os outros crons que
// varrem a base: aqueles processam linha a linha (RPC, notificação, cálculo
// por aluno); este é um único UPDATE por predicado — o Postgres resolve
// quantas linhas baterem o filtro numa instrução só, sem paginação nem
// orçamento de tempo.
//
// `session_date < hoje`, não uma comparação de horário: mesma régua de
// attendanceReport.ts e pendingClassesFor. Rodando de madrugada, o dia
// anterior inteiro (mesmo a aula das 23h) já ficou para trás, então não há
// necessidade de considerar hora — e não completar o dia corrente evita
// qualquer atrito com a janela de confirmação de presença pelo app (1h antes
// do início até 1h depois do fim), que nunca ultrapassa o próprio dia.
import { NextRequest, NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyCronSecret } from '@/lib/auth/cronAuth'
import { brtToday } from '@/lib/utils/gridSchedule'
import { expireStaleRentals } from '@/features/aluguel/expire'

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const today = brtToday(new Date())

    // Carona no cron diário (o Hobby da Vercel só dá um): holds de aluguel vencidos da base
    // inteira. A ocupação vencida já não conta em leitura nenhuma; a varredura devolve o
    // uso do cupom e o saldo da carteira. Falhar aqui NÃO pode derrubar o fechamento das
    // sessões: registra e segue (a próxima reserva naquele espaço e a próxima passada
    // vencem o que ficou).
    let rentalsExpired: number | null = null
    try {
      rentalsExpired = await expireStaleRentals(admin, {})
    } catch (e) {
      Sentry.captureException(e, { tags: { cron: 'complete-past-sessions', step: 'expire-rentals' } })
    }

    const { data, error } = await admin
      .from('class_sessions')
      .update({ status: 'completed' })
      .eq('status', 'scheduled')
      .lt('session_date', today)
      .select('id')

    if (error) throw new Error(error.message)

    return NextResponse.json({ completed: data?.length ?? 0, rentalsExpired })
  } catch (e) {
    Sentry.captureException(e, { tags: { cron: 'complete-past-sessions' } })
    return NextResponse.json({ error: 'Cron failed' }, { status: 500 })
  }
}
