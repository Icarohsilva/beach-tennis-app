# Ajuda de vínculo Wellhub/TotalPass (self-service pro admin)

**Data:** 2026-12-07
**Status:** Design aprovado

## Problema

Hoje, quando uma academia nova precisa das credenciais da **Wellhub** (Gym ID, webhook secret, API key de Access Control), é o Icaro quem fala com a Wellhub pessoalmente em nome da academia — o admin não sabe nem o que pedir. A TotalPass já resolveu isso (`connectIntegration('totalpass', …)` registra tudo sozinho, sem pedir nada a ninguém), mas a Wellhub **não tem API de registro de webhook** (confirmado em `developers.wellhub.com`: "Wellhub will provide you with the Authentication Token" — a entrega do token é humana, não self-service via portal), então vai sempre sobrar um contato humano com a Wellhub. O que dá para eliminar é o Icaro no meio desse contato.

## Decisão

Um `CollapsibleCard` ("Como conseguir essas credenciais") logo abaixo de cada card de integração em `/admin/integracoes`, nasce fechado:

- **Wellhub:** explica os 3 campos e traz um botão **"Pedir pelo WhatsApp"** (`buildWhatsAppShareUrl`, já existe em `lib/utils/whatsappLink.ts` — sem destinatário fixo, o WhatsApp abre a lista de contatos da pessoa) com uma mensagem pré-pronta pedindo Gym ID + webhook secret + API key e já informando a URL do nosso webhook para cadastro. Mais um botão **"Copiar texto"** de fallback (clipboard, sem WhatsApp). Nome da academia e URL do webhook entram dinamicamente na mensagem.
- **TotalPass:** versão mais simples, sem botão de pedido (é self-service) — só o passo a passo de onde gerar a `place_api_key` no Portal de Parceiros deles.

## Arquitetura

- Mensagem da Wellhub é função pura e testável: `buildWellhubRequestMessage({ orgName, webhookUrl }): string`, em `lib/checkin/partnerRequestMessage.ts` (perto dos outros utilitários puros de `lib/checkin/`).
- `page.tsx` passa `orgName` (via `getCurrentOrg()`, já memoizado por request) para `IntegracoesClient`.
- Os dois `CollapsibleCard` ficam dentro de cada componente de card existente (`IntegracoesClient.tsx`), não em arquivo separado — são pequenos e vivem com o que já explicam.
- Clipboard: `navigator.clipboard.writeText`, com fallback silencioso (não quebra se o navegador recusar — mobile antigo sem permissão, por exemplo).

## Fora de escopo

- Qualquer automação do lado da Wellhub (API de Integration Setup) — produto separado, não pesquisado a fundo, fica para outra entrega se um dia fizer sentido.
- Envio de e-mail pela plataforma (não existe destinatário único de suporte da Wellhub, ao contrário da TotalPass).

## Testes

- `buildWellhubRequestMessage` — Vitest puro, cobrindo o texto com nome da academia e URL corretos.
