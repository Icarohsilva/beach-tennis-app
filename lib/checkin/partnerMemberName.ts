// lib/checkin/partnerMemberName.ts
// Nome da pessoa no payload do check-in, por parceiro. A fila "Check-ins sem
// aluno" mostra o nome para o admin saber a quem vincular o código.
import type { CheckinPartner } from '@/types'
import { wellhubMemberName } from './wellhub'

export function partnerMemberName(payload: unknown, partner: CheckinPartner): string | null {
  if (partner === 'wellhub') return wellhubMemberName(payload)
  // TotalPass: `user.name` (dev.totalpass.com/reference/checkinvalidatecheckin).
  if (typeof payload !== 'object' || payload === null) return null
  const user = (payload as { user?: unknown }).user
  if (typeof user !== 'object' || user === null) return null
  const name = (user as { name?: unknown }).name
  if (typeof name !== 'string') return null
  return name.trim() || null
}
