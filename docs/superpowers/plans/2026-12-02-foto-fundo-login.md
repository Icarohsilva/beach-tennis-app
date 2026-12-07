# Foto de fundo aleatória no login/cadastro/criar-academia — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** As telas `/login`, `/cadastro` e `/criar-academia` ganham uma foto de ação (beach
tennis/tênis/padel) de fundo, sorteada a cada carregamento da página, com o mesmo degradê
escuro que `app/page.tsx` já usa.

**Architecture:** Um componente client novo e isolado, `AuthPhotoBackground`, que sorteia
uma imagem num array fixo dentro de `useEffect` (nunca durante o render, para não dar
mismatch de hidratação) e se posiciona `fixed inset-0 -z-10` atrás de tudo. Cada uma das
três páginas-alvo só precisa renderizar `<AuthPhotoBackground />` uma vez; nenhuma mudança
no `app/(auth)/layout.tsx` compartilhado (que também serve `recuperar-senha`,
`definir-senha`, `nova-senha`, que ficam de fora).

**Tech Stack:** Next.js 14 App Router, React client component, Tailwind (classe utilitária
+ `style` inline pro `backgroundImage` dinâmico — mesmo padrão já usado em `app/page.tsx`).

**Spec:** [docs/superpowers/specs/2026-12-02-foto-fundo-login-design.md](../specs/2026-12-02-foto-fundo-login-design.md)

---

### Task 1: Garantir as 10 fotos de fundo em `public/auth-backgrounds/`

**Files:**
- Create: `public/auth-backgrounds/01.jpg` … `public/auth-backgrounds/10.jpg`

As 10 fotos já foram pesquisadas, verificadas (licença Pexels — uso comercial livre, sem
atribuição obrigatória) e baixadas durante o planejamento. Esta task existe para deixar o
processo reproduzível e para o commit ficar isolado dos commits de código.

- [ ] **Step 1: Verificar se os arquivos já existem**

Run: `ls public/auth-backgrounds/ 2>/dev/null | sort`
Expected: lista `01.jpg` até `10.jpg` (10 arquivos). Se a pasta não existir ou tiver menos
de 10 arquivos, siga para o Step 2. Se os 10 já estiverem lá, pule para o Step 3.

- [ ] **Step 2 (só se faltar algum arquivo): baixar as fotos verificadas**

Todas de pexels.com, licença Pexels (uso comercial livre, sem atribuição obrigatória),
confirmadas com HTTP 200 no momento da pesquisa:

```bash
mkdir -p public/auth-backgrounds
curl -sL "https://images.pexels.com/photos/32694220/pexels-photo-32694220.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/01.jpg"
curl -sL "https://images.pexels.com/photos/33436529/pexels-photo-33436529.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/02.jpg"
curl -sL "https://images.pexels.com/photos/342360/pexels-photo-342360.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/03.jpg"
curl -sL "https://images.pexels.com/photos/14797961/pexels-photo-14797961.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/04.jpg"
curl -sL "https://images.pexels.com/photos/32289808/pexels-photo-32289808.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/05.jpg"
curl -sL "https://images.pexels.com/photos/2568551/pexels-photo-2568551.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/06.jpg"
curl -sL "https://images.pexels.com/photos/342361/pexels-photo-342361.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/07.jpg"
curl -sL "https://images.pexels.com/photos/32349969/pexels-photo-32349969.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/08.jpg"
curl -sL "https://images.pexels.com/photos/34079475/pexels-photo-34079475.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/09.jpg"
curl -sL "https://images.pexels.com/photos/13602337/pexels-photo-13602337.jpeg?auto=compress&cs=tinysrgb&w=1920" -o "public/auth-backgrounds/10.jpg"
```

- [ ] **Step 3: Conferir que todos os arquivos são imagens JPEG válidas e de tamanho razoável**

Run: `file public/auth-backgrounds/*.jpg && du -sh public/auth-backgrounds/`
Expected: todas as 10 linhas dizem `JPEG image data`; o total fica entre 2 MB e 10 MB
(se algum arquivo tiver poucos bytes ou o comando `file` não reconhecer como JPEG, o
download falhou — repita o `curl` daquele id específico).

- [ ] **Step 4: Commit**

```bash
git add public/auth-backgrounds/
git commit -m "feat: adiciona 10 fotos de fundo para telas de autenticacao

Fotos de acao (beach tennis, tenis, padel) do Pexels, licenca de uso
comercial livre sem atribuicao obrigatoria."
```

---

### Task 2: Criar o componente `AuthPhotoBackground`

**Files:**
- Create: `components/auth/AuthPhotoBackground.tsx`

Sem lógica de negócio pura a extrair (o "sorteio" é uma linha de `Math.random()`), então
não há teste Vitest nesta task — a verificação é tipo (tsc via `next build`, no Task 6) e
visual (manual, também no Task 6). Isso é uma exceção deliberada ao TDD padrão do resto do
plano, documentada no próprio spec ("Sem lógica de negócio nova pra testar com Vitest").

- [ ] **Step 1: Criar o componente**

```tsx
// components/auth/AuthPhotoBackground.tsx
'use client'
import { useEffect, useState } from 'react'

const IMAGES = [
  '/auth-backgrounds/01.jpg',
  '/auth-backgrounds/02.jpg',
  '/auth-backgrounds/03.jpg',
  '/auth-backgrounds/04.jpg',
  '/auth-backgrounds/05.jpg',
  '/auth-backgrounds/06.jpg',
  '/auth-backgrounds/07.jpg',
  '/auth-backgrounds/08.jpg',
  '/auth-backgrounds/09.jpg',
  '/auth-backgrounds/10.jpg',
]

/**
 * Foto de fundo full-bleed para as telas de autenticação, sorteada uma vez por
 * carregamento. O sorteio acontece só no `useEffect` (depois do primeiro paint),
 * nunca durante o render: se o servidor e o cliente sorteassem cada um a sua, o
 * React acusaria mismatch de hidratação. Antes do efeito rodar, não renderiza
 * nada — a tela mostra só o fundo sólido que já existia, sem flash de foto errada.
 */
export function AuthPhotoBackground() {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    setSrc(IMAGES[Math.floor(Math.random() * IMAGES.length)])
  }, [])

  if (!src) return null

  return (
    <div
      aria-hidden
      className="fixed inset-0 -z-10 bg-cover bg-center"
      style={{
        backgroundImage: `linear-gradient(180deg, rgba(4,6,13,0.2), rgba(4,6,13,0.55)), url('${src}')`,
      }}
    />
  )
}
```

- [ ] **Step 2: Checar tipos**

Run: `npx tsc --noEmit`
Expected: sem erro referente a `components/auth/AuthPhotoBackground.tsx` (o comando pode
listar erros pré-existentes de outras partes do repo — ignore-os; o que importa é não
aparecer nada neste arquivo novo).

- [ ] **Step 3: Commit**

```bash
git add components/auth/AuthPhotoBackground.tsx
git commit -m "feat: cria componente AuthPhotoBackground

Sorteia uma foto de fundo no useEffect (evita mismatch de hidratacao) e
renderiza fixed inset-0 atras do conteudo, com o mesmo degrade escuro que
app/page.tsx ja usa."
```

---

### Task 3: Usar o componente em `/login`

**Files:**
- Modify: `app/(auth)/login/page.tsx`

- [ ] **Step 1: Importar e renderizar no wrapper externo**

No topo do arquivo, junto dos outros imports:

```tsx
import { AuthPhotoBackground } from '@/components/auth/AuthPhotoBackground'
```

No final do arquivo, o `LoginPage` (o `export default`) hoje é:

```tsx
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginInner />
    </Suspense>
  )
}
```

Troque para:

```tsx
export default function LoginPage() {
  return (
    <>
      <AuthPhotoBackground />
      <Suspense fallback={null}>
        <LoginInner />
      </Suspense>
    </>
  )
}
```

(Entra no `LoginPage`, não dentro de `LoginInner`: assim renderiza uma vez só, fora do
`Suspense`, sem depender de qual branch do formulário está ativa.)

- [ ] **Step 2: Rodar o lint**

Run: `npm run lint -- app/\(auth\)/login/page.tsx`
Expected: `✔ No ESLint warnings or errors` (ou saída equivalente sem erro novo).

- [ ] **Step 3: Commit**

```bash
git add "app/(auth)/login/page.tsx"
git commit -m "feat: foto de fundo aleatoria na tela de login"
```

---

### Task 4: Usar o componente em `/cadastro`

**Files:**
- Modify: `app/(auth)/cadastro/page.tsx`

`CadastroInner` tem vários `return` condicionais (resolvendo convite, formulário, sucesso
etc.) — por isso o componente entra no wrapper externo `CadastroPage`, que sempre
renderiza, e não em cada branch de `CadastroInner`.

- [ ] **Step 1: Importar e renderizar no wrapper externo**

No topo do arquivo, junto dos outros imports:

```tsx
import { AuthPhotoBackground } from '@/components/auth/AuthPhotoBackground'
```

No final do arquivo, troque:

```tsx
export default function CadastroPage() {
  return (
    <Suspense fallback={null}>
      <CadastroInner />
    </Suspense>
  )
}
```

por:

```tsx
export default function CadastroPage() {
  return (
    <>
      <AuthPhotoBackground />
      <Suspense fallback={null}>
        <CadastroInner />
      </Suspense>
    </>
  )
}
```

- [ ] **Step 2: Rodar o lint**

Run: `npm run lint -- app/\(auth\)/cadastro/page.tsx`
Expected: sem erro novo.

- [ ] **Step 3: Commit**

```bash
git add "app/(auth)/cadastro/page.tsx"
git commit -m "feat: foto de fundo aleatoria na tela de cadastro"
```

---

### Task 5: Usar o componente em `/criar-academia`

**Files:**
- Modify: `app/(auth)/criar-academia/page.tsx`

Esta página não tem wrapper `Suspense`/Inner — é um único componente com um único
`return`.

- [ ] **Step 1: Importar e renderizar**

No topo do arquivo, junto dos outros imports:

```tsx
import { AuthPhotoBackground } from '@/components/auth/AuthPhotoBackground'
```

O `return` do componente hoje começa em:

```tsx
  return (
    <Card>
```

e termina em:

```tsx
    </Card>
  )
}
```

Troque para:

```tsx
  return (
    <>
      <AuthPhotoBackground />
      <Card>
```

```tsx
      </Card>
    </>
  )
}
```

(ou seja: envolve o `<Card>...</Card>` já existente, sem mudar nada dentro dele, num
Fragment com `<AuthPhotoBackground />` ao lado.)

- [ ] **Step 2: Rodar o lint**

Run: `npm run lint -- app/\(auth\)/criar-academia/page.tsx`
Expected: sem erro novo.

- [ ] **Step 3: Commit**

```bash
git add "app/(auth)/criar-academia/page.tsx"
git commit -m "feat: foto de fundo aleatoria na tela de criar academia"
```

---

### Task 6: Build completo e verificação manual

**Files:** nenhum (só verificação)

- [ ] **Step 1: Build de produção**

Run: `npm run build`
Expected: build termina com `Compiled successfully` (ou equivalente), sem erro de tipo
nas três páginas nem no componente novo.

- [ ] **Step 2: Subir o dev server e conferir visualmente**

Run: `npm run dev`

Abrir `http://localhost:3000/login`, `/cadastro` e `/criar-academia` no navegador:

- Confirmar que aparece uma foto cobrindo a tela toda, com o texto/formulário legível por
  cima (degradê escuro funcionando).
- Recarregar cada página 2-3 vezes e confirmar que a foto muda (às vezes pode repetir — são
  só 10, sorteio aleatório simples, sem trava de "não repetir a última").
- Redimensionar pra 320px de largura (DevTools) e confirmar que a foto continua cobrindo
  a tela e o card de login continua legível (piso de responsividade do projeto, ver
  CLAUDE.md seção "Responsividade").
- Confirmar que `/recuperar-senha` **não** ganhou foto de fundo (continua só com
  `bg-surface` sólido) — é a página fora de escopo que compartilha o mesmo
  `app/(auth)/layout.tsx`.

- [ ] **Step 3: Parar o dev server**

Run: `Ctrl+C` no terminal onde o `npm run dev` está rodando.

---

## Depois de terminar

As 6 tasks ficam todas na branch `claude/foto-fundo-login` (já existente, compartilhada
com os outros 3 projetos da mesma rodada de pesquisa competitiva). Não abra PR separado
para este projeto — o PR sai quando o usuário decidir, cobrindo os 4 projetos da branch.
