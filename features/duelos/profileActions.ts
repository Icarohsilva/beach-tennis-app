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
import { birthDateError, parseDuelSports, DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { isDuelSport, type DuelSport } from '@/lib/duelos/rules'
import { withdrawFromDuelos } from '@/features/duelos/withdraw'

const GENERIC_ERROR = 'Não foi possível concluir agora. Tente de novo em instantes.'
/** A saída já está gravada, mas o cancelamento dos duelos abertos não terminou: repetir é seguro. */
const LEFT_BUT_OPEN_ERROR =
  'Você saiu dos Duelos, mas não conseguimos cancelar seus duelos abertos. Tente de novo em instantes.'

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
 * CANCELADOS (spec §7), com aviso aos outros jogadores. Review Focus 5. O miolo é
 * `withdrawFromDuelos` (features/duelos/withdraw.ts), o mesmo da remoção pela plataforma: as regras
 * de quais duelos caem, a ordem segura e o aviso best-effort estão descritas lá.
 */
export async function leaveDuelos(): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login para sair dos Duelos.' }

  const { failed } = await withdrawFromDuelos(createAdminClient(), user.id, 'leave')
  if (failed === 'mark') return { error: GENERIC_ERROR }
  if (failed === 'open') return { error: LEFT_BUT_OPEN_ERROR }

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
