'use client'
// features/duelos/NewDuelForm.tsx
// Desafiar (spec §8 "/liga/duelos/novo", mockup 2): simples, dupla ou mista. Em dupla e mista o
// criador pode já escolher o parceiro (busca; opcional, dá para convidar depois no duelo) e desafia
// UMA pessoa, o capitão adversário, que traz o parceiro dele depois de aceitar. Na mista cada lado
// leva um homem e uma mulher: sem gênero no perfil não dá para criar, e a busca do parceiro só lista
// o gênero que falta. O adversário vem da busca ou de um link de WhatsApp.
// Criar é em dois passos no servidor: `createDuel` devolve a vaga do adversário e a tela convida
// por ela (`inviteSeatBySearch` ou `createSeatLink`). Se o convite falhar com o duelo já criado,
// a tela diz e leva ao duelo, onde o criador convida de novo.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { sportEmoji, sportLabel } from '@/lib/arenas/sports'
import type { Gender } from '@/types'
import { DUEL_SCORING_PRESETS } from '@/lib/duelos/scoring'
import { MIXED_GENDER_REQUIRED, neededGender } from '@/lib/duelos/mixed'
import type { DuelFormat } from '@/lib/duelos/rules'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { createDuel, createSeatLink, inviteSeatBySearch } from '@/features/duelos/duelActions'
import { DuelPlayerCardView, PlayerSearchField } from '@/features/duelos/PlayerSearchField'
import { SeatLinkPanel } from '@/features/duelos/SeatLinkPanel'

const WHEN_WHERE_MAX = 200
const DEFAULT_PRESET = 'super10'

const FORMATS: Array<{ key: DuelFormat; label: string; hint: string }> = [
  { key: 'singles', label: 'Simples', hint: '1 contra 1' },
  { key: 'doubles', label: 'Dupla', hint: '2 contra 2' },
  { key: 'mixed', label: 'Mista', hint: 'homem e mulher em cada lado' },
]

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{children}</p>
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" size="sm" variant={on ? 'primary' : 'ghost'} aria-pressed={on} onClick={onClick}>
      {children}
    </Button>
  )
}

/** Uma vaga do "Quem joga" (dupla e mista): quem ocupa, à esquerda, e a ação, à direita. */
function Slot({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 xs:flex-row xs:items-center xs:justify-between xs:gap-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{title}</p>
        {sub && <p className="text-xs text-slate-400">{sub}</p>}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  )
}

export function NewDuelForm({
  sports,
  myGender = null,
  initialFormat = 'singles',
  initialOpponent = null,
}: {
  sports: string[]
  myGender?: Gender | null
  /** Formato já marcado ao abrir (a bancada mede dupla e mista sem clicar). */
  initialFormat?: DuelFormat
  /** Adversário já escolhido (vem do "Novo duelo" de um confronto): abre na busca, com ele marcado. */
  initialOpponent?: DuelPlayerCard | null
}) {
  const router = useRouter()
  const [sport, setSport] = useState(sports[0] ?? '')
  const [format, setFormat] = useState<DuelFormat>(initialFormat)
  const [partner, setPartner] = useState<DuelPlayerCard | null>(null)
  const [partnerSearching, setPartnerSearching] = useState(false)
  const [ranked, setRanked] = useState(true)
  const [scoringKey, setScoringKey] = useState(DEFAULT_PRESET)
  const [whenWhere, setWhenWhere] = useState('')
  const [mode, setMode] = useState<'search' | 'link' | null>(initialOpponent ? 'search' : null)
  const [picked, setPicked] = useState<DuelPlayerCard | null>(initialOpponent)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [link, setLink] = useState<{ url: string; whatsappUrl: string } | null>(null)

  const fourSeats = format !== 'singles'
  const mixedBlocked = format === 'mixed' && myGender === null
  // na mista, o parceiro tem o gênero que falta ao lado de quem cria
  const partnerGender = format === 'mixed' ? neededGender([myGender]) : null
  const ready = !!sport && !mixedBlocked && (mode === 'link' || (mode === 'search' && picked !== null))

  function chooseSport(s: string) {
    setSport(s)
    // quem foi achado num esporte pode não jogar o outro
    setPicked(null)
    setPartner(null)
  }

  function chooseFormat(f: DuelFormat) {
    setFormat(f)
    // a mista confere gênero: quem foi achado em outro formato pode não caber
    setPicked(null)
    setPartner(null)
    setPartnerSearching(false)
  }

  function goToDuel(id: string) {
    startNavigation()
    router.push(`/liga/duelos/${id}`)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready || loading) return
    // a busca já esconde um do outro; esta trava cobre o resto (o servidor recusa de qualquer jeito)
    if (fourSeats && partner && mode === 'search' && picked && partner.id === picked.id) {
      setError('A mesma pessoa não pode ser seu parceiro e seu adversário.')
      return
    }
    setLoading(true)
    setError('')
    const created = await createDuel({
      sport,
      format,
      ranked,
      scoringKey,
      whenWhere,
      ...(fourSeats && partner ? { partnerId: partner.id } : {}),
    })
    if (created.error || !created.duelId) {
      setLoading(false)
      setError(created.error ?? 'Não foi possível criar o duelo agora.')
      return
    }
    const duelId = created.duelId
    setCreatedId(duelId)
    if (!created.opponentSeatId) return goToDuel(duelId)

    if (mode === 'search' && picked) {
      const inv = await inviteSeatBySearch({ duelId, seatId: created.opponentSeatId, playerId: picked.id })
      if (inv.error) {
        setLoading(false)
        setError(`O duelo foi criado, mas o convite não saiu: ${inv.error}`)
        return
      }
      return goToDuel(duelId)
    }

    const l = await createSeatLink({ duelId, seatId: created.opponentSeatId })
    setLoading(false)
    if (l.error || !l.url || !l.whatsappUrl) {
      setError(`O duelo foi criado, mas o link não saiu: ${l.error ?? 'tente de novo no duelo.'}`)
      return
    }
    setLink({ url: l.url, whatsappUrl: l.whatsappUrl })
  }

  if (link && createdId) {
    return (
      <Card className="space-y-3">
        <p className="text-sm font-semibold text-white">Duelo criado. Agora mande o convite.</p>
        <SeatLinkPanel url={link.url} whatsappUrl={link.whatsappUrl} />
        <Link href={`/liga/duelos/${createdId}`} className="block">
          <Button variant="secondary" className="w-full">
            Ver o duelo
          </Button>
        </Link>
      </Card>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card className="space-y-4">
        <div>
          <Label>Esporte</Label>
          <div className="flex flex-wrap gap-2">
            {sports.map((s) => (
              <Choice key={s} on={s === sport} onClick={() => chooseSport(s)}>
                {sportEmoji(s)} {sportLabel(s)}
              </Choice>
            ))}
          </div>
        </div>

        <div>
          <Label>Formato</Label>
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <Choice key={f.key} on={format === f.key} onClick={() => chooseFormat(f.key)}>
                {f.label}
              </Choice>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">{FORMATS.find((f) => f.key === format)?.hint}</p>
          {format === 'mixed' && (
            <p className="mt-1 text-xs text-slate-400">
              Em mista, cada lado leva um homem e uma mulher. A busca só mostra o gênero que falta.
            </p>
          )}
          {mixedBlocked && (
            <div className="mt-2 space-y-2 rounded-lg border border-surface-border bg-surface p-3">
              <p className="text-sm text-amber-300">{MIXED_GENDER_REQUIRED}</p>
              <Link href="/perfil" className="block">
                <Button type="button" size="sm" variant="secondary" className="w-full" tabIndex={-1}>
                  Preencher no perfil
                </Button>
              </Link>
            </div>
          )}
        </div>

        <div>
          <Label>Vale ponto?</Label>
          <div className="flex flex-wrap gap-2">
            <Choice on={ranked} onClick={() => setRanked(true)}>
              Valendo ranking
            </Choice>
            <Choice on={!ranked} onClick={() => setRanked(false)}>
              Amistoso
            </Choice>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="duel-scoring" className="text-sm font-medium text-slate-300">
            Contagem do placar
          </label>
          <select
            id="duel-scoring"
            value={scoringKey}
            onChange={(e) => setScoringKey(e.target.value)}
            className="w-full rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-white focus:border-transparent focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {DUEL_SCORING_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <Input
          label="Quando e onde (opcional)"
          placeholder="Sábado 18h, Arena Orla, quadra 2"
          value={whenWhere}
          maxLength={WHEN_WHERE_MAX}
          onChange={(e) => setWhenWhere(e.target.value)}
        />
      </Card>

      <Card className="space-y-3">
        <Label>{fourSeats ? 'Quem joga' : 'Adversário'}</Label>
        {fourSeats && (
          <>
            <Slot title="Você" sub="Já está no duelo" />
            <div className="space-y-2">
              {partner ? (
                <div className="rounded-lg border border-surface-border bg-surface p-2">
                  <DuelPlayerCardView
                    player={partner}
                    action={
                      <Button type="button" size="sm" variant="ghost" onClick={() => setPartner(null)}>
                        Trocar
                      </Button>
                    }
                  />
                </div>
              ) : (
                <Slot title="Seu parceiro" sub="Opcional: dá para convidar depois, no duelo, por busca ou link.">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-pressed={partnerSearching}
                    disabled={mixedBlocked}
                    onClick={() => setPartnerSearching((v) => !v)}
                  >
                    Buscar parceiro
                  </Button>
                </Slot>
              )}
              {!partner && partnerSearching && !mixedBlocked && (
                <PlayerSearchField
                  sport={sport}
                  format={format}
                  needGender={partnerGender}
                  excludeIds={picked ? [picked.id] : []}
                  onPick={(p) => {
                    setPartner(p)
                    setPartnerSearching(false)
                  }}
                />
              )}
            </div>
            <p className="text-center text-xs tracking-[0.2em] text-slate-500">CONTRA</p>
            <Slot title="Adversário" sub="Traz o parceiro dele depois de aceitar." />
          </>
        )}
        <div className="grid grid-cols-1 gap-2 xs:grid-cols-2">
          <Choice on={mode === 'search'} onClick={() => setMode('search')}>
            Buscar jogador
          </Choice>
          <Choice on={mode === 'link'} onClick={() => setMode('link')}>
            Convidar por WhatsApp (link)
          </Choice>
        </div>
        {mode === 'search' &&
          (picked ? (
            <div className="rounded-lg border border-surface-border bg-surface p-2">
              <DuelPlayerCardView
                player={picked}
                action={
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(null)}>
                    Trocar
                  </Button>
                }
              />
            </div>
          ) : (
            <PlayerSearchField
              sport={sport}
              format={format}
              excludeIds={fourSeats && partner ? [partner.id] : []}
              onPick={setPicked}
            />
          ))}
        {mode === 'link' && (
          <p className="text-xs text-slate-400">
            Ao criar, você recebe um link para mandar a quem quiser. Quem abrir primeiro e aceitar fica com a vaga; sem
            conta, a pessoa se cadastra pelo próprio link.
          </p>
        )}
      </Card>

      {error && (
        <div role="alert" className="space-y-2 text-sm text-red-400">
          <p>{error}</p>
          {createdId && (
            <Link href={`/liga/duelos/${createdId}`} className="block">
              <Button type="button" variant="secondary" className="w-full">
                Abrir o duelo
              </Button>
            </Link>
          )}
        </div>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={!ready || createdId !== null} loading={loading}>
        Criar duelo
      </Button>
    </form>
  )
}
