'use client'
// features/duelos/EnterDuelosForm.tsx
// Aceite para entrar nos Duelos (spec §7 e §9): o que fica público, esportes e data de nascimento.
// A data só existe para a revisão jurídica ter alavanca depois: a tela nunca mostra idade, e o único
// lugar em que ela é conferida é a validação do próprio campo (`birthDateError`).
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { Input } from '@/components/ui/Input'
import { SportsPicker } from '@/components/ui/SportsPicker'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { birthDateError, DUEL_PUBLIC_FIELDS, DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { DUEL_SPORTS, type DuelSport } from '@/lib/duelos/rules'
import { enterDuelos } from '@/features/duelos/profileActions'
import type { DuelEntryState } from '@/features/duelos/duelViewQueries'

const COPY: Record<Exclude<DuelEntryState, 'active'>, { title: string; body: string; cta: string }> = {
  never: {
    title: 'Entre nos Duelos',
    body: 'Desafie quem você quiser, de qualquer arena, e suba no ranking do Brasil, da sua cidade e da sua arena.',
    cta: 'Entrar nos Duelos',
  },
  left: {
    title: 'Volte para os Duelos',
    body: 'Você tinha saído. Confirme os esportes e aceite de novo para voltar a aparecer na busca e no ranking.',
    cta: 'Entrar de novo',
  },
  stale_terms: {
    title: 'Os termos dos Duelos mudaram',
    body: 'Leia o que fica visível e aceite a versão nova para continuar aparecendo na busca e no ranking.',
    cta: 'Aceitar e entrar',
  },
}

export function EnterDuelosForm({
  state,
  initialSports,
}: {
  state: Exclude<DuelEntryState, 'active'>
  initialSports: DuelSport[]
}) {
  const router = useRouter()
  const [sports, setSports] = useState<string[]>(initialSports)
  const [birthDate, setBirthDate] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const birthError = birthDate ? birthDateError(birthDate) : null
  const ready = accepted && sports.length > 0 && birthDate !== '' && birthError === null
  const copy = COPY[state]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setLoading(true)
    setError('')
    const r = await enterDuelos({ sports, birthDate, acceptedTermsVersion: DUEL_TERMS_VERSION })
    if (r.error) {
      setError(r.error)
      setLoading(false)
      return
    }
    startNavigation()
    router.push('/liga/duelos')
    router.refresh()
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="text-lg font-extrabold text-white">{copy.title}</h1>
        <p className="mt-1 text-sm text-slate-400">{copy.body}</p>
      </div>

      <Card className="space-y-4">
        <SportsPicker
          value={sports}
          onChange={setSports}
          options={[...DUEL_SPORTS]}
          allowCustom={false}
          label="Esportes em que você aceita duelo"
        />
        <Input
          id="duel-birth-date"
          label="Data de nascimento"
          aria-label="Data de nascimento"
          type="date"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
          error={birthError ?? undefined}
          hint="Não aparece para ninguém."
          required
        />
      </Card>

      <Card className="space-y-3">
        <p className="text-sm font-semibold text-white">Outros jogadores vão ver</p>
        <ul className="list-disc space-y-0.5 pl-4 text-sm text-slate-300">
          {DUEL_PUBLIC_FIELDS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="text-xs text-slate-400">
          Telefone, e-mail e data de nascimento nunca aparecem. Você pode sair dos Duelos quando quiser.
        </p>
        <p className="text-xs text-slate-500">Termos dos Duelos, versão {DUEL_TERMS_VERSION}.</p>
        <Checkbox
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          label="Aceito mostrar esses dados nos Duelos."
        />
      </Card>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={!ready} loading={loading}>
        {copy.cta}
      </Button>
    </form>
  )
}
