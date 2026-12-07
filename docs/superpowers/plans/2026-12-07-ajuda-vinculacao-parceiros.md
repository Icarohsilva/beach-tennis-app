# Ajuda de Vínculo Wellhub/TotalPass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao admin de qualquer academia um jeito de, sozinho, saber o que pedir à Wellhub (e como pedir) e onde gerar a chave da TotalPass — sem depender do Icaro intermediando a conversa com a Wellhub a cada academia nova.

**Architecture:** Mensagem da Wellhub é função pura (`lib/checkin/partnerRequestMessage.ts`), testável sem DOM. UI reaproveita primitives já existentes — `CollapsibleCard` (nasce fechado), `WhatsAppButton` (link wa.me com forma de botão) e `buildWhatsAppShareUrl` (sem destinatário fixo) — nenhum componente novo de UI.

**Tech Stack:** Next.js 14 App Router, TypeScript, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-07-ajuda-vinculacao-parceiros-design.md](../specs/2026-12-07-ajuda-vinculacao-parceiros-design.md)

---

## File Structure

**Create:**
- `lib/checkin/partnerRequestMessage.ts` — `buildWellhubRequestMessage`. Puro.
- `lib/checkin/partnerRequestMessage.test.ts`

**Modify:**
- `app/(admin)/admin/integracoes/page.tsx` — busca e passa `orgName`.
- `app/(admin)/admin/integracoes/IntegracoesClient.tsx` — `WellhubHelpCard` e `TotalpassHelpCard` novos, renderizados abaixo de cada card de conexão.

---

## Task 1: `lib/checkin/partnerRequestMessage.ts` — mensagem de pedido

**Files:**
- Create: `lib/checkin/partnerRequestMessage.ts`
- Test: `lib/checkin/partnerRequestMessage.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// lib/checkin/partnerRequestMessage.test.ts
import { describe, it, expect } from 'vitest'
import { buildWellhubRequestMessage } from './partnerRequestMessage'

describe('buildWellhubRequestMessage', () => {
  it('inclui o nome da academia, a URL do webhook e os 3 campos pedidos', () => {
    const msg = buildWellhubRequestMessage({
      orgName: 'Academia Hudson Barros',
      webhookUrl: 'https://arenahub.website/api/webhooks/wellhub',
    })
    expect(msg).toContain('Academia Hudson Barros')
    expect(msg).toContain('https://arenahub.website/api/webhooks/wellhub')
    expect(msg).toContain('Gym ID')
    expect(msg).toContain('webhook secret')
    expect(msg).toContain('API key')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:run -- lib/checkin/partnerRequestMessage.test.ts`
Expected: FAIL — cannot resolve import.

- [ ] **Step 3: Write the implementation**

```ts
// lib/checkin/partnerRequestMessage.ts
// Mensagem pronta para o admin pedir à Wellhub as credenciais da Access
// Control API, via WhatsApp ou copiada para outro canal. A Wellhub não tem
// API de registro de webhook (confirmado em developers.wellhub.com: quem
// entrega o token é um humano do lado deles) — então o pedido também precisa
// ser humano, feito pelo próprio admin da academia. Pura e testável.
export function buildWellhubRequestMessage(input: { orgName: string; webhookUrl: string }): string {
  return (
    `Olá! Sou da ${input.orgName} e preciso configurar a integração de check-in com a ` +
    `Wellhub (Access Control API). Poderiam me enviar o Gym ID da nossa unidade, o webhook ` +
    `secret e a API key de Access Control? Também preciso que cadastrem esta URL como webhook ` +
    `de check-in: ${input.webhookUrl}. Obrigado!`
  )
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:run -- lib/checkin/partnerRequestMessage.test.ts`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add lib/checkin/partnerRequestMessage.ts lib/checkin/partnerRequestMessage.test.ts
git commit -m "feat(checkin): mensagem pronta para pedir credenciais da Wellhub"
```

---

## Task 2: `page.tsx` — buscar e passar `orgName`

**Files:**
- Modify: `app/(admin)/admin/integracoes/page.tsx`

- [ ] **Step 1: Add the import**

No topo do arquivo, troque:

```ts
import { createAdminClient, getCurrentOrgId } from '@/lib/supabase/server'
```

por:

```ts
import { createAdminClient, getCurrentOrgId, getCurrentOrg } from '@/lib/supabase/server'
```

- [ ] **Step 2: Fetch the org name**

Logo abaixo de:

```ts
  const orgId = await getCurrentOrgId()
```

adicione:

```ts
  const orgName = (await getCurrentOrg())?.name ?? ''
```

- [ ] **Step 3: Pass the prop**

No JSX de retorno, adicione `orgName` ao `<IntegracoesClient ... />`:

```tsx
    <IntegracoesClient
      wellhub={wellhub}
      totalpass={totalpass}
      orgName={orgName}
      pending={pending}
      students={students}
      webhookUrl={webhookUrl}
    />
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: FAIL por enquanto (a prop `orgName` ainda não existe em `IntegracoesClient` — resolve na Task 3).

- [ ] **Step 5: Commit junto com a Task 3** (não comita sozinho — o typecheck só fecha com os dois arquivos).

---

## Task 3: Cards de ajuda em `IntegracoesClient.tsx`

**Files:**
- Modify: `app/(admin)/admin/integracoes/IntegracoesClient.tsx`

- [ ] **Step 1: Add the imports**

No topo do arquivo, troque:

```ts
import { EmptyState } from '@/components/ui/EmptyState'
import { Plug } from 'lucide-react'
import {
  connectIntegration,
  disconnectIntegration,
  resolvePendingCheckin,
} from '@/features/checkin/actions'
import { wellhubMemberName } from '@/lib/checkin/wellhub'
```

por:

```ts
import { EmptyState } from '@/components/ui/EmptyState'
import { CollapsibleCard } from '@/components/ui/CollapsibleCard'
import { WhatsAppButton } from '@/components/ui/WhatsAppButton'
import { Plug, HelpCircle } from 'lucide-react'
import {
  connectIntegration,
  disconnectIntegration,
  resolvePendingCheckin,
} from '@/features/checkin/actions'
import { wellhubMemberName } from '@/lib/checkin/wellhub'
import { buildWellhubRequestMessage } from '@/lib/checkin/partnerRequestMessage'
import { buildWhatsAppShareUrl } from '@/lib/utils/whatsappLink'
```

- [ ] **Step 2: Add `orgName` to `Props` and destructure it**

Troque:

```ts
interface Props {
  wellhub: OrgIntegrationView | null
  totalpass: OrgIntegrationView | null
  pending: PendingCheckin[]
  students: { id: string; full_name: string }[]
  webhookUrl: string
}

export function IntegracoesClient({ wellhub, totalpass, pending, students, webhookUrl }: Props) {
```

por:

```ts
interface Props {
  wellhub: OrgIntegrationView | null
  totalpass: OrgIntegrationView | null
  orgName: string
  pending: PendingCheckin[]
  students: { id: string; full_name: string }[]
  webhookUrl: string
}

export function IntegracoesClient({
  wellhub,
  totalpass,
  orgName,
  pending,
  students,
  webhookUrl,
}: Props) {
```

- [ ] **Step 3: Render the two help cards**

No JSX de retorno, troque:

```tsx
      </Card>

      <TotalpassCard totalpass={totalpass} />

      <Card>
        <h2 className="text-lg font-semibold text-white mb-4">Check-ins pendentes</h2>
```

por:

```tsx
      </Card>

      <WellhubHelpCard orgName={orgName} webhookUrl={webhookUrl} />

      <TotalpassCard totalpass={totalpass} />

      <TotalpassHelpCard />

      <Card>
        <h2 className="text-lg font-semibold text-white mb-4">Check-ins pendentes</h2>
```

- [ ] **Step 4: Add the two new components**

No final do arquivo, depois da função `TotalpassCard` (que termina com `return (<Card>...</Card>)` seguido de `}`), adicione:

```tsx
function WellhubHelpCard({ orgName, webhookUrl }: { orgName: string; webhookUrl: string }) {
  const [copied, setCopied] = useState(false)
  const message = buildWellhubRequestMessage({ orgName, webhookUrl })

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Sem permissão de clipboard (navegador antigo/sem HTTPS) — a tela não quebra.
    }
  }

  return (
    <CollapsibleCard
      title="Como conseguir essas credenciais"
      icon={<HelpCircle className="h-5 w-5" />}
    >
      <p className="text-sm text-slate-300 mb-3">
        O Gym ID, o webhook secret e a API key são entregues pela própria Wellhub ao fechar o
        contrato de Access Control API. Fale com quem te atende lá e peça os três, já pedindo
        também que cadastrem a nossa URL de webhook (mostrada acima) como webhook de check-in.
      </p>
      <div className="flex flex-wrap gap-2">
        <WhatsAppButton href={buildWhatsAppShareUrl(message)}>Pedir pelo WhatsApp</WhatsAppButton>
        <Button type="button" variant="ghost" onClick={handleCopy}>
          {copied ? 'Copiado!' : 'Copiar texto'}
        </Button>
      </div>
    </CollapsibleCard>
  )
}

function TotalpassHelpCard() {
  return (
    <CollapsibleCard
      title="Como conseguir a place_api_key"
      icon={<HelpCircle className="h-5 w-5" />}
    >
      <p className="text-sm text-slate-300">
        Acesse o <strong>Portal de Parceiros da TotalPass</strong> → <strong>Integrações</strong>{' '}
        → <strong>Configurar integrações</strong> → selecione <strong>ArenaHub</strong> →{' '}
        <strong>Gerar place_api_key</strong>. Depois é só colar a chave aqui ao lado.
      </p>
    </CollapsibleCard>
  )
}
```

> `Button` já está importado no topo do arquivo (usado pelo resto da tela) — não precisa de import novo pra ele. `useState` também já está importado (usado por `IntegracoesClient` e `PendingRow`).

- [ ] **Step 5: Typecheck + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: PASS (fecha também o typecheck pendente da Task 2).

- [ ] **Step 6: Commit (Tasks 2 + 3 juntas)**

```bash
git add "app/(admin)/admin/integracoes/page.tsx" "app/(admin)/admin/integracoes/IntegracoesClient.tsx"
git commit -m "feat(checkin): cards de ajuda (Wellhub por WhatsApp, TotalPass por portal) em Integracoes"
```

---

## Task 4: Verificação final

- [ ] **Step 1: Run the full test suite**

Run: `npm run test:run`
Expected: PASS (ignorar as falhas de coleta do Playwright em `.worktrees/`, não relacionadas).

- [ ] **Step 2: Lint + typecheck**

Run: `npm run lint && npx tsc --noEmit`
Expected: PASS (os mesmos 4 erros pré-existentes de `tesseract.js`/`palette.test.ts` continuam, não relacionados).

- [ ] **Step 3: Manual smoke (quando possível)**

Em `/admin/integracoes`: os dois cards de ajuda aparecem fechados, abrem ao clicar, o botão "Pedir pelo WhatsApp" da Wellhub abre o wa.me com a mensagem certa (nome da academia + URL do webhook), e "Copiar texto" muda pra "Copiado!" por 2s.

- [ ] **Step 4: Commit (se houver ajustes do smoke)**

```bash
git add -A
git commit -m "test(checkin): ajustes apos verificacao manual dos cards de ajuda"
```

---

## Self-Review — cobertura do spec

- `CollapsibleCard` reaproveitado, nasce fechado → Task 3.
- Mensagem da Wellhub com nome da academia + URL, testada → Task 1.
- Botão WhatsApp (`buildWhatsAppShareUrl` + `WhatsAppButton`, sem destinatário fixo) → Task 3.
- Botão de copiar como fallback → Task 3.
- TotalPass com passo a passo simples, sem botão de pedido → Task 3.
- `orgName` chegando até a tela → Task 2.
- Fora de escopo (Integration Setup API da Wellhub, e-mail automático) → não incluído, conforme spec.
