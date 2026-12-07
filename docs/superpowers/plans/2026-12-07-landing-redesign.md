# Landing — redesign visual e reposicionamento — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reconstruir o tratamento visual e o argumento da landing para o dono de arena que já paga por um sistema, pondo Liga, torneios e pontuação no centro e trocando o visual chapado por relevo de luz modelada.

**Architecture:** A página continua Server Component em `app/page.tsx`. Cada superfície nova do app vira um componente próprio em `app/_landing/` com seu módulo CSS ao lado, que é o padrão já usado por `LiveDemo`. Os números que a página exibe passam a ser **importados** das fontes de verdade (`lib/liga/*`, `lib/utils/creditRules.ts`, `lib/billing/platformPlan.ts`) através de um módulo puro e testado, em vez de digitados. Os tokens de profundidade vivem no `.page` de `app/landing.module.css`; como custom properties herdam pelo DOM, os módulos CSS dos componentes filhos leem os mesmos `var(--lift-2)` sem duplicar nada.

**Tech Stack:** Next.js 14 App Router · TypeScript · CSS Modules (a landing não usa Tailwind) · Vitest · Playwright

**Spec:** [docs/superpowers/specs/2026-12-07-landing-redesign-design.md](../specs/2026-12-07-landing-redesign-design.md)

## Global Constraints

- Piso de **320px**. Todo grid com colunas responsivas declara a coluna do celular.
- `prefers-reduced-motion: reduce` respeitado: nenhuma animação é necessária para entender o conteúdo.
- **Sem dependência nova.** Sem WebGL, sem Three.js, sem biblioteca de animação.
- **Nenhum número de tração** na página (hoje são 1 arena e 50 alunos). Sem "X academias", "Y alunos", "Z reservas".
- O bloco de integração é **só do Wellhub**. TotalPass continua citado onde já é citado, nunca como placa simétrica.
- **Nada é mergeado com placeholder de logo visível.**
- Nenhum rótulo de botão termina em `→`. Nenhum rótulo de seção em CAIXA ALTA espaçada.
- **Nenhum travessão (`—`) em texto que vai para a tela.** Pedido do dono do produto durante a execução; vale para toda copy, inclusive a que as tarefas 4 a 7 escrevem. Comentário de código pode usar. Barrado por `app/_landing/landingCopy.test.ts`.
- O preço sai de `PLATFORM_PLAN`, nunca digitado. (Já feito no commit `004e617`.)
- Tokens de profundidade ficam **locais da landing**: `app/landing.module.css`, nunca `app/globals.css` nem `tailwind.config.ts`.
- Só `app/page.tsx`, `app/landing.module.css` e `app/_landing/**` mudam, mais os arquivos novos em `lib/landing/`.

## Review Focus

Modos de falha que a spec implica e que nenhum teste de tarefa exerceria sozinho. Cada linha tem o teste apontado na tarefa que é dona do código.

1. **O bloco 3D estourando a viewport em 320px.** `transform: rotateY()` desenha fora da caixa de layout: o elemento mede certo e pinta errado, e o `overflow-x: clip` do `body` esconde o estouro sem barra de rolagem — o defeito 4 do CLAUDE.md. Teste na Tarefa 5.
2. **O bloco 3D sob `prefers-reduced-motion`.** Se o check-in só existe como animação, quem desliga movimento vê duas placas sem sentido. Teste na Tarefa 5.
3. **Foco de teclado sumindo nos botões restilizados.** Trocar sombra e fundo de `.btn` é onde o anel de foco se perde. Teste na Tarefa 2.
4. **Contraste do texto do hero sobre a foto.** `hero.jpg` é céu claro no topo; texto areia sobre ele cai abaixo de AA. Teste na Tarefa 3.
5. **Peso da imagem no 4G da quadra.** `hero.jpg` tem 1600×1067; servida crua, é o maior item da página para o público que abre o link na arena. Teste na Tarefa 3.

---

### Task 1: Fonte de dados da landing

A spec aceita, em §Risco conhecido, que os números da Liga sejam **cópia** dos defaults. Esta tarefa remove esse risco em vez de aceitá-lo: importar `DEFAULT_LIGA_WEIGHTS` entrega exatamente "o sistema de fábrica", que é o que a spec quer dizer, e nunca envelhece.

**Files:**
- Create: `lib/landing/showcase.ts`
- Test: `lib/landing/showcase.test.ts`

**Interfaces:**
- Consumes: `DEFAULT_LIGA_WEIGHTS` de `lib/liga/points.ts`; `DIVISION_ORDER`, `Division` de `lib/liga/divisions.ts`; `MEDALS` de `lib/liga/medals.ts`; `CANCELLATION_WINDOW_HOURS`, `BOOKING_GRACE_MINUTES` de `lib/utils/creditRules.ts`; `AUTO_ENTRY_CUTOFF_HOURS` de `lib/aulas/waitlistPromotion.ts`.
- Produces:
  - `interface LigaPointRow { label: string; points: number }`
  - `ligaPointRows(): LigaPointRow[]` — presença, semana seguida, inscrição em torneio, vitória em torneio, nessa ordem, com os pesos de `DEFAULT_LIGA_WEIGHTS`.
  - `ligaDivisions(): { key: Division; label: string }[]` — na ordem de `DIVISION_ORDER`, rótulo capitalizado em pt-BR.
  - `showcaseMedalLabels(count: number): string[]` — os `label` dos primeiros `count` de `MEDALS`.
  - `classRuleHighlights(): { label: string; value: string }[]` — janela de cancelamento (de `CANCELLATION_WINDOW_HOURS`) e corte da fila de espera (de `AUTO_ENTRY_CUTOFF_HOURS`).

- [ ] **Step 1: Write the failing test**

```ts
// lib/landing/showcase.test.ts
import { describe, it, expect } from 'vitest'
import { ligaPointRows, ligaDivisions, showcaseMedalLabels, classRuleHighlights } from './showcase'
import { DEFAULT_LIGA_WEIGHTS } from '@/lib/liga/points'
import { DIVISION_ORDER } from '@/lib/liga/divisions'
import { MEDALS } from '@/lib/liga/medals'
import { CANCELLATION_WINDOW_HOURS } from '@/lib/utils/creditRules'
import { AUTO_ENTRY_CUTOFF_HOURS } from '@/lib/aulas/waitlistPromotion'

describe('showcase da landing', () => {
  it('os pontos vêm dos pesos de fábrica, não de número digitado', () => {
    expect(ligaPointRows().map((r) => r.points)).toEqual([
      DEFAULT_LIGA_WEIGHTS.attendance,
      DEFAULT_LIGA_WEIGHTS.streakWeek,
      DEFAULT_LIGA_WEIGHTS.tournamentEntry,
      DEFAULT_LIGA_WEIGHTS.tournamentWin,
    ])
  })

  it('as divisões saem na ordem real da escada', () => {
    expect(ligaDivisions().map((d) => d.key)).toEqual(DIVISION_ORDER)
  })

  it('as medalhas mostradas existem no catálogo', () => {
    const labels = MEDALS.map((m) => m.label)
    for (const shown of showcaseMedalLabels(3)) expect(labels).toContain(shown)
  })

  it('as regras de aula citam as constantes reais', () => {
    const texto = classRuleHighlights().map((h) => h.value).join(' ')
    expect(texto).toContain(String(CANCELLATION_WINDOW_HOURS))
    expect(texto).toContain(String(AUTO_ENTRY_CUTOFF_HOURS))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/landing/showcase.test.ts`
Expected: FAIL — `Cannot find module './showcase'`

- [ ] **Step 3: Implement `lib/landing/showcase.ts`**

Funções puras, sem React e sem acesso a banco. Nada de valor literal onde existe constante importável.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/landing/showcase.test.ts`
Expected: PASS (4 testes)

- [ ] **Step 5: Commit**

```bash
git add lib/landing/showcase.ts lib/landing/showcase.test.ts
git commit -m "feat: fonte unica dos numeros que a landing exibe"
```

---

### Task 2: Sistema de profundidade e botões

**Files:**
- Modify: `app/landing.module.css` (bloco `.page` e seção `/* ===== Buttons ===== */`)
- Modify: `app/page.tsx` (rótulos de botão)
- Create: `app/_landing/landingCopy.test.ts`

**Interfaces:**
- Produces: as custom properties abaixo no `.page`, herdadas por todo módulo CSS filho — `--pit`, `--plate`, `--plate-hi`, `--lift-1`, `--lift-2`, `--lift-3`, `--well`, `--r-1` (10px), `--r-2` (18px), `--r-3` (28px). As tarefas 3 a 7 consomem só por `var(...)`.

- [ ] **Step 1: Write the failing test**

Guarda de regressão no estilo de `lib/utils/gridBaseColumns.test.ts`: lê os arquivos e barra o que a spec decidiu cortar.

```ts
// app/_landing/landingCopy.test.ts
// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const page = readFileSync('app/page.tsx', 'utf8')

describe('decisões de tratamento da landing', () => {
  it('nenhum rótulo de botão termina em seta', () => {
    expect(page).not.toMatch(/→\s*</)
  })

  it('a página não confronta mais o caderninho nem o grupo de WhatsApp', () => {
    expect(page.toLowerCase()).not.toContain('caderninho')
    expect(page).not.toMatch(/grupo de\s*\{?'?\s*WhatsApp/i)
  })

  it('os três degraus de elevação existem e são usados', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    for (const token of ['--lift-1', '--lift-2', '--lift-3', '--well']) {
      expect(css).toContain(`${token}:`)
    }
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL nos três — a página tem `→`, tem "caderninho", e o CSS não tem os tokens.

- [ ] **Step 3: Definir os tokens em `app/landing.module.css`**

No bloco `.page`, junto das variáveis que já existem. Cada degrau é **brilho de topo + contato + ambiente**, sempre com a sombra para baixo e um pouco à direita — nunca sombra igual nos quatro lados.

```css
--lift-1: inset 0 1px 0 rgba(255,255,255,.07), 0 2px 4px rgba(3,8,18,.5), 0 8px 20px rgba(3,8,18,.35);
--lift-2: inset 0 1px 0 rgba(255,255,255,.09), 0 2px 4px rgba(3,8,18,.5), 0 18px 40px rgba(3,8,18,.55);
--lift-3: inset 0 1px 0 rgba(255,255,255,.12), 0 2px 6px rgba(3,8,18,.6), 0 40px 80px rgba(2,6,16,.7);
--well:   inset 0 2px 6px rgba(2,6,16,.75), inset 0 -1px 0 rgba(255,255,255,.06);
```

- [ ] **Step 4: Aplicar aos botões e tirar as setas**

`.btnPrimary` e `.btnGhost` passam a usar `--lift-1` e `--r-1`. Mantenha `:focus-visible` com anel visível em ambos (Review Focus 3) — a cor do anel é escolha do implementador desde que passe 3:1 contra o fundo do botão. Em `app/page.tsx`, remova o glifo `→` dos rótulos, preservando as palavras.

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: os testes de seta e de token passam. O de "caderninho" só passa na Tarefa 3 — deixe-o falhando e **não** comite o arquivo de teste ainda.

- [ ] **Step 6: Verificar o foco de teclado**

Run: `npm run dev`, abra `http://localhost:3000`, pressione Tab até cada botão.
Expected: anel visível em `.btnPrimary` e `.btnGhost`, nos dois temas de fundo (hero e seção clara-escura).

- [ ] **Step 7: Criar a bancada de medida**

Create: `tests/scripts/landing-shot.mjs`. Playwright já está instalado
(`require('playwright')`, `chromium.launch({ args: ['--no-sandbox'] })`). Para cada largura de
320, 375, 414 e 1440: rola a página inteira para disparar os `Reveal`, mede
`right > innerWidth` em todo elemento, salva `tests/.artifacts/landing-<largura>.png` e sai
com código 1 listando os culpados.

Nasce aqui, e não no fim, porque todas as tarefas seguintes dependem dela para provar que não
estouraram nada.

- [ ] **Step 8: Rodar a bancada**

Run: `node tests/scripts/landing-shot.mjs`
Expected: zero culpados nas quatro larguras.

- [ ] **Step 9: Commit**

```bash
git add app/landing.module.css app/page.tsx tests/scripts/landing-shot.mjs
git commit -m "feat: degraus de elevacao da landing e botoes sem seta"
```

---

### Task 3: Hero

**Files:**
- Create: `app/_landing/HeroStage.tsx`, `app/_landing/hero-stage.module.css`
- Modify: `app/page.tsx` (bloco `<header className={s.hero}>`)
- Modify: `app/landing.module.css` (remover `.heroBg`, `.heroNoise`, `.eyebrow`, `.pulse`, `.floatEmoji`, `.f1`, `.f2`, `.f3` e os `@keyframes bob1/bob2`)
- Modify: `app/_landing/landingCopy.test.ts` (já criado na Tarefa 2)

**Interfaces:**
- Consumes: `--lift-3`, `--r-3` da Tarefa 2.
- Produces: `<HeroStage />` — sem props. Renderiza a placa do painel da arena com o celular se sobrepondo à aresta inferior-esquerda e dois cartões-satélite cruzando a aresta superior-direita.

**Copy proposta** (a spec deixou a redação ao implementador; esta é a linha de partida, ajustável):
- Título: *"Seu aluno abre o app todo dia. Mesmo sem aula."*
- Subtítulo: *"Grade, cobrança, check-in e torneios num sistema só — com uma Liga que faz o aluno voltar, subir de divisão e trazer os amigos."*

- [ ] **Step 1: Escrever o teste de contraste e peso**

Acrescente ao `app/_landing/landingCopy.test.ts` (Review Focus 4 e 5):

```ts
it('a foto do hero é servida otimizada, não crua', () => {
  // next/image gera srcset e dimensiona; <img src="/landing/hero.jpg"> não.
  expect(page).not.toMatch(/url\(['"]?\/landing\/hero\.jpg/)
})

it('o texto do hero tem camada de escurecimento sobre a foto', () => {
  const css = readFileSync('app/_landing/hero-stage.module.css', 'utf8')
  expect(css).toMatch(/linear-gradient|rgba\(/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL — `hero-stage.module.css` não existe.

- [ ] **Step 3: Implementar `HeroStage`**

A placa é o objeto iluminado: `--lift-3`, `--r-3`, topo em `--plate-hi` descendo para `--plate`. A foto entra por `next/image` com `fill` e `sizes`, atrás da placa, escurecida. O celular que já existe passa a se sobrepor à placa — é a sobreposição que cria camada, não a sombra sozinha.

- [ ] **Step 4: Trocar o hero em `app/page.tsx`**

Fora: o pill `.eyebrow` inteiro, os três `.floatEmoji`, `.heroBg`, `.heroNoise`. `QuadraViva` **fica** e passa a ser a única camada de fundo. Título e subtítulo novos. O `.hl` de gradiente fica só aqui, em uma expressão.

- [ ] **Step 5: Limpar o CSS morto**

Remova de `app/landing.module.css` as regras listadas em **Files**. Confirme com `grep -n "floatEmoji\|heroNoise\|heroBg\|eyebrow" app/page.tsx app/landing.module.css` — esperado: nenhuma saída.

- [ ] **Step 6: Run tests**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts lib/landing/showcase.test.ts`
Expected: PASS em todos, inclusive o de "caderninho" da Tarefa 2.

- [ ] **Step 7: Medir contraste e estouro**

Run: `node tests/scripts/landing-shot.mjs`
Expected: zero culpados. Abra `tests/.artifacts/landing-320.png` e `landing-1440.png` e confirme
que o título continua legível sobre a foto — contraste é leitura humana, a bancada só mede
geometria.

- [ ] **Step 8: Commit**

```bash
git add app/_landing/HeroStage.tsx app/_landing/hero-stage.module.css app/_landing/landingCopy.test.ts app/page.tsx app/landing.module.css
git commit -m "feat: hero da landing com placa do painel e foto real"
```

---

### Task 4: Seção do diferencial (Liga, torneios, pontuação)

Substitui a seção "Problema". A página **não** cresce em número de seções.

**Files:**
- Create: `app/_landing/LigaShowcase.tsx`, `app/_landing/liga-showcase.module.css`
- Modify: `app/page.tsx` (bloco `{/* PROBLEMA */}`)
- Modify: `app/landing.module.css` (remover `.problemGrid`, `.problemCard`)

**Interfaces:**
- Consumes: `ligaPointRows`, `ligaDivisions`, `showcaseMedalLabels` da Tarefa 1; `--lift-2`, `--well`, `--r-2` da Tarefa 2.
- Produces: `<LigaShowcase />` — sem props.

- [ ] **Step 1: Write the failing test**

```ts
// em app/_landing/landingCopy.test.ts
it('a seção de problema deu lugar ao diferencial', () => {
  expect(page).not.toContain('problemCard')
  expect(page).toContain('LigaShowcase')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL — `problemCard` ainda está na página.

- [ ] **Step 3: Implementar `LigaShowcase`**

Três peças numa placa: a escada de divisões (`ligaDivisions`), a tabela de pontos (`ligaPointRows`) e as medalhas (`showcaseMedalLabels(3)`). A chave de torneio entra aqui como peça, **não** como seção própria. Os nichos de ícone usam `--well` — é o único recesso da página.

- [ ] **Step 4: Trocar a seção em `app/page.tsx`** e remover as regras `.problemGrid` / `.problemCard`.

- [ ] **Step 5: Run tests**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add app/_landing/LigaShowcase.tsx app/_landing/liga-showcase.module.css app/_landing/landingCopy.test.ts app/page.tsx app/landing.module.css
git commit -m "feat: secao do diferencial com Liga, torneios e pontuacao"
```

---

### Task 5: Bloco de integração Wellhub em 3D

**Files:**
- Create: `app/_landing/WellhubStage.tsx`, `app/_landing/wellhub-stage.module.css`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `--lift-2`, `--lift-3`, `--r-2` da Tarefa 2.
- Produces: `<WellhubStage />` — sem props.

- [ ] **Step 1: Write the failing test**

```ts
// em app/_landing/landingCopy.test.ts
import { readFileSync as rf } from 'node:fs'

it('o 3D desliga em celular e sob movimento reduzido', () => {
  const css = rf('app/_landing/wellhub-stage.module.css', 'utf8')
  expect(css).toContain('prefers-reduced-motion')
  expect(css).toMatch(/@media \(max-width: 6[34]0px\)/)
  // Desligar perspectiva é o que impede o transform de pintar fora da tela em 320px.
  expect(css).toMatch(/perspective:\s*none|transform:\s*none/)
})

it('não promete paridade com o TotalPass no bloco de integração', () => {
  const tsx = rf('app/_landing/WellhubStage.tsx', 'utf8')
  expect(tsx).not.toContain('TotalPass')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL — arquivos não existem.

- [ ] **Step 3: Implementar `WellhubStage`**

Duas placas em `perspective` + `transform-style: preserve-3d` sobre a placa do painel de presença, com o check-in descendo de uma para a outra e cada uma projetando sombra na de baixo. **Sem `backdrop-filter` dentro do contexto 3D** — os dois juntos derrubam Android de entrada. O espaço do logo nasce dimensionado e marcado; a mescla espera o arquivo oficial (constraint global).

O estado em repouso tem de contar a história sozinho: sob movimento reduzido o check-in aparece **já chegado**, não ausente (Review Focus 2).

- [ ] **Step 4: Run tests**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: PASS

- [ ] **Step 5: Medir estouro em 320px com o 3D ligado**

Run: dev server, viewport 320px, medir `getBoundingClientRect().right` de todo descendente do bloco.
Expected: nenhum maior que 320. Este é o Review Focus 1 e o defeito que o `overflow-x: clip` esconde — medir, não olhar.

- [ ] **Step 6: Commit**

```bash
git add app/_landing/WellhubStage.tsx app/_landing/wellhub-stage.module.css app/_landing/landingCopy.test.ts app/page.tsx
git commit -m "feat: bloco 3D da integracao Wellhub"
```

---

### Task 6: Recursos, como funciona e demo

**Files:**
- Modify: `app/landing.module.css` (`.feat`, `.featIc`, `.step`, `.stepN`, `.labelUp`, `.khead`, escala tipográfica)
- Modify: `app/page.tsx` (textos dos seis cards de recurso; rótulos de seção; onde o `Reveal` é aplicado)
- Modify: `app/_landing/live-demo.module.css`
- Modify: `app/_landing/StickyCta.tsx`, `app/_landing/WhatsAppChat.tsx` e seus CSS Modules
- Não muda: `app/_landing/Reveal.tsx` — o componente fica; muda só quem o usa

**Interfaces:**
- Consumes: `classRuleHighlights` da Tarefa 1; `--lift-2`, `--well`, `--r-2`.

- [ ] **Step 1: Write the failing test**

```ts
// em app/_landing/landingCopy.test.ts
it('os rótulos de seção não são caixa alta espaçada', () => {
  const css = readFileSync('app/landing.module.css', 'utf8')
  const label = css.slice(css.indexOf('.labelUp'), css.indexOf('.labelUp') + 220)
  expect(label).not.toContain('text-transform: uppercase')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL — `.labelUp` ainda é `uppercase`.

- [ ] **Step 3: Restilizar**

`.labelUp` vira uma linha de quadra em areia + texto em caixa normal; as palavras ficam. `.feat` e `.step` ganham `--lift-2` e `--r-2`; `.featIc` vira nicho com `--well`. A numeração de "Como funciona" **fica**: ali o conteúdo é sequência de verdade.

- [ ] **Step 4: Trocar a copy dos recursos para específica**

Onde hoje se diz abstrato, diga a regra, usando `classRuleHighlights()`. "Cancelou com 5h de antecedência vira crédito" em vez de "sem dor de cabeça com remarcação". Nenhum valor digitado onde há constante.

- [ ] **Step 5: Firmar a tipografia (Decisão 12)**

Modify: `app/landing.module.css`. Mesmas famílias. Escala de display mais firme, `letter-spacing`
negativo nos títulos grandes, e hierarquia por **peso e tamanho** — onde hoje um subtítulo se
distingue só por cor mais apagada, ele passa a se distinguir por tamanho ou peso. Cor volta a ser
acento, não estrutura.

- [ ] **Step 6: Podar o `Reveal` (Decisão 11)**

Modify: `app/page.tsx`. O componente `app/_landing/Reveal.tsx` **não muda** — o que muda é onde
ele é aplicado. Hoje quase toda seção está embrulhada, o que é o default genérico que a página
está deixando: quando tudo entra deslizando, nada entra. Deixe o `Reveal` apenas nos momentos em
que a entrada é parte do argumento (o bloco Wellhub da Tarefa 5 e a tabela da Liga da Tarefa 4);
o resto da página nasce renderizado.

- [ ] **Step 7: Restilizar a bolha e o CTA fixo**

> **Achado na Tarefa 5:** o `StickyCta` ainda renderiza "Criar conta grátis →". A guarda de seta só olha `app/page.tsx`; nesta tarefa, tire a seta daqui **e** estenda o teste de seta para todo `.tsx` de `app/_landing`.

Modify: `app/_landing/StickyCta.tsx` + seu CSS, `app/_landing/WhatsAppChat.tsx` + seu CSS. **Os
dois ficam** — a bolha é canal de lead vivo, cortá-la é decisão comercial, não de acabamento. Só
passam a usar os degraus da Tarefa 2 (`--lift-3` no CTA fixo, que flutua sobre tudo) em vez das
sombras próprias que têm hoje.

- [ ] **Step 8: Run tests**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts lib/landing/showcase.test.ts`
Expected: PASS

- [ ] **Step 9: Medir**

Run: `node tests/scripts/landing-shot.mjs`
Expected: zero culpados.

- [ ] **Step 10: Commit**

```bash
git add app/page.tsx app/landing.module.css app/_landing/
git commit -m "feat: recursos e passos com relevo e regra especifica"
```

---

### Task 7: Aluno vira faixa, preço desancorado, FAQ e faixa de plataforma

> **Adendo do usuário (pedido durante a execução da Tarefa 4):** entra na página o depoimento
> da **Academia Hudson Barros**, **verbatim** (não editar uma palavra do texto dele), como
> faixa de citação imediatamente antes de `#preco`. Faixa, não seção: a contagem de seções
> não cresce. Texto exato: *"O aplicativo ArenaHub salvou meus dias. Muito prático e fácil de
> manusear. Organizou minha agenda de aulas, facilitou os check-ins do Wellhub e TotalPass. O
> controle de presença, os créditos gerados. Tudo de bom. É um aplicativo completo. Recomendo
> demais."* Atribuição: "Academia Hudson Barros". Sem número de tração junto. Teste em
> `landingCopy.test.ts`: a página contém o depoimento e a atribuição.

**Files:**
- Modify: `app/page.tsx` (blocos `#alunos`, `#preco`, `#faq`, `.finalCta`, nav)
- Modify: `app/landing.module.css` (`.split`, `.shot`, `.floatingStat`, `.priceCard`, `.priceAnchor`, `.priceReassure`, `.faqItem`)

**Interfaces:**
- Consumes: `PLATFORM_PLAN` (já importado em `app/page.tsx`); `--lift-3`, `--r-3`.

- [ ] **Step 1: Write the failing test**

```ts
// em app/_landing/landingCopy.test.ts
it('o preço não é mais ancorado no barato', () => {
  expect(page).not.toContain('menos que uma aula avulsa')
  expect(page).not.toContain('PRICE_DAILY')
})

it('a migração é respondida por onboarding assistido, não por importação', () => {
  expect(page).toMatch(/monta a sua arena|montamos a sua arena/i)
  expect(page).not.toMatch(/import(a|ação) (dos|de) (seus )?dados/i)
})

it('a faixa de plataforma não afirma o que o código não prova', () => {
  for (const claim of ['LGPD', 'uptime', 'SLA', 'backup']) {
    expect(page).not.toContain(claim)
  }
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: FAIL — a âncora de preço e o `PRICE_DAILY` ainda existem.

- [ ] **Step 3: Encolher "Para alunos" para faixa**

Deixa de ser seção com foto e números flutuantes; vira faixa curta com link para `/arenas`. Remova o item `#alunos` do menu. Remova `PRICE_DAILY` de `app/page.tsx` — ele existia só para a âncora.

- [ ] **Step 4: Desancorar o preço**

Saem a comparação com aula avulsa, o valor por dia e o tom de "pode entrar que é baratinho". **Ficam** o valor (de `PLATFORM_PLAN`), o 1º mês grátis e a letra miúda do Contrato de Assinatura, que é obrigação.

- [ ] **Step 5: Reescrever a pergunta de migração no FAQ**

A resposta atual está na moldura do caderninho. Troque por onboarding assistido: a gente monta a arena junto com o dono. **Nunca** prometa trazer dados do sistema antigo — não existe importador.

- [ ] **Step 6: Faixa de sinais de plataforma**

Uma faixa, nunca seção. Só o que o repositório prova: multi-tenant, webhook do Wellhub, Mercado Pago, PIX, exportação de dados. Aponta para `LegalFooterLinks`, que já existe, em vez de afirmar conformidade.

- [ ] **Step 7: Run tests**

Run: `npm run test:run -- app/_landing/landingCopy.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add app/page.tsx app/landing.module.css app/_landing/landingCopy.test.ts
git commit -m "feat: faixa do aluno, preco desancorado e FAQ de migracao"
```

---

### Task 8: Validação e antes/depois

**Files:**
- Nenhum arquivo novo. A bancada (`tests/scripts/landing-shot.mjs`) nasceu na Tarefa 2.

- [ ] **Step 1: Rodar a bancada e comparar com o antes**

Run: `node tests/scripts/landing-shot.mjs`
Expected: zero culpados nas quatro larguras. Compare com os "antes" já capturados nesta branch.

- [ ] **Step 2: Suítes do projeto**

Run: `npm run test:run`
Expected: PASS — nenhuma regressão nos 2087 que já passavam.

Run: `npm run test:responsive`
Expected: PASS na bancada de fixtures.

- [ ] **Step 3: Build e lint**

Run: `npm run build && npm run lint`
Expected: build limpo; lint sem warning **novo** (os de `<img>` em `/admin/torneios` são pré-existentes).

- [ ] **Step 4: Commit**

```bash
git add tests/.gitignore 2>/dev/null; git commit --allow-empty -m "chore: validacao final da landing"
```

- [ ] **Step 5: Entregar os antes/depois**

Mande ao autor os PNG de 320px e 1440px, antes e depois, lado a lado.
