'use client'
// app/(public)/duelo/[token]/DuelSignupForm.tsx
// Cadastro e aceite do convite de duelo. Conta do APLICATIVO: nenhum `org_invite_code` no
// metadata (mesma decisão do `DayUseSignupForm`), então a pessoa não vira aluna de arena nenhuma.
// Os esportes do perfil de duelo partem do esporte do desafio; a pessoa ajusta depois em /liga/duelos.
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { formatWhatsApp, parseWhatsApp } from '@/lib/utils/phone'
import { birthDateError, DUEL_PUBLIC_FIELDS, DUEL_TERMS_VERSION } from '@/lib/duelos/consent'
import { acceptInvite } from '@/features/duelos/inviteActions'

function Consent({
  birthDate,
  setBirthDate,
  accepted,
  setAccepted,
}: {
  birthDate: string
  setBirthDate: (v: string) => void
  accepted: boolean
  setAccepted: (v: boolean) => void
}) {
  return (
    <>
      <Input
        label="Data de nascimento"
        type="date"
        value={birthDate}
        onChange={(e) => setBirthDate(e.target.value)}
        hint="Não aparece para ninguém."
        required
      />
      <div className="rounded-lg border border-surface-border bg-surface p-3 text-xs text-slate-400">
        <p className="mb-1 font-medium text-slate-300">Outros jogadores vão ver:</p>
        <ul className="list-disc space-y-0.5 pl-4">
          {DUEL_PUBLIC_FIELDS.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="mt-2">Telefone, e-mail e data de nascimento nunca aparecem.</p>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-300">
        <input
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-brand-500"
        />
        <span className="min-w-0">Aceito mostrar esses dados nos Duelos.</span>
      </label>
    </>
  )
}

async function accept(token: string, sport: string, birthDate: string) {
  return acceptInvite({ token, sports: [sport], birthDate, acceptedTermsVersion: DUEL_TERMS_VERSION })
}

/** Quem já está logado: "Aceitar". Sem perfil de duelo ainda, pede a data e o aceite antes. */
export function DuelAcceptForm({
  token,
  sport,
  needsProfile,
  initialError = '',
  initialBirthDate = '',
}: {
  token: string
  sport: string
  needsProfile: boolean
  initialError?: string
  initialBirthDate?: string
}) {
  const router = useRouter()
  const [birthDate, setBirthDate] = useState(initialBirthDate)
  const [accepted, setAccepted] = useState(initialBirthDate !== '')
  const [error, setError] = useState(initialError)
  const [loading, setLoading] = useState(false)

  async function handle(e: React.FormEvent) {
    e.preventDefault()
    if (needsProfile && !accepted) { setError('Aceite para entrar nos Duelos.'); return }
    setLoading(true)
    setError('')
    const r = await accept(token, sport, birthDate)
    if (r.error) { setError(r.error); setLoading(false); return }
    router.push(r.duelId ? `/liga/duelos/${r.duelId}` : '/liga/duelos')
    router.refresh()
  }

  return (
    <form onSubmit={handle} className="flex flex-col gap-4">
      {needsProfile && <Consent birthDate={birthDate} setBirthDate={setBirthDate} accepted={accepted} setAccepted={setAccepted} />}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <Button type="submit" loading={loading} size="lg" className="w-full">
        Aceitar o desafio
      </Button>
    </form>
  )
}

export function DuelSignupForm({ token, sport }: { token: string; sport: string }) {
  const router = useRouter()
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', password: '', gender: '' })
  const [birthDate, setBirthDate] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirmEmail, setConfirmEmail] = useState(false)
  // Conta criada e logada, mas o aceite falhou: o passo seguinte mora AQUI (um refresh trocaria o
  // componente e o erro sumiria), com o motivo à vista e um botão para tentar de novo.
  const [afterSignup, setAfterSignup] = useState<string | null>(null)

  const set = (field: 'full_name' | 'email' | 'password') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.full_name.trim()) { setError('Informe seu nome completo.'); return }
    const phone = parseWhatsApp(form.phone)
    if (!phone.ok) { setError(phone.error); return }
    if (form.gender !== 'M' && form.gender !== 'F') { setError('Escolha o sexo.'); return }
    if (!accepted) { setError('Aceite para entrar nos Duelos.'); return }
    // Antes de criar a conta: a falha comum (data futura) não pode deixar conta sem aceite.
    const birthError = birthDateError(birthDate)
    if (birthError) { setError(birthError); return }
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: { data: { full_name: form.full_name.trim(), phone: phone.formatted, gender: form.gender } },
    })
    if (signUpErr) {
      const msg = signUpErr.message.toLowerCase()
      if (msg.includes('already registered') || msg.includes('already exists') || msg.includes('user already')) {
        setError('Esse e-mail já tem uma conta. Entre para aceitar o desafio.')
      } else if (msg.includes('password')) {
        setError('A senha precisa ter pelo menos 6 caracteres.')
      } else {
        setError('Não foi possível criar a conta. Tente novamente.')
      }
      setLoading(false)
      return
    }
    if (!data.session) {
      // Confirmação de e-mail ligada: sem sessão não há como aceitar agora.
      setConfirmEmail(true)
      setLoading(false)
      return
    }
    const r = await accept(token, sport, birthDate)
    if (r.error) {
      setAfterSignup(r.error)
      setLoading(false)
      return
    }
    router.push(r.duelId ? `/liga/duelos/${r.duelId}` : '/liga/duelos')
    router.refresh()
  }

  if (afterSignup !== null) {
    return (
      <DuelAcceptForm token={token} sport={sport} needsProfile initialError={afterSignup} initialBirthDate={birthDate} />
    )
  }

  if (confirmEmail) {
    return (
      <div className="py-2 text-center">
        <h2 className="mb-2 text-lg font-semibold text-white">Confirme seu e-mail</h2>
        <p className="text-sm text-slate-400">
          Enviamos um link para <span className="break-all text-brand-400">{form.email}</span>. Ative a conta e
          abra este link do desafio de novo para aceitar.
        </p>
      </div>
    )
  }

  return (
    <div>
      <h2 className="mb-1 text-base font-semibold text-white">Crie sua conta para aceitar</h2>
      <p className="mb-4 text-sm text-slate-400">A conta é do aplicativo. Você não vira aluno de nenhuma arena.</p>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Nome completo" value={form.full_name} onChange={set('full_name')} required />
        <Input label="E-mail" type="email" value={form.email} onChange={set('email')} required />
        <Input
          label="WhatsApp"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={form.phone}
          onChange={(e) => setForm((f) => ({ ...f, phone: formatWhatsApp(e.target.value) }))}
          placeholder="(31) 99999-9999"
          hint="Com DDD. Não aparece para outros jogadores."
          required
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="duel-gender" className="text-sm font-medium text-slate-300">Sexo</label>
          <select
            id="duel-gender"
            value={form.gender}
            onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
            required
            className="w-full rounded-lg border border-surface-border bg-surface-card px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            <option value="">Escolha</option>
            <option value="M">Masculino</option>
            <option value="F">Feminino</option>
          </select>
        </div>
        <Input label="Senha" type="password" value={form.password} onChange={set('password')} required minLength={6} />
        <Consent birthDate={birthDate} setBirthDate={setBirthDate} accepted={accepted} setAccepted={setAccepted} />
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <Button type="submit" loading={loading} size="lg" className="w-full">
          Criar conta e aceitar
        </Button>
      </form>
      <div className="mt-4 text-center text-sm text-slate-400">
        Já tem conta?{' '}
        <Link href={`/login?next=/duelo/${token}`} className="text-brand-400 hover:text-brand-300">
          Entrar
        </Link>
      </div>
    </div>
  )
}
