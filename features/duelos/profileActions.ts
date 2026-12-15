'use server'
// features/duelos/profileActions.ts
// Entrar e sair dos Duelos (spec §6 "duel_profiles", §7 "Sair dos Duelos", §9 consentimento).
// Tudo roda por service role: `duel_profiles` tem RLS ligada e nenhuma policy (o dado da pessoa
// nunca é lido por ela mesma via RLS, nem por ninguém), e a IDENTIDADE vem sempre de `getAuthUser`,
// nunca da entrada. Este arquivo é `'use server'`: só exporta ações assíncronas (o que se exporta
// daqui vira endpoint público). Constantes e regras puras moram em `lib/duelos/consent.ts`.
import * as Sentry from '@sentry/nextjs'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'
import { requestCache } from '@/lib/utils/requestCache'
import { chunk, IN_CHUNK_SIZE } from '@/lib/supabase/paginate'
import { birthDateError, parseDuelSports, DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { canTransition, DUEL_STATUSES, isDuelSport, type DuelSport } from '@/lib/duelos/rules'
import { notifyDuel } from '@/features/duelos/notify'

const GENERIC_ERROR = 'Não foi possível concluir agora. Tente de novo em instantes.'
/** A saída já está gravada, mas o cancelamento dos duelos abertos não terminou: repetir é seguro. */
const LEFT_BUT_OPEN_ERROR =
  'Você saiu dos Duelos, mas não conseguimos cancelar seus duelos abertos. Tente de novo em instantes.'

/**
 * Estados de que um duelo ainda pode ser cancelado. Sai da máquina de estados, não de uma lista
 * copiada: hoje são `pending_seats` e `scheduled`. Depois do placar lançado (`awaiting_confirmation`)
 * não se cancela (spec §7 "Cancelar"); o fim dele é confirmar, contestar ou expirar.
 */
const CANCELLABLE = DUEL_STATUSES.filter((s) => canTransition(s, 'cancelled'))

/** Vagas em que a pessoa tem lugar no duelo: convidada (ainda pode aceitar) ou já aceita. */
const HELD_SEAT_STATUSES = ['invited', 'accepted']

function logFailure(scope: string, error: { message: string } | Error, extra?: Record<string, unknown>) {
  console.error(`[duelos/${scope}]`, error.message, extra)
  Sentry.captureException(error instanceof Error ? error : new Error(error.message), {
    tags: { feature: 'duelos', scope },
    extra,
  })
}

// ---------------------------------------------------------------------------
// enterDuelos
// ---------------------------------------------------------------------------

/**
 * Entra nos Duelos (ou volta, depois de sair): grava o perfil de duelo com o aceite da versão
 * corrente. Quem é dependente não entra: não tem como aceitar (spec §9).
 *
 * "Dependente" mora em `memberships.is_dependent`, e não em `profiles`. Quem chega aqui está logado,
 * e dependente e cadastro gerenciado sem e-mail NÃO têm usuário de auth (a FK de `profiles` para
 * `auth.users` caiu em `20260626000300`), então na prática nenhum deles consegue chamar esta action.
 * A trava existe por defesa: um vínculo de dependente pendurado num usuário com login (dado migrado
 * ou convertido à mão) recusa a entrada, em QUALQUER academia e sem olhar `archived_at`, e uma
 * falha ao consultar também recusa (falha fechada).
 */
export async function enterDuelos(input: {
  sports: string[]
  birthDate: string
  acceptedTermsVersion: string
}): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para entrar nos Duelos.' }

  // A entrada vem do navegador e pode não ter a forma do tipo: nada abaixo lança por isso.
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof typeof input, unknown>>

  if (raw.acceptedTermsVersion !== DUEL_TERMS_VERSION) {
    return { error: 'Os termos dos Duelos mudaram. Leia e aceite de novo para continuar.' }
  }
  const sports = parseDuelSports(raw.sports)
  if (!sports) return { error: 'Escolha ao menos um esporte da lista.' }
  const birthError = birthDateError(raw.birthDate)
  if (birthError) return { error: birthError }

  const admin = createAdminClient()

  const { data: dependents, error: depError } = await admin
    .from('memberships')
    .select('id')
    .eq('user_id', user.id)
    .eq('is_dependent', true)
    .limit(1)
  if (depError) {
    logFailure('enter.dependent-check', depError, { userId: user.id })
    return { error: GENERIC_ERROR }
  }
  if (dependents && dependents.length > 0) {
    return { error: 'Cadastros de dependentes não entram nos Duelos.' }
  }

  // `left_at: null` reativa quem tinha saído, e `consented_at` é renovado: é um aceite novo.
  const { error } = await admin.from('duel_profiles').upsert(
    {
      profile_id: user.id,
      sports,
      birth_date: raw.birthDate as string,
      consented_at: new Date().toISOString(),
      terms_version: DUEL_TERMS_VERSION,
      left_at: null,
    },
    { onConflict: 'profile_id' },
  )
  if (error) {
    logFailure('enter.upsert', error, { userId: user.id })
    return { error: GENERIC_ERROR }
  }

  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// leaveDuelos
// ---------------------------------------------------------------------------

/**
 * Sai dos Duelos: some da busca e do ranking na hora (`left_at`) e os duelos abertos dela são
 * CANCELADOS (spec §7), com aviso aos outros jogadores. Review Focus 5.
 *
 * - Cancela só duelo em `pending_seats`/`scheduled` que a pessoa criou ou em que tem vaga
 *   (convidada ou aceita). Duelo com placar lançado fica como está, e as vagas dela (nos cancelados
 *   também) ficam como estão: o duelo cancelado é o registro.
 * - O app não segura trava de linha entre chamadas, então o cancelamento é UM `update` guardado pelo
 *   estado (`where id in (...) and status in (...)`): se o placar for lançado no meio do caminho, o
 *   duelo some do `update` em vez de ser cancelado por cima. O aviso sai DEPOIS e só para os duelos
 *   que de fato foram cancelados (o `returning` do update).
 * - Repetível: quem já saiu e ainda tem duelo aberto (a chamada anterior caiu no meio) cancela o que
 *   sobrou. `left_at` só é gravado uma vez, o instante da primeira saída fica.
 * - Aviso é best-effort: a falha vai para o Sentry e nunca vira erro de uma saída já gravada.
 */
export async function leaveDuelos(): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para sair dos Duelos.' }

  const admin = createAdminClient()

  // Primeiro a saída: a pessoa deixa de ser achada e de poder aceitar vaga (as RPCs de vaga
  // conferem `left_at`) antes de a lista de duelos ser montada.
  const { error: leaveError } = await admin
    .from('duel_profiles')
    .update({ left_at: new Date().toISOString() })
    .eq('profile_id', user.id)
    .is('left_at', null)
  if (leaveError) {
    logFailure('leave.mark', leaveError, { userId: user.id })
    return { error: GENERIC_ERROR }
  }

  // Duelos candidatos: os que ela criou e os de que tem vaga. Listas com teto natural (os duelos
  // abertos de uma pessoa), então vão direto, sem `fetchAllPages`.
  const [created, held] = await Promise.all([
    admin.from('duels').select('id').eq('created_by', user.id).in('status', CANCELLABLE),
    admin.from('duel_seats').select('duel_id').eq('profile_id', user.id).in('status', HELD_SEAT_STATUSES),
  ])
  const lookupError = created.error ?? held.error
  if (lookupError) {
    logFailure('leave.lookup', lookupError, { userId: user.id })
    return { error: LEFT_BUT_OPEN_ERROR }
  }
  const candidateIds = Array.from(
    new Set([
      ...((created.data ?? []) as Array<{ id: string }>).map((d) => d.id),
      ...((held.data ?? []) as Array<{ duel_id: string }>).map((s) => s.duel_id),
    ]),
  )

  const cancelled: Array<{ id: string; created_by: string | null }> = []
  for (const ids of chunk(candidateIds, IN_CHUNK_SIZE)) {
    const { data, error } = await admin
      .from('duels')
      .update({ status: 'cancelled' })
      .in('id', ids)
      .in('status', CANCELLABLE)
      .select('id, created_by')
    if (error) {
      logFailure('leave.cancel', error, { userId: user.id })
      return { error: LEFT_BUT_OPEN_ERROR }
    }
    cancelled.push(...((data ?? []) as Array<{ id: string; created_by: string | null }>))
  }

  // Quem avisar: o criador e quem tem vaga (convidado ou aceito) em cada duelo cancelado, sem ela.
  const recipients = new Map<string, Set<string>>()
  for (const d of cancelled) {
    const set = new Set<string>()
    if (d.created_by) set.add(d.created_by)
    recipients.set(d.id, set)
  }
  for (const ids of chunk(cancelled.map((d) => d.id), IN_CHUNK_SIZE)) {
    const { data, error } = await admin
      .from('duel_seats')
      .select('duel_id, profile_id')
      .in('duel_id', ids)
      .in('status', HELD_SEAT_STATUSES)
    if (error) {
      // O cancelamento já está gravado; sem a lista de seats só o aviso se perde.
      logFailure('leave.recipients', error, { userId: user.id })
      continue
    }
    for (const s of (data ?? []) as Array<{ duel_id: string; profile_id: string | null }>) {
      if (s.profile_id) recipients.get(s.duel_id)?.add(s.profile_id)
    }
  }

  await Promise.all(
    cancelled.map((d) => {
      const userIds = Array.from(recipients.get(d.id) ?? []).filter((id) => id !== user.id)
      if (userIds.length === 0) return Promise.resolve()
      return notifyDuel(admin, { userIds, kind: 'cancelled', duelId: d.id }).catch((e) =>
        Sentry.captureException(e, { tags: { feature: 'duelos', scope: 'leave.notify' }, extra: { duelId: d.id } }),
      )
    }),
  )

  revalidatePath('/liga/duelos')
  return {}
}

// ---------------------------------------------------------------------------
// getMyDuelProfile
// ---------------------------------------------------------------------------

const readDuelProfile = requestCache(async function readDuelProfile(
  userId: string,
): Promise<{ sports: DuelSport[]; consentedAt: string } | null> {
  const { data, error } = await createAdminClient()
    .from('duel_profiles')
    .select('sports, consented_at, terms_version, left_at')
    .eq('profile_id', userId)
    .maybeSingle()
  if (error) {
    // Falha fechada: a tela cai no convite para entrar, que é regravável sem dano.
    logFailure('profile.read', error, { userId })
    return null
  }
  const row = data as { sports: string[] | null; consented_at: string; terms_version: string; left_at: string | null } | null
  if (!row || row.left_at) return null
  // Sem o aceite da versão corrente o perfil não é achável (spec §9), então para a tela também
  // não está "dentro": ela leva ao aceite de novo.
  if (row.terms_version !== DUEL_TERMS_VERSION) return null
  return { sports: (row.sports ?? []).filter(isDuelSport), consentedAt: row.consented_at }
})

/**
 * O perfil de duelo de quem está logado, ou `null` se não entrou, saiu ou ainda não aceitou a
 * versão corrente dos termos. Memoizado por request (`requestCache`): layout e página perguntam
 * sem custo extra.
 *
 * Exportada de um arquivo `'use server'`, ou seja, é um endpoint chamável com qualquer `userId`.
 * Por isso o argumento só serve de chave do cache: a leitura é da sessão, e id de outra pessoa (ou
 * sem login) devolve `null`. Nunca devolve a data de nascimento.
 */
export async function getMyDuelProfile(
  userId: string,
): Promise<{ sports: DuelSport[]; consentedAt: string } | null> {
  const user = await getAuthUser()
  if (!user || user.id !== userId) return null
  return readDuelProfile(userId)
}
