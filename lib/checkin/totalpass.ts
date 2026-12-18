// lib/checkin/totalpass.ts
// Peça ISOLADA da integração TotalPass (Check-in API): formato do evento de
// webhook. Contrato confirmado em dev.totalpass.com/reference (Create Webhook
// / Check-in). Diferente da Wellhub: o próprio evento já traz a URL de
// confirmação (`endpoint`), exclusiva por check-in e válida só 90 minutos —
// por isso ela mesma serve de chave de dedupe (external_ref), sem precisar
// sintetizar nada a partir de outros campos.
//
// Evento de check-in (TotalPass envia quando o usuário solicita entrada no app):
//   {
//     "type": "CHECK_IN_CREATED",
//     "endpoint": "https://.../webhook_confirmations/<token>",
//     "check_in": { "started_at": "2024-08-07T17:54:16.271-03:00",
//                   "plan_code": "...", "expires_at": "<started_at + 90 min>" },
//     "place": { "place": "<uuid>", "name": "...", "code": "..." },
//     "user": { "name": "...", "email": "...", "phone": "...",
//               "document_number": "<CPF>", "document_type": "cpf",
//               "code": "EQ2B3FBK" }
//   }
//
// Exemplo conferido em dev.totalpass.com/reference/checkinvalidatecheckin
// (18/12/2026). Usamos `user.code` como ID estável do membro (o equivalente
// ao unique_token da Wellhub) e não `document_number` (CPF), que é dado
// sensível e não deveria circular como identificador.

export interface CanonicalCheckinEvent {
  kind: 'checkin'
  endpoint: string
  partnerMemberId: string
  memberName: string | null
  checkinDate: string // yyyy-MM-dd (data local da academia)
  checkinAt: string // instante ISO do evento, normalizado
  externalRef: string // = endpoint (já é único por check-in; a TotalPass garante)
}

export interface IgnoredEvent {
  kind: 'ignored'
}

const GYM_TIMEZONE = 'America/Sao_Paulo'

interface RawTotalpassEvent {
  type?: string
  endpoint?: string
  check_in?: { started_at?: string }
  user?: { name?: string; code?: string }
}

function isoToLocalDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: GYM_TIMEZONE }).format(new Date(iso))
}

// Aceita só CHECK_IN_CREATED (único tipo documentado hoje); qualquer outro
// tipo futuro cai em `ignored` em vez de quebrar o webhook.
export function parseTotalpassEvent(rawBody: string): CanonicalCheckinEvent | IgnoredEvent {
  const raw = JSON.parse(rawBody) as RawTotalpassEvent

  if (raw.type !== 'CHECK_IN_CREATED') {
    return { kind: 'ignored' }
  }

  const endpoint = raw.endpoint
  const startedAt = raw.check_in?.started_at
  const partnerMemberId = raw.user?.code
  if (!endpoint || !startedAt || !partnerMemberId) {
    throw new Error('TotalPass checkin malformado: campos obrigatórios ausentes')
  }

  const checkinAtDate = new Date(startedAt)
  if (Number.isNaN(checkinAtDate.getTime())) {
    throw new Error('TotalPass checkin malformado: started_at inválido')
  }

  return {
    kind: 'checkin',
    endpoint,
    partnerMemberId,
    memberName: raw.user?.name?.trim() || null,
    checkinDate: isoToLocalDate(startedAt),
    checkinAt: checkinAtDate.toISOString(),
    externalRef: endpoint,
  }
}
