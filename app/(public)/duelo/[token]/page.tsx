// app/(public)/duelo/[token]/page.tsx
// Convite de duelo, o link que vai no WhatsApp. Pública: quem abre ainda pode não ter conta.
// Sem sessão mostra o cadastro (conta SÓ do aplicativo: nenhum `org_invite_code`, como o day use);
// com sessão mostra o "Aceitar". Vencido, já aceito ou desconhecido mostram o motivo em vez do
// formulário. Depende de cookie (sessão) e do estado da vaga: nunca é estática.
import { getAuthUser } from '@/lib/supabase/server'
import { getInvitePreview } from '@/features/duelos/inviteActions'
import { getMyDuelProfile } from '@/features/duelos/profileActions'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import type { Metadata } from 'next'
import { sportLabel } from '@/lib/arenas/sports'
import type { DuelFormat } from '@/lib/duelos/rules'
import { DuelSignupForm, DuelAcceptForm } from './DuelSignupForm'
import { InviteDecision } from './InviteDecision'

export const dynamic = 'force-dynamic'

// Prévia do link no WhatsApp: imagem própria dos Duelos (a do site era a da landing). Texto fixo e
// sem nome de ninguém: quem recebe o link ainda não abriu nada, e o crawler não tem sessão.
// Ao trocar a imagem, suba o número do `v`: as redes guardam a prévia pelo endereço dela.
const OG_TITLE = 'Você foi desafiado para um duelo | ArenaOrbi'
const OG_DESCRIPTION = 'Aceite pelo link e marque o jogo. Duelos: desafie qualquer jogador, com ou sem arena.'
export const metadata: Metadata = {
  title: OG_TITLE,
  description: OG_DESCRIPTION,
  openGraph: { title: OG_TITLE, description: OG_DESCRIPTION, images: [{ url: '/og-duelos.jpg?v=1', width: 1200, height: 630 }], type: 'website', locale: 'pt_BR' },
  twitter: { card: 'summary_large_image', title: OG_TITLE, description: OG_DESCRIPTION, images: ['/og-duelos.jpg?v=1'] },
  robots: { index: false },
}

const FORMAT_LABEL: Record<DuelFormat, string> = { singles: 'Simples (1 contra 1)', doubles: 'Dupla', mixed: 'Dupla mista' }

const STATE_MESSAGE = {
  expired: { title: 'Este convite venceu', body: 'O prazo do link acabou. Peça um link novo a quem desafiou você.' },
  taken: { title: 'Desafio já aceito', body: 'Outra pessoa já aceitou este desafio.' },
  unavailable: { title: 'Convite indisponível', body: 'Este convite não está mais disponível.' },
  not_found: { title: 'Convite não encontrado', body: 'Confira o link ou peça a quem desafiou que mande de novo.' },
} as const

export default async function DueloConvitePage({
  params,
  searchParams,
}: {
  params: { token: string }
  searchParams?: { criar?: string }
}) {
  const user = await getAuthUser()
  const preview = await getInvitePreview(params.token)

  if (!preview) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold text-white">Não foi possível abrir o convite</h1>
        <p className="mt-2 text-sm text-slate-400">Tente de novo em instantes.</p>
      </Shell>
    )
  }
  if (preview.state === 'already_in' && preview.duelId) {
    return (
      <Shell>
        <h1 className="text-lg font-semibold text-white">Você já aceitou este desafio</h1>
        <p className="mt-2 text-sm text-slate-400">Veja o duelo, o horário combinado e o placar.</p>
        <Link href={`/liga/duelos/${preview.duelId}`} className="mt-4 block">
          <Button size="lg" className="w-full">Abrir o duelo</Button>
        </Link>
      </Shell>
    )
  }
  if (preview.state !== 'ok' || !preview.sport || !preview.format) {
    const m = STATE_MESSAGE[preview.state === 'ok' || preview.state === 'already_in' ? 'not_found' : preview.state]
    return (
      <Shell>
        <h1 className="text-lg font-semibold text-white">{m.title}</h1>
        <p className="mt-2 text-sm text-slate-400">{m.body}</p>
        <Link href={user ? '/inicio' : '/'} className="mt-4 block">
          <Button size="lg" variant="ghost" className="w-full">Ir para o início</Button>
        </Link>
      </Shell>
    )
  }

  const sport = preview.sport
  const hasProfile = user ? !!(await getMyDuelProfile(user.id)) : false

  return (
    <Shell>
      <p className="text-xs font-medium uppercase tracking-wide text-brand-400">Desafio de duelo</p>
      <h1 className="mt-1 text-lg font-semibold text-white">
        {preview.asPartner
          ? `${preview.challengerName} chamou você para fazer dupla num duelo`
          : `${preview.challengerName} chamou você para um duelo`}
      </h1>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <Row label="Esporte" value={sportLabel(sport)} />
        <Row label="Formato" value={FORMAT_LABEL[preview.format]} />
        <Row label="Vale pontos no ranking" value={preview.ranked ? 'Sim' : 'Não, é amistoso'} />
        {preview.whenWhere && <Row label="Quando e onde" value={preview.whenWhere} />}
      </dl>
      <div className="mt-5">
        <InviteDecision homeHref={user ? '/inicio' : '/'}>
          {user ? (
            <DuelAcceptForm token={params.token} sport={sport} needsProfile={!hasProfile} />
          ) : searchParams?.criar === '1' ? (
            <div className="flex flex-col gap-3">
              <DuelSignupForm token={params.token} sport={sport} />
              <Link href={`/login?next=${encodeURIComponent(`/duelo/${params.token}`)}`} className="text-center text-sm text-slate-400 hover:text-brand-400">
                Já tenho conta
              </Link>
            </div>
          ) : (
            // Primeiro a pergunta que o link não pode pular: quem já tem conta entra, não cadastra de novo.
            <div className="flex flex-col gap-3">
              <p className="text-sm text-slate-400">Para aceitar, entre na sua conta ou crie uma (leva um minuto).</p>
              <Link href={`/login?next=${encodeURIComponent(`/duelo/${params.token}`)}`}>
                <Button tabIndex={-1} size="lg" className="w-full">Já tenho conta</Button>
              </Link>
              <Link href={`/duelo/${params.token}?criar=1`}>
                <Button tabIndex={-1} size="lg" variant="ghost" className="w-full">Criar conta</Button>
              </Link>
            </div>
          )}
        </InviteDecision>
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
