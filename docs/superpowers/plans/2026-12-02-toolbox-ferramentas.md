# Toolbox de ferramentas avulsas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 4 ferramentas avulsas (placar eletrônico, cara ou coroa, sorteio de duplas,
cronômetro de quadra) acessíveis em `/ferramentas`, funcionando pra qualquer conta
logada — inclusive sem academia vinculada.

**Architecture:** Cada ferramenta é client-only e efêmera (nada salvo no banco). A regra
de cada uma mora em `lib/ferramentas/` como função pura testada; a página em
`app/(dashboard)/ferramentas/` é só a casca de UI em cima dessa função. Sem tabela nova,
sem migration, sem RLS.

**Tech Stack:** Next.js 14 App Router (client components), Vitest.

**Spec:** [docs/superpowers/specs/2026-12-02-toolbox-ferramentas-design.md](../specs/2026-12-02-toolbox-ferramentas-design.md)

**Simplificações deliberadas em relação ao spec** (reduzem escopo sem tirar nada do que
foi prometido ao usuário):
- O placar eletrônico usa a regra de vantagem padrão (ponto → game → set, vence com 2 de
  diferença); o gesto de "deslizar para desfazer" vira um botão "Desfazer" — mais simples
  de implementar e testar, mesmo efeito.
- Sem seletor de modalidade (Beach Tennis/Tênis/Padel) na UI: a regra de pontuação é a
  mesma nos três esportes (ponto/game/set com vantagem), então o seletor seria só
  cosmético. Se a academia pedir contagem diferente por esporte no futuro, é um ajuste
  separado.

---

### Task 1: Lógica pura do placar eletrônico

**Files:**
- Create: `lib/ferramentas/scoreboard.ts`
- Test: `lib/ferramentas/scoreboard.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/ferramentas/scoreboard.test.ts
import { describe, it, expect } from 'vitest'
import { addPoint, pointLabel, resetScoreboard, type ScoreboardState } from './scoreboard'

describe('pointLabel', () => {
  it('mostra 0/15/30/40 conforme os pontos', () => {
    expect(pointLabel(0, 0)).toBe('0')
    expect(pointLabel(1, 0)).toBe('15')
    expect(pointLabel(2, 0)).toBe('30')
    expect(pointLabel(3, 0)).toBe('40')
  })

  it('mostra "Van" só para quem está na frente a partir de 3 pontos', () => {
    expect(pointLabel(4, 3)).toBe('Van')
    expect(pointLabel(3, 4)).toBe('40')
  })

  it('mostra 40-40 como deuce (os dois em "40")', () => {
    expect(pointLabel(3, 3)).toBe('40')
  })
})

describe('addPoint', () => {
  const initial = resetScoreboard()

  it('soma ponto sem fechar o game', () => {
    const s = addPoint(initial, 0)
    expect(s.points).toEqual([1, 0])
    expect(s.games).toEqual([0, 0])
  })

  it('fecha o game quando abre 2 pontos de diferença a partir de 40', () => {
    let s = initial
    for (let i = 0; i < 4; i++) s = addPoint(s, 0)
    expect(s.points).toEqual([0, 0])
    expect(s.games).toEqual([1, 0])
    expect(s.server).toBe(1) // o saque trocou de lado
  })

  it('em 40-40 só fecha abrindo 2 pontos (vantagem não fecha sozinha)', () => {
    let s = initial
    for (let i = 0; i < 3; i++) { s = addPoint(s, 0); s = addPoint(s, 1) }
    s = addPoint(s, 0) // vantagem pro lado 0
    expect(s.games).toEqual([0, 0])
    s = addPoint(s, 0) // 2 de vantagem: fecha
    expect(s.games).toEqual([1, 0])
  })

  it('fecha o set ao abrir 2 games de diferença com pelo menos 6', () => {
    const almostSet: ScoreboardState = { points: [0, 0], games: [5, 0], sets: [0, 0], server: 0 }
    let s = almostSet
    for (let i = 0; i < 4; i++) s = addPoint(s, 0) // fecha o 6º game
    expect(s.games).toEqual([0, 0])
    expect(s.sets).toEqual([1, 0])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/ferramentas/scoreboard.test.ts`
Expected: FAIL — `Cannot find module './scoreboard'`.

- [ ] **Step 3: Implementar**

```ts
// lib/ferramentas/scoreboard.ts
// Contador de partida ao vivo (ponto → game → set, regra de vantagem padrão).
// Diferente de lib/torneios/matchScore.ts: aquele valida um placar FINAL já
// fechado pra classificação de torneio; isto aqui é um contador ponto a
// ponto, sem torneio nem partida registrada por trás — são problemas
// diferentes, de propósito não compartilham código.

export interface ScoreboardState {
  points: [number, number]
  games: [number, number]
  sets: [number, number]
  server: 0 | 1
}

const POINT_LABELS = ['0', '15', '30', '40'] as const

/** Rótulo do placar de UM lado, dado o próprio ponto e o do adversário. */
export function pointLabel(mine: number, theirs: number): string {
  if (mine >= 3 && theirs >= 3) {
    return mine > theirs ? 'Van' : '40'
  }
  return POINT_LABELS[Math.min(mine, 3)]
}

function gameWonBy(points: [number, number]): 0 | 1 | null {
  const [a, b] = points
  if (a < 4 && b < 4) return null
  if (a - b >= 2) return 0
  if (b - a >= 2) return 1
  return null
}

function setWonBy(games: [number, number]): 0 | 1 | null {
  const [a, b] = games
  if (a < 6 && b < 6) return null
  if (a - b >= 2) return 0
  if (b - a >= 2) return 1
  return null
}

export function resetScoreboard(): ScoreboardState {
  return { points: [0, 0], games: [0, 0], sets: [0, 0], server: 0 }
}

export function addPoint(state: ScoreboardState, side: 0 | 1): ScoreboardState {
  const points: [number, number] =
    side === 0 ? [state.points[0] + 1, state.points[1]] : [state.points[0], state.points[1] + 1]

  const gameWinner = gameWonBy(points)
  if (gameWinner === null) {
    return { ...state, points }
  }

  const games: [number, number] =
    gameWinner === 0 ? [state.games[0] + 1, state.games[1]] : [state.games[0], state.games[1] + 1]
  const nextServer: 0 | 1 = state.server === 0 ? 1 : 0

  const setWinner = setWonBy(games)
  if (setWinner === null) {
    return { points: [0, 0], games, sets: state.sets, server: nextServer }
  }

  const sets: [number, number] =
    setWinner === 0 ? [state.sets[0] + 1, state.sets[1]] : [state.sets[0], state.sets[1] + 1]
  return { points: [0, 0], games: [0, 0], sets, server: nextServer }
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/ferramentas/scoreboard.test.ts`
Expected: PASS — 7 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/ferramentas/scoreboard.ts lib/ferramentas/scoreboard.test.ts
git commit -m "feat: logica pura do placar eletronico"
```

---

### Task 2: Lógica pura do sorteio de duplas

**Files:**
- Create: `lib/ferramentas/pairDraw.ts`
- Test: `lib/ferramentas/pairDraw.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/ferramentas/pairDraw.test.ts
import { describe, it, expect } from 'vitest'
import { shuffleIntoPairs } from './pairDraw'

describe('shuffleIntoPairs', () => {
  it('sem ninguém, devolve lista vazia e sem sobra', () => {
    expect(shuffleIntoPairs([])).toEqual({ pairs: [], leftOver: null })
  })

  it('com número par, forma todas as duplas sem sobra', () => {
    const { pairs, leftOver } = shuffleIntoPairs(['Ana', 'Beto', 'Carla', 'Dudu'])
    expect(pairs).toHaveLength(2)
    expect(leftOver).toBeNull()
  })

  it('com número ímpar, uma pessoa fica de fora', () => {
    const { pairs, leftOver } = shuffleIntoPairs(['Ana', 'Beto', 'Carla'])
    expect(pairs).toHaveLength(1)
    expect(leftOver).not.toBeNull()
  })

  it('todo nome aparece exatamente uma vez, em dupla ou de fora', () => {
    const names = ['Ana', 'Beto', 'Carla', 'Dudu', 'Elis']
    const { pairs, leftOver } = shuffleIntoPairs(names)
    const seen = [...pairs.flat(), ...(leftOver ? [leftOver] : [])]
    expect(seen.sort()).toEqual([...names].sort())
  })

  it('com um gerador de número fixo, o resultado é determinístico', () => {
    // random() sempre 0 → o Fisher-Yates não troca nenhum par de posição,
    // então o resultado é a ordem original.
    const fixedRandom = () => 0
    const { pairs } = shuffleIntoPairs(['Ana', 'Beto', 'Carla', 'Dudu'], fixedRandom)
    expect(pairs).toEqual([['Ana', 'Beto'], ['Carla', 'Dudu']])
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/ferramentas/pairDraw.test.ts`
Expected: FAIL — `Cannot find module './pairDraw'`.

- [ ] **Step 3: Implementar**

```ts
// lib/ferramentas/pairDraw.ts
// Sorteio informal de duplas pra quem chegou pra jogar. Sem regra de gênero
// nem de nível — isso é o sorteio SÉRIO de torneio
// (lib/torneios/schedule/), de propósito mais simples que aquele.

export interface PairDrawResult {
  pairs: [string, string][]
  leftOver: string | null
}

/**
 * `random` é injetável pra dar determinismo no teste (o default é
 * `Math.random`, usado de verdade na ferramenta).
 */
export function shuffleIntoPairs(
  names: string[],
  random: () => number = Math.random,
): PairDrawResult {
  const shuffled = [...names]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  const pairs: [string, string][] = []
  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    pairs.push([shuffled[i], shuffled[i + 1]])
  }
  const leftOver = shuffled.length % 2 === 1 ? shuffled[shuffled.length - 1] : null

  return { pairs, leftOver }
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/ferramentas/pairDraw.test.ts`
Expected: PASS — 5 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/ferramentas/pairDraw.ts lib/ferramentas/pairDraw.test.ts
git commit -m "feat: logica pura do sorteio de duplas"
```

---

### Task 3: Lógica pura do cronômetro

**Files:**
- Create: `lib/ferramentas/timer.ts`
- Test: `lib/ferramentas/timer.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
// lib/ferramentas/timer.test.ts
import { describe, it, expect } from 'vitest'
import { formatElapsed, isRotationMark } from './timer'

describe('formatElapsed', () => {
  it('formata zero como 00:00', () => {
    expect(formatElapsed(0)).toBe('00:00')
  })

  it('formata segundos e minutos com zero à esquerda', () => {
    expect(formatElapsed(65)).toBe('01:05')
  })

  it('passa de 59 minutos sem travar (cronômetro não tem hora)', () => {
    expect(formatElapsed(3661)).toBe('61:01')
  })
})

describe('isRotationMark', () => {
  it('é falso em segundo zero', () => {
    expect(isRotationMark(0, 20)).toBe(false)
  })

  it('é verdadeiro exatamente no múltiplo do intervalo em minutos', () => {
    expect(isRotationMark(20 * 60, 20)).toBe(true)
    expect(isRotationMark(40 * 60, 20)).toBe(true)
  })

  it('é falso fora do múltiplo', () => {
    expect(isRotationMark(19 * 60, 20)).toBe(false)
  })

  it('é falso com intervalo zero ou negativo (configuração inválida)', () => {
    expect(isRotationMark(60, 0)).toBe(false)
    expect(isRotationMark(60, -5)).toBe(false)
  })
})
```

- [ ] **Step 2: Rodar e confirmar que falha**

Run: `npm run test:run -- lib/ferramentas/timer.test.ts`
Expected: FAIL — `Cannot find module './timer'`.

- [ ] **Step 3: Implementar**

```ts
// lib/ferramentas/timer.ts
// Formatação e marca de rodízio do cronômetro de quadra. O "tick" em si
// (setInterval) e a vibração ficam na página — não são lógica pura.

export function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function isRotationMark(totalSeconds: number, intervalMinutes: number): boolean {
  if (intervalMinutes <= 0) return false
  return totalSeconds > 0 && totalSeconds % (intervalMinutes * 60) === 0
}
```

- [ ] **Step 4: Rodar e confirmar que passa**

Run: `npm run test:run -- lib/ferramentas/timer.test.ts`
Expected: PASS — 6 testes.

- [ ] **Step 5: Commit**

```bash
git add lib/ferramentas/timer.ts lib/ferramentas/timer.test.ts
git commit -m "feat: logica pura do cronometro de quadra"
```

---

### Task 4: Hub `/ferramentas`

**Files:**
- Create: `app/(dashboard)/ferramentas/page.tsx`
- Create: `app/(dashboard)/ferramentas/loading.tsx`

- [ ] **Step 1: Criar o `loading.tsx`**

```tsx
// app/(dashboard)/ferramentas/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="dashboard" />
}
```

- [ ] **Step 2: Criar a página**

```tsx
// app/(dashboard)/ferramentas/page.tsx
import Link from 'next/link'
import { ChevronRight, Gauge, Coins, Users, Timer } from 'lucide-react'

const TOOLS = [
  {
    href: '/ferramentas/placar',
    icon: Gauge,
    title: 'Placar eletrônico',
    description: 'Beach tennis, tênis ou padel — contagem ao vivo.',
  },
  {
    href: '/ferramentas/cara-ou-coroa',
    icon: Coins,
    title: 'Cara ou coroa',
    description: 'Quem começa? Deixa a moeda decidir.',
  },
  {
    href: '/ferramentas/sorteio-duplas',
    icon: Users,
    title: 'Sorteio de duplas',
    description: 'Quem chegou? Monta as duplas sem favoritismo.',
  },
  {
    href: '/ferramentas/cronometro',
    icon: Timer,
    title: 'Cronômetro de quadra',
    description: 'Tempo de jogo e aviso de rodízio.',
  },
] as const

export default function FerramentasPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Ferramentas</h1>
        <p className="mt-1 text-sm text-slate-400">Funciona mesmo sem aula marcada.</p>
      </div>
      <div className="space-y-2">
        {TOOLS.map((tool) => (
          <Link
            key={tool.href}
            href={tool.href}
            className="flex items-center gap-3 bg-surface-card border border-surface-border rounded-xl p-4 transition-colors hover:border-brand-500/40"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400">
              <tool.icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">{tool.title}</p>
              <p className="text-xs text-slate-400">{tool.description}</p>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
          </Link>
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/ferramentas/page.tsx" "app/(dashboard)/ferramentas/loading.tsx"
git commit -m "feat: hub das ferramentas avulsas"
```

---

### Task 5: Página do placar eletrônico

**Files:**
- Create: `app/(dashboard)/ferramentas/placar/page.tsx`
- Create: `app/(dashboard)/ferramentas/placar/loading.tsx`

- [ ] **Step 1: Criar o `loading.tsx`**

```tsx
// app/(dashboard)/ferramentas/placar/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="dashboard" />
}
```

- [ ] **Step 2: Criar a página**

```tsx
// app/(dashboard)/ferramentas/placar/page.tsx
'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, RotateCcw, Undo2 } from 'lucide-react'
import { addPoint, pointLabel, resetScoreboard, type ScoreboardState } from '@/lib/ferramentas/scoreboard'

export default function PlacarPage() {
  const [state, setState] = useState<ScoreboardState>(resetScoreboard())
  const [history, setHistory] = useState<ScoreboardState[]>([])

  function score(side: 0 | 1) {
    setHistory((h) => [...h, state])
    setState((s) => addPoint(s, side))
  }

  function undo() {
    setHistory((h) => {
      if (h.length === 0) return h
      setState(h[h.length - 1])
      return h.slice(0, -1)
    })
  }

  function reset() {
    setState(resetScoreboard())
    setHistory([])
  }

  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>

      {([0, 1] as const).map((side) => (
        <button
          key={side}
          onClick={() => score(side)}
          className="flex w-full items-center justify-between rounded-2xl border border-surface-border bg-surface-card p-6 text-left transition-transform active:scale-[0.99]"
        >
          <div className="flex items-center gap-2">
            {state.server === side && <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-brand-400" />}
            <span className="text-lg font-semibold text-white">{side === 0 ? 'Dupla A' : 'Dupla B'}</span>
          </div>
          <div className="flex items-baseline gap-4">
            <span className="text-sm tabular-nums text-slate-400">
              {state.sets[side]} sets · {state.games[side]} games
            </span>
            <span className="text-4xl font-extrabold tabular-nums text-white">
              {pointLabel(state.points[side], state.points[side === 0 ? 1 : 0])}
            </span>
          </div>
        </button>
      ))}

      <p className="text-center text-xs text-slate-500">Toque no lado que marcou o ponto.</p>

      <div className="flex justify-center gap-3">
        <button
          onClick={undo}
          disabled={history.length === 0}
          className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-white/[0.03] px-4 py-2 text-sm text-slate-300 disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4" /> Desfazer
        </button>
        <button
          onClick={reset}
          className="flex items-center gap-1.5 rounded-lg border border-surface-border bg-white/[0.03] px-4 py-2 text-sm text-slate-300"
        >
          <RotateCcw className="h-4 w-4" /> Zerar
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/ferramentas/placar/page.tsx" "app/(dashboard)/ferramentas/placar/loading.tsx"
git commit -m "feat: pagina do placar eletronico"
```

---

### Task 6: Página de cara ou coroa

**Files:**
- Create: `app/(dashboard)/ferramentas/cara-ou-coroa/page.tsx`
- Create: `app/(dashboard)/ferramentas/cara-ou-coroa/loading.tsx`

- [ ] **Step 1: Criar o `loading.tsx`**

```tsx
// app/(dashboard)/ferramentas/cara-ou-coroa/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="dashboard" />
}
```

- [ ] **Step 2: Criar a página**

```tsx
// app/(dashboard)/ferramentas/cara-ou-coroa/page.tsx
'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'

export default function CaraOuCoroaPage() {
  const [result, setResult] = useState<'cara' | 'coroa' | null>(null)
  const [flipping, setFlipping] = useState(false)

  function flip() {
    setFlipping(true)
    setResult(null)
    window.setTimeout(() => {
      setResult(Math.random() < 0.5 ? 'cara' : 'coroa')
      setFlipping(false)
    }, 500)
  }

  return (
    <div className="space-y-6">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div className="flex flex-col items-center gap-6 py-10">
        <div
          className={`flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-2xl font-extrabold text-white shadow-lg transition-transform duration-500 ${flipping ? 'animate-spin' : ''}`}
        >
          {result ? (result === 'cara' ? 'Cara' : 'Coroa') : '?'}
        </div>
        <button
          onClick={flip}
          disabled={flipping}
          className="rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {flipping ? 'Girando...' : 'Jogar'}
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/ferramentas/cara-ou-coroa/page.tsx" "app/(dashboard)/ferramentas/cara-ou-coroa/loading.tsx"
git commit -m "feat: pagina de cara ou coroa"
```

---

### Task 7: Página de sorteio de duplas

**Files:**
- Create: `app/(dashboard)/ferramentas/sorteio-duplas/page.tsx`
- Create: `app/(dashboard)/ferramentas/sorteio-duplas/loading.tsx`

- [ ] **Step 1: Criar o `loading.tsx`**

```tsx
// app/(dashboard)/ferramentas/sorteio-duplas/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="dashboard" />
}
```

- [ ] **Step 2: Criar a página**

```tsx
// app/(dashboard)/ferramentas/sorteio-duplas/page.tsx
'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { shuffleIntoPairs, type PairDrawResult } from '@/lib/ferramentas/pairDraw'

export default function SorteioDuplasPage() {
  const [namesText, setNamesText] = useState('')
  const [result, setResult] = useState<PairDrawResult | null>(null)

  function draw() {
    const names = namesText.split('\n').map((n) => n.trim()).filter(Boolean)
    if (names.length < 2) return
    setResult(shuffleIntoPairs(names))
  }

  return (
    <div className="space-y-4">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div>
        <label className="mb-1 block text-sm text-slate-400">Quem chegou? (um nome por linha)</label>
        <textarea
          value={namesText}
          onChange={(e) => setNamesText(e.target.value)}
          rows={6}
          className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-500"
          placeholder={'Ana\nBeto\nCarla\nDudu'}
        />
      </div>
      <button
        onClick={draw}
        className="w-full rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-4 py-2.5 text-sm font-semibold text-white"
      >
        Sortear duplas
      </button>
      {result && (
        <div className="space-y-2">
          {result.pairs.map((pair, i) => (
            <div key={i} className="rounded-xl border border-surface-border bg-surface-card p-3 text-sm text-white">
              {pair[0]} <span className="text-slate-500">×</span> {pair[1]}
            </div>
          ))}
          {result.leftOver && (
            <p className="text-xs text-slate-400">Ficou de fora: {result.leftOver}</p>
          )}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/ferramentas/sorteio-duplas/page.tsx" "app/(dashboard)/ferramentas/sorteio-duplas/loading.tsx"
git commit -m "feat: pagina de sorteio de duplas"
```

---

### Task 8: Página do cronômetro de quadra

**Files:**
- Create: `app/(dashboard)/ferramentas/cronometro/page.tsx`
- Create: `app/(dashboard)/ferramentas/cronometro/loading.tsx`

- [ ] **Step 1: Criar o `loading.tsx`**

```tsx
// app/(dashboard)/ferramentas/cronometro/loading.tsx
import { PageLoading } from '@/components/ui/PageLoading'

export default function Loading() {
  return <PageLoading variant="dashboard" />
}
```

- [ ] **Step 2: Criar a página**

```tsx
// app/(dashboard)/ferramentas/cronometro/page.tsx
'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { formatElapsed, isRotationMark } from '@/lib/ferramentas/timer'

export default function CronometroPage() {
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [intervalMinutes, setIntervalMinutes] = useState(20)
  const lastMarkRef = useRef(0)

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      setSeconds((s) => {
        const next = s + 1
        if (isRotationMark(next, intervalMinutes) && lastMarkRef.current !== next) {
          lastMarkRef.current = next
          navigator.vibrate?.(400)
        }
        return next
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [running, intervalMinutes])

  return (
    <div className="space-y-6">
      <Link href="/ferramentas" className="flex items-center gap-1 text-sm text-slate-400 hover:text-white">
        <ChevronLeft className="h-4 w-4" /> Ferramentas
      </Link>
      <div className="flex flex-col items-center gap-6 py-6">
        <p className="text-5xl font-extrabold tabular-nums text-white">{formatElapsed(seconds)}</p>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-400">Aviso de rodízio a cada</label>
          <input
            type="number"
            min={1}
            value={intervalMinutes}
            onChange={(e) => setIntervalMinutes(Number(e.target.value) || 1)}
            className="w-16 rounded-lg border border-surface-border bg-surface px-2 py-1 text-center text-sm text-white"
          />
          <span className="text-sm text-slate-400">min</span>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setRunning((r) => !r)}
            className="rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-6 py-3 text-sm font-semibold text-white"
          >
            {running ? 'Pausar' : 'Iniciar'}
          </button>
          <button
            onClick={() => { setRunning(false); setSeconds(0); lastMarkRef.current = 0 }}
            className="rounded-lg border border-surface-border bg-white/[0.03] px-6 py-3 text-sm text-slate-300"
          >
            Zerar
          </button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/ferramentas/cronometro/page.tsx" "app/(dashboard)/ferramentas/cronometro/loading.tsx"
git commit -m "feat: pagina do cronometro de quadra"
```

---

### Task 9: Link em `/perfil`

**Files:**
- Modify: `app/(dashboard)/perfil/page.tsx`

- [ ] **Step 1: Importar o ícone**

No topo do arquivo, junto dos outros imports, acrescente:

```ts
import { ChevronRight } from 'lucide-react'
```

- [ ] **Step 2: Adicionar a seção**

Troque:

```tsx
      {/* Agenda externa */}
      <section>
        <SectionHeader title="Agenda externa" />
```

por:

```tsx
      {/* Ferramentas */}
      <section>
        <SectionHeader title="Ferramentas" />
        <Link
          href="/ferramentas"
          className="flex items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-card p-4 transition-colors hover:border-brand-500/40"
        >
          <div>
            <p className="text-sm font-semibold text-white">Placar, sorteio de duplas e mais</p>
            <p className="mt-0.5 text-xs text-slate-400">Funciona mesmo sem aula marcada.</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-slate-500" />
        </Link>
      </section>

      {/* Agenda externa */}
      <section>
        <SectionHeader title="Agenda externa" />
```

(`Link` já está importado no topo do arquivo — não precisa adicionar de novo.)

- [ ] **Step 3: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro novo.

- [ ] **Step 4: Commit**

```bash
git add "app/(dashboard)/perfil/page.tsx"
git commit -m "feat: link para as ferramentas avulsas no perfil"
```

---

### Task 10: Build completo e verificação manual

**Files:** nenhum (só verificação)

- [ ] **Step 1: Build de produção**

Run: `npm run build`
Expected: `Compiled successfully`.

- [ ] **Step 2: Rodar a suíte toda uma vez**

Run: `npm run test:run`
Expected: todos os testes passam, incluindo os 18 novos deste plano (7 do placar, 5 do
sorteio de duplas, 6 do cronômetro).

- [ ] **Step 3: Verificação manual no dev server**

Run: `npm run dev`

- Logar com uma conta **sem academia vinculada** (conta livre/atleta) e abrir `/perfil` →
  "Ferramentas" → confirmar que as 4 ferramentas abrem e funcionam, mesmo sem nenhum
  vínculo de aluno.
- No **placar eletrônico**: tocar pontos até fechar um game (confirma troca de saque),
  seguir até fechar um set, testar "Desfazer" e "Zerar".
- No **cara ou coroa**: jogar algumas vezes, confirmar que o resultado varia.
- No **sorteio de duplas**: colar uma lista ímpar de nomes, confirmar que 1 pessoa fica
  de fora e nenhum nome se repete ou desaparece.
- No **cronômetro**: iniciar, confirmar que o tempo passa, mudar o intervalo de aviso
  pra 1 min e aguardar — em celular de verdade, a vibração dispara no minuto cheio.
- Redimensionar pra 320px (piso de responsividade do projeto) e confirmar que nenhuma
  tela estoura.

- [ ] **Step 4: Parar o dev server**

Run: `Ctrl+C` no terminal onde o `npm run dev` está rodando.

---

## Depois de terminar

Mesma branch `claude/foto-fundo-login`, compartilhada com os outros 3 projetos. Sem PR
separado.
