'use client'
// features/duelos/PlayerSearchField.tsx
// Busca de adversário (spec §7 "Busca"): espera a pessoa parar de digitar, só consulta com o mínimo
// de caracteres e mostra só o cartão público (nome, foto, cidade, arenas, posição). Telefone,
// e-mail e data de nascimento não existem no tipo e nunca são impressos.
import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PlayerAvatar } from '@/features/torneios/PlayerAvatar'
import type { Gender } from '@/types'
import { DUEL_LIMITS, type DuelFormat } from '@/lib/duelos/rules'
import type { DuelPlayerCard } from '@/lib/duelos/search'
import { searchPlayers } from '@/features/duelos/duelActions'

const DEBOUNCE_MS = 350

/** O cartão público de um jogador. Sem estado: serve na busca e na bancada. */
export function DuelPlayerCardView({ player, action }: { player: DuelPlayerCard; action?: React.ReactNode }) {
  const where = [player.city, ...player.arenas].filter(Boolean).join(' · ')
  return (
    <div className="flex items-center gap-3">
      <PlayerAvatar name={player.name} src={player.avatarUrl} tone="brand" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{player.name}</p>
        {where && <p className="truncate text-xs text-slate-400">{where}</p>}
        <p className="text-xs text-slate-500">
          {player.rank?.position ? `${player.rank.position}º · ${player.rank.points} pts` : 'Ainda sem pontos'}
        </p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

/**
 * `format` vai à busca como está; `needGender` (mista) faz a busca listar só o gênero que falta no
 * lado da vaga. O servidor confere tudo de novo ao convidar.
 */
export function PlayerSearchField({
  sport,
  format = 'singles',
  needGender = null,
  excludeIds = [],
  onPick,
}: {
  sport: string
  format?: DuelFormat
  needGender?: Gender | null
  /** Quem já tem lugar escolhido na tela (o parceiro na busca do adversário, e o contrário). */
  excludeIds?: string[]
  onPick: (player: DuelPlayerCard) => void
}) {
  const [term, setTerm] = useState('')
  const [players, setPlayers] = useState<DuelPlayerCard[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    const clean = term.trim()
    if (Array.from(clean).length < DUEL_LIMITS.searchMinChars) {
      seq.current++ // uma busca já em voo para o termo anterior não pode mais pintar a lista
      setPlayers([])
      setError('')
      setLoading(false)
      return
    }
    const mine = ++seq.current
    setLoading(true)
    const t = setTimeout(async () => {
      const r = await searchPlayers({ sport, format, term: clean, ...(needGender ? { needGender } : {}) })
      if (mine !== seq.current) return // resposta velha: a pessoa já digitou outra coisa
      setLoading(false)
      if (r.error) {
        setError(r.error)
        setPlayers([])
      } else {
        setError('')
        setPlayers(r.players ?? [])
      }
    }, DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [term, sport, format, needGender])

  const searched = Array.from(term.trim()).length >= DUEL_LIMITS.searchMinChars
  const shown = excludeIds.length > 0 ? players.filter((p) => !excludeIds.includes(p.id)) : players

  return (
    <div className="space-y-2">
      <div className="relative">
        <Input
          aria-label="Buscar jogador pelo nome"
          placeholder="Buscar jogador pelo nome"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          className="pl-9"
          hint={`Digite pelo menos ${DUEL_LIMITS.searchMinChars} letras.`}
        />
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {loading && <p className="text-xs text-slate-400">Buscando…</p>}
      {!loading && searched && !error && shown.length === 0 && (
        <p className="text-xs text-slate-400">Ninguém encontrado com esse nome neste esporte.</p>
      )}
      {shown.length > 0 && (
        <ul className="space-y-2">
          {shown.map((p) => (
            <li key={p.id} className="rounded-lg border border-surface-border bg-surface p-2">
              <DuelPlayerCardView
                player={p}
                action={
                  <Button size="sm" variant="secondary" aria-label={`Escolher ${p.name}`} onClick={() => onPick(p)}>
                    Escolher
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
