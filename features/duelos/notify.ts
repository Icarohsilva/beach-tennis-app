// features/duelos/notify.ts
// Avisos dos Duelos. O módulo é global (sem academia), então o aviso grava
// `notifications.organization_id = null` e vai só por in-app e push: WhatsApp e e-mail não entram,
// porque o sistema nunca expõe nem usa o telefone ou o e-mail de ninguém aqui (spec, "Notificações").
// O texto é montado em `duelNoticeCopy`, pura e testada; `notifyDuel` só escolhe quem recebe e envia.
import type { createAdminClient } from '@/lib/supabase/server'
import { notifyUsers } from '@/lib/notifications/dispatch'
import { DUEL_LIMITS } from '@/lib/duelos/rules'

type AdminClient = ReturnType<typeof createAdminClient>

export type DuelNoticeKind =
  | 'challenge_received'
  | 'seat_accepted'
  | 'seat_declined'
  | 'result_to_confirm'
  | 'result_confirmed'
  | 'result_contested'
  | 'expiring'
  | 'expired'
  | 'cancelled'
  | 'season_closed'

export type DuelNoticeParams = Record<string, string | number>

export interface DuelNoticeInput {
  userIds: string[]
  kind: DuelNoticeKind
  /** Duelo a que o aviso se refere; `null` para o que não é de um duelo só (fim de temporada). */
  duelId: string | null
  params?: DuelNoticeParams
}

/** Lista dos Duelos: destino do aviso que não aponta para um duelo. */
const DUELS_HOME = '/liga/duelos'

/** Pontos informados em `params.points`, ou `null` se faltarem ou não forem um número. */
function pointsFrom(params: DuelNoticeParams | undefined): number | null {
  const raw = params?.points
  if (raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

function confirmedBody(points: number | null): string {
  if (points === null) return 'O placar do duelo foi confirmado. Veja o resultado no seu retrospecto.'
  if (points <= 0) return 'O placar do duelo foi confirmado, mas este duelo não somou pontos no ranking.'
  return `O placar do duelo foi confirmado e você somou ${points} ${points === 1 ? 'ponto' : 'pontos'} no ranking.`
}

/**
 * Título e corpo de cada aviso, em português. Curtos, sem emoji e sem nome, telefone ou e-mail de
 * ninguém: o aviso diz o que aconteceu e a tela do duelo diz com quem. Os prazos saem de
 * `DUEL_LIMITS`, para o texto acompanhar a regra.
 */
export function duelNoticeCopy(
  kind: DuelNoticeKind,
  params?: DuelNoticeParams,
): { title: string; body: string } {
  const { confirmTtlHours, reminderHoursBefore } = DUEL_LIMITS
  switch (kind) {
    case 'challenge_received':
      return { title: 'Você foi desafiado', body: 'Chamaram você para um duelo. Abra para aceitar ou recusar a vaga.' }
    case 'seat_accepted':
      return { title: 'Convite aceito', body: 'Um jogador aceitou a vaga no seu duelo.' }
    case 'seat_declined':
      return { title: 'Vaga recusada', body: 'Um jogador recusou a vaga no seu duelo. Convide outra pessoa para completar.' }
    case 'result_to_confirm':
      return {
        title: 'Confirme o placar',
        body: `O placar do seu duelo foi lançado. Confirme ou conteste em até ${confirmTtlHours} horas.`,
      }
    case 'result_confirmed':
      return { title: 'Placar confirmado', body: confirmedBody(pointsFrom(params)) }
    case 'result_contested':
      return { title: 'Placar contestado', body: 'O placar do duelo foi contestado. O duelo foi anulado e não pontua.' }
    case 'expiring':
      return {
        title: 'Duelo perto de vencer',
        body: `Faltam cerca de ${reminderHoursBefore} horas. Sem resposta o duelo expira e não pontua.`,
      }
    case 'expired':
      // `params.reason`: 'result' (placar sem confirmação no prazo) ou 'seats' (vagas não completadas)
      return params?.reason === 'result'
        ? {
            title: 'Duelo expirado',
            body: `O placar não foi confirmado em ${confirmTtlHours} horas. O duelo expirou e não pontua.`,
          }
        : {
            title: 'Duelo expirado',
            body: 'As vagas do seu duelo não foram completadas a tempo e ele expirou. Crie outro quando quiser.',
          }
    case 'cancelled':
      return { title: 'Duelo cancelado', body: 'Um duelo em que você tinha vaga foi cancelado.' }
    case 'season_closed':
      return { title: 'Temporada encerrada', body: 'A temporada dos Duelos terminou. Veja como ficou o ranking.' }
  }
}

/**
 * Avisa as pessoas de um duelo, só por in-app e push e sem academia (`orgId: null`). O in-app é o
 * canal garantido do `notifyUsers` (falha propaga); o push é best-effort. Quem não tem push
 * inscrito fica só com o in-app. O toque no push abre o duelo, ou a lista dos Duelos quando o
 * aviso não é de um duelo só.
 */
export async function notifyDuel(admin: AdminClient, input: DuelNoticeInput): Promise<void> {
  // A mesma pessoa em dois lugares da lista (ex.: criador e jogador) recebe um aviso só.
  const userIds = Array.from(new Set(input.userIds))
  if (userIds.length === 0) return

  const { title, body } = duelNoticeCopy(input.kind, input.params)
  await notifyUsers(admin, {
    orgId: null,
    recipients: userIds.map((userId) => ({ userId })),
    type: `duel_${input.kind}`,
    title,
    body,
    channels: ['inapp', 'push'],
    url: input.duelId ? `${DUELS_HOME}/${input.duelId}` : DUELS_HOME,
  })
}
