'use server'
// features/torneios/partnerInviteActions.ts
// Convite de parceiro por link/WhatsApp — para quando quem inscreve numa
// dupla fixa não tem como escolher o parceiro na lista (ele ainda não tem
// conta). A inscrição existe e segura a vaga (e o pagamento do titular) com
// partner_id nulo; o convite é o que resolve quem é o parceiro depois, sem
// travar a vaga esperando alguém abrir o WhatsApp.
import { randomBytes } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient, getActiveOrgId, getAuthUser } from '@/lib/supabase/server'
import { canonicalizePairGenders, canEnter, canPairUp, requiresKnownGender } from '@/lib/torneios/pairRules'
import { findEntrantClash, clashMessage, selfPairError } from '@/lib/torneios/entryDuplicates'
import { inviteState, inviteExpiry } from '@/lib/torneios/invite'
import { shirtConfig, validateShirtName, validateShirtSize } from '@/lib/torneios/shirt'
import { enforceLevelLock } from '@/features/niveis/enforceLevelLock'
import { resolveRegistrationWindow } from '@/lib/torneios/registrationWindow'
import { SOLD_OUT_MESSAGE } from '@/lib/torneios/waitlist'
import { decideNewEntryStatus } from './waitlistPromotion'
import { computePersonPayment } from './actions'
import { ensureEntryPaymentToken } from './entryPaymentActions'
import { awardTournamentEntry } from '@/features/liga/tournamentPoints'
import { normalizePhone } from '@/lib/notifications/whatsapp'
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import type { ParticipantType, Gender, TournamentStatus } from '@/types'

function newInviteToken(): string {
  return randomBytes(32).toString('hex')
}

// ---------------------------------------------------------------------------
// inviteTournamentPartner
// ---------------------------------------------------------------------------

export async function inviteTournamentPartner(
  tournamentId: string,
  input: {
    name: string
    phone: string
    gender?: Gender | null
    shirtSize?: unknown
    shirtName?: unknown
  },
): Promise<{ error?: string; inviteUrl?: string; whatsappUrl?: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado.' }

  const adminClient = createAdminClient()
  const orgId = await getActiveOrgId()
  if (!orgId) return { error: 'Academia ativa não encontrada.' }

  const name = input.name.trim()
  if (!name) return { error: 'Informe o nome do parceiro.' }
  const phone = input.phone.trim()
  if (!phone) return { error: 'Informe o telefone do parceiro (para enviar o convite).' }

  const { data: tournament } = await adminClient
    .from('tournaments')
    .select('id, status, participant_type, allowed_pair_genders, entry_price_cents, pix_key, max_players, registration_deadline, shirt_sizes_enabled, shirt_names_enabled')
    .eq('id', tournamentId)
    .eq('organization_id', orgId)
    .single()
  if (!tournament) return { error: 'Torneio não encontrado.' }
  const regWindow = resolveRegistrationWindow(
    { status: tournament.status as TournamentStatus, registration_deadline: tournament.registration_deadline as string | null },
    new Date(),
  )
  if (!regWindow.open) return { error: regWindow.reason ?? 'Inscrições encerradas para este torneio.' }
  if (tournament.participant_type !== 'dupla_fixa') {
    return { error: 'Convite de parceiro só existe em torneios de dupla fixa.' }
  }

  const { data: profile } = await adminClient.from('profiles').select('gender').eq('id', user.id).single()
  const myGender = (profile?.gender ?? null) as Gender | null
  const allowed = canonicalizePairGenders((tournament.allowed_pair_genders as string[] | null) ?? [])

  // Meu próprio gênero precisa caber na regra — sem isso o convite nasceria
  // fadado a falhar no aceite, com o parceiro já tendo recebido o link.
  const myVerdict = canEnter(myGender, allowed)
  if (!myVerdict.ok) return { error: myVerdict.reason ?? 'Inscrição não permitida nesta categoria.' }

  // Se quem convida já sabe o gênero do parceiro, falha rápido em vez de
  // deixar o parceiro descobrir só no aceite.
  if (input.gender) {
    const pairVerdict = canPairUp(myGender, input.gender, allowed)
    if (!pairVerdict.ok) return { error: pairVerdict.reason }
  }

  // Trava de categoria: aqui só vale quem CONVIDA; o parceiro passa pela mesma régua ao aceitar,
  // que é quando o nível dele é conhecido.
  const lockVerdict = await enforceLevelLock(adminClient, { orgId, tournamentId, entrants: [{ userId: user.id }] })
  if (!lockVerdict.ok) return { error: lockVerdict.error }

  // Duplicidade — mesmo cuidado de registerForTournament/registerExternal.
  const { data: existingRaw } = await adminClient
    .from('tournament_entries')
    .select('player_id, partner_id')
    .eq('tournament_id', tournamentId)
    .or(`player_id.eq.${user.id},partner_id.eq.${user.id}`)
  const existing = (existingRaw ?? []) as { player_id: string; partner_id: string | null }[]
  const clash = findEntrantClash(existing, [{ id: user.id }], user.id)
  if (clash) return { error: clashMessage(clash) }

  const decided = await decideNewEntryStatus(adminClient, tournamentId, tournament.max_players as number | null)
  if (decided === 'full') return { error: SOLD_OUT_MESSAGE }
  const entryStatus = decided

  // Só o tamanho de QUEM CONVIDA: o parceiro informa o dele ao aceitar, que é
  // a tela por onde ele passa. Pedir aqui seria adivinhar o corpo do outro.
  const cfg = shirtConfig(tournament)
  const shirt = validateShirtSize(input.shirtSize, { required: cfg.size })
  if (!shirt.ok) return { error: shirt.error }
  const shirtNameOwn = validateShirtName(input.shirtName, { required: cfg.name })
  if (!shirtNameOwn.ok) return { error: shirtNameOwn.error }

  const paymentFields =
    entryStatus === 'confirmed'
      ? await computePersonPayment(
          adminClient,
          user.id,
          orgId,
          tournament.entry_price_cents as number | null,
          tournament.pix_key as string | null,
        )
      : { payment_status: 'free' as const, discount_pct: 0, final_price_cents: 0 }

  const { data: entry, error: insertErr } = await adminClient
    .from('tournament_entries')
    .insert({
      organization_id: orgId,
      tournament_id: tournamentId,
      player_id: user.id,
      partner_id: null,
      entry_status: entryStatus,
      payment_status: paymentFields.payment_status,
      discount_pct: paymentFields.discount_pct,
      final_price_cents: paymentFields.final_price_cents,
      // Nulo, não 'free': o parceiro ainda não existe, então não há "cobrança
      // dele" nenhuma para descrever ainda.
      partner_payment_status: null,
      shirt_size: shirt.size,
      shirt_name: shirtNameOwn.name,
    })
    .select('id')
    .single()
  if (insertErr || !entry) return { error: 'Erro ao realizar inscrição. Tente novamente.' }

  if (entryStatus === 'confirmed') {
    await awardTournamentEntry(adminClient, { orgId, tournamentId, studentId: user.id })
    if (paymentFields.payment_status === 'pending') {
      try {
        await ensureEntryPaymentToken(adminClient, {
          orgId, tournamentId, entryId: entry.id as string, side: 'player',
        })
      } catch (e) {
        console.error('[inviteTournamentPartner] falha ao gerar link de pagamento', e)
      }
    }
  }

  const token = newInviteToken()
  const expiresAt = inviteExpiry(new Date(), tournament.registration_deadline as string | null)

  const { error: inviteErr } = await adminClient.from('tournament_partner_invites').insert({
    organization_id: orgId,
    tournament_id: tournamentId,
    entry_id: entry.id as string,
    token,
    invited_name: name,
    invited_phone: normalizePhone(phone),
    invited_gender: input.gender ?? null,
    created_by: user.id,
    expires_at: expiresAt,
  })
  if (inviteErr) {
    // A inscrição já existe e segura a vaga; o convite é o que falhou. Não
    // desfaz a inscrição — o admin consegue corrigir manualmente, e desfazer
    // aqui devolveria a vaga em silêncio para quem pagou.
    return { error: 'Inscrição feita, mas houve erro ao gerar o convite. Tente reenviar mais tarde.' }
  }

  const inviteUrl = `${getSiteUrl()}/t/${tournamentId}/dupla/${token}`
  const registrantName = (await adminClient.from('profiles').select('full_name').eq('id', user.id).single()).data
    ?.full_name as string | undefined
  const whatsappUrl = buildWhatsAppUrl(
    phone,
    `${registrantName ? `${registrantName} te` : 'Você foi'} convidou para jogar em dupla! Confirme aqui: ${inviteUrl}`,
  )

  revalidatePath(`/t/${tournamentId}`)
  revalidatePath(`/admin/torneios/${tournamentId}`)
  return { inviteUrl, whatsappUrl }
}

// ---------------------------------------------------------------------------
// acceptPartnerInvite
// ---------------------------------------------------------------------------

export async function acceptPartnerInvite(
  token: string,
  input?: { gender?: Gender; shirtSize?: unknown; shirtName?: unknown },
): Promise<{ error?: string; tournamentId?: string; paymentPath?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Entre ou crie uma conta para aceitar o convite.' }

  const adminClient = createAdminClient()

  const { data: invite } = await adminClient
    .from('tournament_partner_invites')
    .select('id, organization_id, tournament_id, entry_id, invited_gender, expires_at, accepted_at, declined_at')
    .eq('token', token)
    .maybeSingle()
  if (!invite) return { error: 'Convite não encontrado.' }

  const state = inviteState(
    { expires_at: invite.expires_at as string, accepted_at: invite.accepted_at as string | null, declined_at: invite.declined_at as string | null },
    new Date(),
  )
  if (state === 'accepted') return { error: 'Este convite já foi aceito.' }
  if (state === 'declined') return { error: 'Este convite foi recusado.' }
  if (state === 'expired') return { error: 'Este convite expirou.' }

  const orgId = invite.organization_id as string
  const tournamentId = invite.tournament_id as string

  const { data: tournament } = await adminClient
    .from('tournaments')
    .select('id, allowed_pair_genders, entry_price_cents, pix_key, shirt_sizes_enabled, shirt_names_enabled')
    .eq('id', tournamentId)
    .single()
  if (!tournament) return { error: 'Torneio não encontrado.' }

  const { data: entry } = await adminClient
    .from('tournament_entries')
    .select('id, player_id, partner_id, entry_status')
    .eq('id', invite.entry_id as string)
    .maybeSingle()
  if (!entry) return { error: 'Inscrição não encontrada — pode ter sido cancelada.' }
  if (entry.partner_id) return { error: 'Esta inscrição já tem parceiro.' }

  const selfErr = selfPairError(entry.player_id as string, user.id)
  if (selfErr) return { error: selfErr }

  // Vincula como ATLETA — o mesmo cuidado de registerExternal: quem aceita
  // pode não ter membership nesta academia ainda, e não é aluno dela.
  await adminClient
    .from('memberships')
    .upsert(
      { user_id: user.id, organization_id: orgId, role: 'athlete' },
      { onConflict: 'user_id,organization_id', ignoreDuplicates: true },
    )

  const { data: myProfile } = await adminClient.from('profiles').select('gender').eq('id', user.id).single()
  let myGender = (myProfile?.gender ?? invite.invited_gender ?? null) as Gender | null
  if (!myGender && input?.gender) {
    myGender = input.gender
    await adminClient.from('profiles').update({ gender: input.gender }).eq('id', user.id)
  }

  const { data: registrantProfile } = await adminClient
    .from('profiles')
    .select('gender')
    .eq('id', entry.player_id as string)
    .single()
  const registrantGender = (registrantProfile?.gender ?? null) as Gender | null

  const allowed = canonicalizePairGenders((tournament.allowed_pair_genders as string[] | null) ?? [])
  const pairVerdict = canPairUp(registrantGender, myGender, allowed)
  if (!pairVerdict.ok) return { error: pairVerdict.reason }

  // Trava de categoria para quem aceita (o nível de quem convidou já foi conferido no convite).
  const lockVerdict = await enforceLevelLock(adminClient, { orgId, tournamentId, entrants: [{ userId: user.id }] })
  if (!lockVerdict.ok) return { error: lockVerdict.error }

  // Duplicidade — a pessoa que aceita pode já estar noutra dupla do mesmo torneio.
  const { data: existingRaw } = await adminClient
    .from('tournament_entries')
    .select('player_id, partner_id')
    .eq('tournament_id', tournamentId)
    .or(`player_id.eq.${user.id},partner_id.eq.${user.id}`)
  const existing = (existingRaw ?? []) as { player_id: string; partner_id: string | null }[]
  const clash = findEntrantClash(existing, [{ id: user.id }], user.id)
  if (clash) return { error: clashMessage(clash) }

  // Quem aceita o convite informa o PRÓPRIO tamanho. É o único caminho em que o
  // parceiro passa por uma tela — nos outros quem inscreve responde por ele.
  const acceptCfg = shirtConfig(tournament)
  const shirt = validateShirtSize(input?.shirtSize, { required: acceptCfg.size })
  if (!shirt.ok) return { error: shirt.error }
  const shirtNameAccept = validateShirtName(input?.shirtName, { required: acceptCfg.name })
  if (!shirtNameAccept.ok) return { error: shirtNameAccept.error }

  const partnerPayment =
    entry.entry_status === 'confirmed'
      ? await computePersonPayment(
          adminClient,
          user.id,
          orgId,
          tournament.entry_price_cents as number | null,
          tournament.pix_key as string | null,
        )
      : { payment_status: 'free' as const, discount_pct: 0, final_price_cents: 0 }

  const { error: updateErr } = await adminClient
    .from('tournament_entries')
    .update({
      partner_id: user.id,
      partner_payment_status: partnerPayment.payment_status,
      partner_discount_pct: partnerPayment.discount_pct,
      partner_final_price_cents: partnerPayment.final_price_cents,
      partner_shirt_size: shirt.size,
      partner_shirt_name: shirtNameAccept.name,
    })
    .eq('id', entry.id as string)
  if (updateErr) return { error: 'Erro ao aceitar o convite. Tente novamente.' }

  await adminClient
    .from('tournament_partner_invites')
    .update({ accepted_at: new Date().toISOString(), accepted_by: user.id })
    .eq('id', invite.id as string)

  let paymentPath: string | undefined
  if (entry.entry_status === 'confirmed') {
    await awardTournamentEntry(adminClient, { orgId, tournamentId, studentId: user.id })
    if (partnerPayment.payment_status === 'pending') {
      try {
        const payToken = await ensureEntryPaymentToken(adminClient, {
          orgId, tournamentId, entryId: entry.id as string, side: 'partner',
        })
        if (payToken) paymentPath = `/p/${payToken}`
      } catch (e) {
        console.error('[acceptPartnerInvite] falha ao gerar link de pagamento', e)
      }
    }
  }

  revalidatePath(`/t/${tournamentId}`)
  revalidatePath(`/admin/torneios/${tournamentId}`)
  return { tournamentId, paymentPath }
}

// ---------------------------------------------------------------------------
// declinePartnerInvite
// ---------------------------------------------------------------------------

export async function declinePartnerInvite(token: string): Promise<{ error?: string }> {
  const adminClient = createAdminClient()

  const { data: invite } = await adminClient
    .from('tournament_partner_invites')
    .select('id, expires_at, accepted_at, declined_at')
    .eq('token', token)
    .maybeSingle()
  if (!invite) return { error: 'Convite não encontrado.' }

  const state = inviteState(
    { expires_at: invite.expires_at as string, accepted_at: invite.accepted_at as string | null, declined_at: invite.declined_at as string | null },
    new Date(),
  )
  if (state !== 'pending') return { error: 'Este convite não está mais pendente.' }

  await adminClient
    .from('tournament_partner_invites')
    .update({ declined_at: new Date().toISOString() })
    .eq('id', invite.id as string)
  return {}
}

// ---------------------------------------------------------------------------
// getPartnerInvitePublicData — leitura para a página de aceite
// ---------------------------------------------------------------------------

export interface PartnerInvitePublicData {
  state: 'pending' | 'accepted' | 'declined' | 'expired'
  tournamentId: string
  tournamentName: string
  registrantName: string
  invitedName: string
  needsGender: boolean
  /** O torneio dá camisa: quem aceita informa o tamanho na mesma tela. */
  needsShirtSize: boolean
  /** A camisa é estampada: além do tamanho, o nome que vai nela. */
  needsShirtName: boolean
}

export async function getPartnerInvitePublicData(token: string): Promise<PartnerInvitePublicData | null> {
  const adminClient = createAdminClient()

  const { data: invite } = await adminClient
    .from('tournament_partner_invites')
    .select('tournament_id, entry_id, invited_name, invited_gender, expires_at, accepted_at, declined_at')
    .eq('token', token)
    .maybeSingle()
  if (!invite) return null

  const { data: tournament } = await adminClient
    .from('tournaments')
    .select('name, allowed_pair_genders, shirt_sizes_enabled, shirt_names_enabled')
    .eq('id', invite.tournament_id as string)
    .maybeSingle()
  if (!tournament) return null

  const { data: entry } = await adminClient
    .from('tournament_entries')
    .select('player_id')
    .eq('id', invite.entry_id as string)
    .maybeSingle()

  const { data: registrant } = entry
    ? await adminClient.from('profiles').select('full_name').eq('id', entry.player_id as string).maybeSingle()
    : { data: null }

  const allowed = canonicalizePairGenders((tournament.allowed_pair_genders as string[] | null) ?? [])

  return {
    state: inviteState(
      { expires_at: invite.expires_at as string, accepted_at: invite.accepted_at as string | null, declined_at: invite.declined_at as string | null },
      new Date(),
    ),
    tournamentId: invite.tournament_id as string,
    tournamentName: tournament.name as string,
    registrantName: (registrant?.full_name as string | null) ?? 'Alguém',
    invitedName: invite.invited_name as string,
    needsGender: !invite.invited_gender && requiresKnownGender(allowed),
    needsShirtSize: shirtConfig(tournament).size,
    needsShirtName: shirtConfig(tournament).name,
  }
}
