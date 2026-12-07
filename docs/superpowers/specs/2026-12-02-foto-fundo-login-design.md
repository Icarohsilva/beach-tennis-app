# Foto de fundo aleatória nas telas de autenticação

## Contexto

Pesquisa competitiva no Opivô (concorrente direto, gestão de arenas de raquete)
identificou que `app.opivo.com.br/login` troca a foto de fundo (ação de beach
tennis/tênis/padel, com degradê escuro por cima para legibilidade) a cada carregamento
da página. O usuário gostou do efeito e pediu para trazer a ideia ao ArenaHub.

Hoje `app/(auth)/login/page.tsx`, `cadastro/page.tsx` e `criar-academia/page.tsx`
renderizam só um `Card` centralizado sobre fundo sólido (`bg-surface`), via
`app/(auth)/layout.tsx` compartilhado. Já existe precedente no próprio código para foto
de fundo com degradê escuro: `app/page.tsx` usa
`linear-gradient(180deg, rgba(4,6,13,0.2), rgba(4,6,13,0.55))` sobre
`public/landing/aluno.jpg`.

## Escopo

Entram: `/login`, `/cadastro`, `/criar-academia`.

Não entram (ficam com o fundo sólido atual, sem mudança): `/recuperar-senha`,
`/definir-senha`, `/nova-senha`. Essas três e as três de cima compartilham o mesmo
`app/(auth)/layout.tsx` — por isso a foto não entra no layout compartilhado, e sim como
um componente que cada uma das três páginas-alvo renderiza explicitamente.

## Design

### Componente `AuthPhotoBackground`

Client component novo, sem props, usado isoladamente por quem precisar dele:

```tsx
// components/auth/AuthPhotoBackground.tsx
'use client'
import { useEffect, useState } from 'react'

const IMAGES = [
  '/auth-backgrounds/01.jpg',
  // ... pelo menos 10 arquivos
]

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

- **Sorteio no `useEffect`, nunca durante o render**: escolher a foto com `Math.random()`
  direto no corpo do componente causaria mismatch de hidratação (servidor sorteia uma,
  cliente sorteia outra). Sorteando só depois de montado, o primeiro paint (servidor e
  cliente) é idêntico — sem foto, fundo sólido atual — e a foto aparece um instante depois,
  sem warning de hidratação e sem flash de foto errada.
- **Sem crossfade, sem timer**: a imagem não troca sozinha enquanto a pessoa está na tela
  (decisão do usuário) — só muda se a página recarregar ou navegar entre as três telas.
- **`fixed inset-0 -z-10`**: cobre a viewport inteira independente de onde o componente é
  inserido na árvore, sem precisar tocar no `app/(auth)/layout.tsx` compartilhado.
- Cada uma das três páginas-alvo renderiza `<AuthPhotoBackground />` uma vez, antes do
  `Card` existente. O `Card` em si não muda — ele já tem fundo opaco (`bg-surface-card`)
  e continua legível por cima da foto.

### Fotos

Pasta nova `public/auth-backgrounds/`, pelo menos 10 fotos reais de ação cobrindo as
três modalidades (beach tennis, tênis, padel), licença livre para uso comercial sem
atribuição obrigatória (Pexels ou Unsplash), estilo consistente com `hero.jpg` e
`aluno.jpg` já usados na landing (luz natural, movimento real de jogo, não gente posando
pra câmera). Buscar, baixar e conferir a licença de cada uma é tarefa do plano de
implementação — este spec não trava em URLs específicas.

## Fora de escopo

- Crossfade ou troca automática por timer enquanto a pessoa está na tela.
- Mudar o fundo de `/recuperar-senha`, `/definir-senha`, `/nova-senha`.
- Qualquer alteração em `app/(auth)/layout.tsx`.
- Otimização via `next/image` — mantém o mesmo padrão CSS `backgroundImage` que
  `app/page.tsx` já usa, por consistência; as imagens são poucas (10) e leves o
  suficiente para não precisar de `next/image`.

## Testes

Sem lógica de negócio nova pra testar com Vitest. Verificação manual: abrir as três
telas em mobile (320px) e desktop, confirmar que a foto cobre a tela, o texto do `Card`
continua legível, e que recarregar troca a foto.
