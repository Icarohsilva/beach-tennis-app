// lib/checkin/partnerLink.ts
// O que gravar em `memberships` ao vincular o aluno a um parceiro.
//
// Mensalista só REGISTRA os check-ins: o webhook casa pela coluna do código,
// independente de `partner`. Gravar `partner` o transformaria em aluno de
// parceiro (entra pela catraca em vez do plano e passa a gerar pendência de
// check-in), o que cobraria duas vezes quem já paga o plano.
import type { CheckinPartner } from '@/types'

export function partnerLinkPatch(input: {
  partner: CheckinPartner
  memberId: string | null
  isSubscriber: boolean
}): Record<string, unknown> {
  const patch: Record<string, unknown> = { pending_partner: null }
  if (input.memberId) {
    patch[input.partner === 'wellhub' ? 'wellhub_id' : 'totalpass_id'] = input.memberId
  }
  if (!input.isSubscriber) patch.partner = input.partner
  return patch
}
