'use client'
// features/super-admin/AcademyContactButtons.tsx
// Botões de WhatsApp na ficha da academia (app/(super-admin)/super-admin/[id]/page.tsx):
// "Mensagem" (sempre, quando há número) e "Boas-vindas" (só para academia
// nova que ainda não recebeu esse contato — a condição é decidida pelo
// chamador via `showWelcome`, porque só ele tem o histórico de auditoria).
import { buildWhatsAppUrl } from '@/lib/utils/whatsappLink'
import { WhatsAppButton } from '@/components/ui/WhatsAppButton'
import { getSiteUrl } from '@/lib/utils/siteUrl'
import { buildAcademyCheckinMessage, buildAcademyWelcomeMessage } from '@/lib/superAdmin/academyContact'
import { logAcademyContact } from './actions'

const MANUAL_URL = `${getSiteUrl()}/ajuda/academia`

export function AcademyContactButtons({
  orgId,
  phone,
  academyName,
  ownerName,
  showWelcome,
}: {
  orgId: string
  phone: string | null
  academyName: string
  ownerName: string | null
  showWelcome: boolean
}) {
  if (!phone) {
    return <span className="text-sm text-slate-500">Sem WhatsApp cadastrado</span>
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <WhatsAppButton
        href={buildWhatsAppUrl(phone, buildAcademyCheckinMessage({ name: academyName, ownerName }))}
        onClick={() => {
          logAcademyContact(orgId, 'checkin')
        }}
      >
        Mensagem
      </WhatsAppButton>
      {showWelcome && (
        <WhatsAppButton
          href={buildWhatsAppUrl(
            phone,
            buildAcademyWelcomeMessage({ name: academyName, ownerName }, MANUAL_URL),
          )}
          onClick={() => {
            logAcademyContact(orgId, 'boas_vindas')
          }}
        >
          Boas-vindas
        </WhatsAppButton>
      )}
    </div>
  )
}
