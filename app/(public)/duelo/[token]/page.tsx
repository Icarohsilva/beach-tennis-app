// app/(public)/duelo/[token]/page.tsx
// Convite de duelo, o link que vai no WhatsApp. Pública: quem abre ainda pode não ter conta.
// Sem sessão mostra o cadastro (conta SÓ do aplicativo: nenhum `org_invite_code`, como o day use);
// com sessão mostra o "Aceitar". Vencido, já aceito ou desconhecido mostram o motivo em vez do
// formulário. Depende de cookie (sessão) e do estado da vaga: nunca é estática.
import { getAuthUser } from '@/lib/supabase/server'
import { getInvitePreview } from '@/features/duelos/inviteActions'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import { Card } from '@/components/ui/Card'
import { sportLabel } from '@/lib/arenas/sports'
import type { DuelFormat } from '@/lib/duelos/rules'
import { DuelSignupForm, DuelAcceptForm } from './DuelSignupForm'

export const dynamic = 'force-dynamic'

const FORMAT_LABEL: Record<DuelFormat, string> = { singles: 'Simples (1 contra 1)', doubles: 'Dupla', mixed: 'Dupla mista' }

const STATE_MESSAGE = {
  expired: { title: 'Este convite venceu', body: 'O prazo do link acabou. Peça um link novo a quem desafiou você.' },
  taken: { title: 'Desafio já aceito', body: 'Outra pessoa já aceitou este desafio.' },
  not_found: { title: 'Convite não encontrado', body: 'Confira o link ou peça a quem desafiou que mande de novo.' },
} as const

export default async function DueloConvitePage({ params }: { params: { token: string } }) {
  const preview = await getInvitePreview(params.token)

  if (!preview) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold text-white">Não foi possível abrir o convite</h1>
        <p className="mt-2 text-sm text-slate-400">Tente de novo em instantes.</p>
      </Shell>
    )
  }
  if (preview.state !== 'ok' || !preview.sport || !preview.format) {
    const m = STATE_MESSAGE[preview.state === 'ok' ? 'not_found' : preview.state]
    return (
      <Shell>
        <h1 className="text-lg font-semibold text-white">{m.title}</h1>
        <p className="mt-2 text-sm text-slate-400">{m.body}</p>
      </Shell>
    )
  }

  const sport = preview.sport
  const user = await getAuthUser()
  const hasProfile = user ? !!(await getMyDuelProfile(user.id)) : false

  return (
    <Shell>
      <p className="text-xs font-medium uppercase tracking-wide text-brand-400">Desafio de duelo</p>
      <h1 className="mt-1 text-lg font-semibold text-white">
        {preview.challengerName} chamou você para um duelo
      </h1>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <Row label="Esporte" value={sportLabel(sport)} />
        <Row label="Formato" value={FORMAT_LABEL[preview.format]} />
        <Row label="Vale pontos no ranking" value={preview.ranked ? 'Sim' : 'Não, é amistoso'} />
        {preview.whenWhere && <Row label="Quando e onde" value={preview.whenWhere} />}
      </dl>
      <div className="mt-5">
        {user ? (
          <DuelAcceptForm token={params.token} sport={sport} needsProfile={!hasProfile} />
        ) : (
          <DuelSignupForm token={params.token} sport={sport} />
        )}
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <Card>
        <div className="-mx-4 -mt-4 mb-6 h-1.5 rounded-t-xl bg-gradient-to-r from-brand-500 to-brand-700" />
        {children}
      </Card>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 xs:flex-row xs:justify-between xs:gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words text-white xs:text-right">{value}</dd>
    </div>
  )
}
