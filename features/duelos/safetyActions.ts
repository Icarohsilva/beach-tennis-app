'use server'
// features/duelos/safetyActions.ts
// Bloquear, denunciar e moderar (spec §7 "Bloquear e denunciar"). Tudo por service role
// (`duel_blocks` e `duel_reports` têm RLS ligada e nenhuma policy). A IDENTIDADE vem sempre de
// `getAuthUser`, nunca da entrada, e a moderação confere `profiles.is_platform_admin` no banco a
// cada chamada (não confia só no gate do layout do super-admin). Arquivo `'use server'`: só exporta
// ações assíncronas, porque tudo exportado daqui vira endpoint.
import * as Sentry from '@sentry/nextjs'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { DUEL_ERROR_MESSAGES, DUEL_GENERIC_ERROR, duelErrorMessage } from '@/lib/duelos/errors'
import { notifyDuel } from '@/features/duelos/notify'
import { withdrawFromDuelos } from '@/features/duelos/withdraw'

type Admin = ReturnType<typeof createAdminClient>

/** Teto do motivo da denúncia: o mesmo `check (char_length(reason) between 1 and 500)` do banco. */
const MAX_REASON = 500

const ACCESS_DENIED = 'Acesso negado.'

function logFailure(scope: string, error: unknown, extra?: Record<string, unknown>) {
  const err = error instanceof Error ? error : new Error((error as { message?: string })?.message ?? String(error))
  console.error(`[duelos/${scope}]`, err.message, extra)
  Sentry.captureException(err, { tags: { feature: 'duelos', scope }, extra })
}

function isText(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== ''
}

/** O perfil existe? `null` quando a consulta falhou (quem chama devolve o erro genérico). */
async function profileExists(admin: Admin, id: string, scope: string): Promise<boolean | null> {
  const { data, error } = await admin.from('profiles').select('id').eq('id', id).maybeSingle()
  if (error) {
    logFailure(scope, error, { id })
    return null
  }
  return !!data
}

/**
 * Quem chama é super-admin? Lido no banco por service role, sempre (nunca do objeto do usuário nem
 * da entrada). Mesmo critério de `requirePlatformAdmin` (features/super-admin/actions.ts), com a
 * identidade pelo helper memoizado.
 */
async function requirePlatformAdmin(admin: Admin): Promise<{ userId: string } | { error: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Não autenticado.' }
  const { data, error } = await admin.from('profiles').select('is_platform_admin').eq('id', user.id).maybeSingle()
  if (error) {
    logFailure('platform.check', error, { userId: user.id })
    return { error: ACCESS_DENIED }
  }
  if ((data as { is_platform_admin?: boolean } | null)?.is_platform_admin !== true) return { error: ACCESS_DENIED }
  return { userId: user.id }
}

// ---------------------------------------------------------------------------
// blockPlayer
// ---------------------------------------------------------------------------

/**
 * Bloqueia um jogador: some da busca dos dois (nos dois sentidos), nenhum aceita vaga em duelo do
 * outro (`DUEL_BLOCKED` nas RPCs de vaga) e os duelos abertos entre os dois são CANCELADOS. Review
 * Focus 5.
 *
 * Gravar o bloqueio e cancelar os duelos é a RPC `duel_block_player`, numa transação só e com as
 * linhas dos duelos travadas (migração 20261215120400): pelo PostgREST o app não segura trava, e
 * um aceite concorrente escaparia do cancelamento. Placar já lançado (`awaiting_confirmation`)
 * não é cancelado: segue para confirmar, contestar ou expirar.
 *
 * O aviso vai a todos os outros jogadores de cada duelo cancelado, inclusive a quem foi bloqueado,
 * e diz só "duelo cancelado": nunca quem bloqueou quem. Best-effort: falha vai para o Sentry e
 * nunca desfaz um bloqueio já gravado. Bloquear de novo não duplica nem falha.
 */
export async function blockPlayer(playerId: string): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para bloquear um jogador.' }
  if (!isText(playerId)) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }
  if (playerId === user.id) return { error: DUEL_ERROR_MESSAGES.DUEL_SELF_BLOCK }

  const admin = createAdminClient()
  const exists = await profileExists(admin, playerId, 'block.target')
  if (exists === null) return { error: DUEL_GENERIC_ERROR }
  if (!exists) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }

  const { data, error } = await admin.rpc('duel_block_player', { p_by: user.id, p_target: playerId })
  if (error) {
    logFailure('block.rpc', error, { userId: user.id, playerId })
    return { error: duelErrorMessage(error.message) }
  }

  const cancelled = (data ?? []) as Array<{ cancelled_duel: string; notify_ids: string[] | null }>
  await Promise.all(
    cancelled.map((row) => {
      const userIds = (row.notify_ids ?? []).filter((id) => id !== user.id)
      if (userIds.length === 0) return Promise.resolve()
      return notifyDuel(admin, { userIds, kind: 'cancelled', duelId: row.cancelled_duel }).catch((e) =>
        Sentry.captureException(e, {
          tags: { feature: 'duelos', scope: 'block.notify' },
          extra: { duelId: row.cancelled_duel },
        }),
      )
    }),
  )

  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// reportDuelPlayer
// ---------------------------------------------------------------------------

/**
 * Denuncia um jogador para a plataforma (fila em `/super-admin/duelos`). O motivo é aparado e tem
 * de ter de 1 a 500 caracteres (contados como o `char_length` do banco). `duelId` é opcional; vindo,
 * tem de ser um duelo em que os DOIS participam (criador ou vaga com o nome da pessoa, em qualquer
 * situação): senão é recusado, para ninguém pendurar a denúncia no duelo dos outros.
 *
 * Limite leve: a mesma pessoa não abre uma segunda denúncia contra o mesmo jogador enquanto a
 * anterior está em aberto (`novo` ou `lido`). Depois de `resolvido`, pode denunciar de novo.
 */
export async function reportDuelPlayer(input: {
  playerId: string
  duelId?: string
  reason: string
}): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para denunciar um jogador.' }

  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const reason = typeof raw.reason === 'string' ? raw.reason.trim() : ''
  const length = Array.from(reason).length
  if (length < 1 || length > MAX_REASON) {
    return { error: `Conte o motivo da denúncia em até ${MAX_REASON} caracteres.` }
  }
  if (!isText(raw.playerId)) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }
  const playerId = raw.playerId
  if (playerId === user.id) return { error: 'Você não pode denunciar a si mesmo.' }
  if (raw.duelId !== undefined && raw.duelId !== null && !isText(raw.duelId)) {
    return { error: 'Este duelo não é entre vocês dois.' }
  }
  const duelId = isText(raw.duelId) ? raw.duelId : null

  const admin = createAdminClient()
  const exists = await profileExists(admin, playerId, 'report.target')
  if (exists === null) return { error: DUEL_GENERIC_ERROR }
  if (!exists) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }

  if (duelId) {
    // Um duelo e as vagas dele (no máximo 4): leitura direta.
    const [duelRes, seatsRes] = await Promise.all([
      admin.from('duels').select('id, created_by').eq('id', duelId).maybeSingle(),
      admin.from('duel_seats').select('profile_id').eq('duel_id', duelId),
    ])
    const lookupError = duelRes.error ?? seatsRes.error
    if (lookupError) {
      logFailure('report.duel', lookupError, { duelId })
      return { error: DUEL_GENERIC_ERROR }
    }
    const duel = duelRes.data as { id: string; created_by: string | null } | null
    const people = new Set<string>()
    if (duel?.created_by) people.add(duel.created_by)
    for (const s of (seatsRes.data ?? []) as Array<{ profile_id: string | null }>) {
      if (s.profile_id) people.add(s.profile_id)
    }
    if (!duel || !people.has(user.id) || !people.has(playerId)) {
      return { error: 'Este duelo não é entre vocês dois.' }
    }
  }

  const { data: open, error: openError } = await admin
    .from('duel_reports')
    .select('id')
    .eq('reporter_id', user.id)
    .eq('reported_id', playerId)
    .in('status', ['novo', 'lido'])
    .limit(1)
  if (openError) {
    logFailure('report.open', openError, { userId: user.id })
    return { error: DUEL_GENERIC_ERROR }
  }
  if (open && (open as unknown[]).length > 0) {
    return { error: 'Você já denunciou este jogador. A equipe da plataforma vai analisar.' }
  }

  const { error } = await admin.from('duel_reports').insert({
    reporter_id: user.id,
    reported_id: playerId,
    duel_id: duelId,
    reason,
  })
  if (error) {
    logFailure('report.insert', error, { userId: user.id })
    return { error: DUEL_GENERIC_ERROR }
  }

  revalidatePath('/super-admin/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// removeFromDuelos (plataforma)
// ---------------------------------------------------------------------------

/**
 * A plataforma tira um jogador dos Duelos. Só `is_platform_admin`. Para o jogador o efeito é
 * EXATAMENTE o de `leaveDuelos` (o mesmo `withdrawFromDuelos`): some da busca e do ranking, os
 * duelos abertos dele são cancelados com aviso aos outros. Depois, as denúncias contra ele ainda em
 * aberto viram `resolvido`, e a ação vai para `platform_admin_audit_log` (`remove_from_duelos`, sem
 * academia).
 *
 * Se os duelos abertos não terminarem de cancelar, devolve erro e NÃO resolve as denúncias nem
 * audita: o admin repete (é seguro) e a remoção completa é registrada uma vez. A auditoria, como nas
 * outras ações da plataforma, nunca derruba a ação: falha vai para o log.
 *
 * O jogador pode voltar pelo aceite dos Duelos, como quem saiu por conta própria; travar a volta
 * pediria uma coluna de banimento que o schema não tem.
 */
export async function removeFromDuelos(playerId: string): Promise<{ error?: string }> {
  const admin = createAdminClient()
  const gate = await requirePlatformAdmin(admin)
  if ('error' in gate) return { error: gate.error }
  if (!isText(playerId)) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }

  const exists = await profileExists(admin, playerId, 'remove.target')
  if (exists === null) return { error: DUEL_GENERIC_ERROR }
  if (!exists) return { error: DUEL_ERROR_MESSAGES.DUEL_PLAYER_NOT_FOUND }

  const { failed } = await withdrawFromDuelos(admin, playerId, 'remove')
  if (failed === 'mark') return { error: DUEL_GENERIC_ERROR }
  if (failed === 'open') {
    return { error: 'O jogador saiu dos Duelos, mas os duelos abertos dele não terminaram de ser cancelados. Tente de novo.' }
  }

  const { data: resolved, error: resolveError } = await admin
    .from('duel_reports')
    .update({ status: 'resolvido' })
    .eq('reported_id', playerId)
    .in('status', ['novo', 'lido'])
    .select('id')
  if (resolveError) {
    logFailure('remove.resolve', resolveError, { playerId })
    return { error: 'O jogador saiu dos Duelos, mas as denúncias não foram marcadas como resolvidas. Tente de novo.' }
  }

  try {
    const { error: auditError } = await admin.from('platform_admin_audit_log').insert({
      actor_id: gate.userId,
      organization_id: null,
      action: 'remove_from_duelos',
      details: { target_id: playerId, reports_resolved: ((resolved ?? []) as unknown[]).length },
      note: null,
    })
    if (auditError) logFailure('remove.audit', auditError, { playerId })
  } catch (e) {
    logFailure('remove.audit', e, { playerId })
  }

  revalidatePath('/super-admin/duelos')
  revalidatePath('/super-admin/auditoria')
  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// markDuelReportRead (plataforma)
// ---------------------------------------------------------------------------

/** Marca uma denúncia `novo` como `lido`. Só `is_platform_admin`; a resolvida não volta para lida. */
export async function markDuelReportRead(reportId: string): Promise<{ error?: string }> {
  const admin = createAdminClient()
  const gate = await requirePlatformAdmin(admin)
  if ('error' in gate) return { error: gate.error }
  if (!isText(reportId)) return { error: 'Denúncia não encontrada.' }

  const { error } = await admin.from('duel_reports').update({ status: 'lido' }).eq('id', reportId).eq('status', 'novo')
  if (error) {
    logFailure('report.read', error, { reportId })
    return { error: DUEL_GENERIC_ERROR }
  }
  revalidatePath('/super-admin/duelos')
  return {}
}
