# Gestão de academias: comunicação e ciclo de vida (painel de plataforma)

## Contexto

O painel de plataforma (`app/(super-admin)/`) hoje mostra métricas de negócio
sobre as academias (MRR, saúde, uso) mas não dá nenhum jeito de **contato**
com elas: o único ponto de contato é um `mailto:` cru na ficha da academia
([app/(super-admin)/super-admin/[id]/page.tsx:100-108](../../../app/(super-admin)/super-admin/%5Bid%5D/page.tsx)).
Não existe aviso quando uma academia nova se cadastra, não existe mensagem de
boas-vindas, e excluir uma academia é um script SQL manual
(`scripts/excluir-academias.sql`) rodado no SQL Editor do Supabase.

O objetivo desta mudança é dar ao dono da plataforma mais visibilidade e mais
facilidade de contato com as academias cadastradas, e dar às academias um
caminho de suporte de volta — sem construir um sistema de mensageria do zero:
o projeto já tem e-mail transacional (Resend, via `lib/notifications/email.ts`)
e o padrão de link `wa.me` pré-preenchido usado em várias partes do app
(`lib/utils/whatsappLink.ts`, `lib/torneios/whatsappGroup.ts`).

## Não-objetivos

- Não vamos construir uma caixa de mensagens bidirecional dentro do app — a
  conversa de verdade acontece no WhatsApp, fora do app. O app só **monta o
  link** e **registra que o contato foi feito** (auditoria), não guarda o
  conteúdo da conversa.
- Não vamos reimplementar a lógica de exclusão em TypeScript. A lógica do
  `scripts/excluir-academias.sql` (trava de "sinal de vida", preservação de
  usuário multi-academia, varredura de FK) migra para uma função Postgres
  chamada por RPC — uma fonte de verdade só, não duas que podem divergir.
- Não vamos automatizar o envio de WhatsApp (Z-API) para a academia. Todo
  contato via WhatsApp é um link `wa.me` que o dono da plataforma revisa e
  envia manualmente — foi a opção escolhida explicitamente (ver histórico de
  decisão da brainstorm).
- Não vamos apagar os blobs de storage (logo, fotos de torneio) na exclusão —
  mesma limitação que o script atual já tem e já documenta. A UI avisa que a
  limpeza de arquivos continua manual.

## Componentes

### 1. Aviso por e-mail ao cadastrar uma academia nova

**Onde:** fim de `createAcademy()` em
[features/organizations/actions.ts](../../../features/organizations/actions.ts)
(linha ~137, depois de `acceptLegalDocuments`, antes do `return { inviteCode }`).
Chamada best-effort (não derruba o cadastro em caso de falha — mesmo padrão
dos outros efeitos colaterais dessa função).

**Novo arquivo:** `lib/superAdmin/platformAlerts.ts`, função
`notifyPlatformNewAcademy({ orgId, name, slug, city, state, ownerName, ownerEmail, ownerPhone, createdAt })`:
- Monta um HTML simples (nome, cidade/estado se houver, dono + e-mail +
  telefone, link absoluto para `/super-admin/{orgId}`).
- Chama `sendEmail({ to, subject, html })` de `lib/notifications/email.ts`
  diretamente (não `notifyUsers`, porque o destinatário não é uma linha de
  usuário do app — é o dono da plataforma).
- Envolvida em `try/catch`; falha só loga no servidor, nunca propaga.

**Destinatário:** `process.env.PLATFORM_ADMIN_EMAIL`, com fallback para
`'contatoicarosilva@outlook.com'` cravado no código — assim a feature funciona
mesmo que a env var não seja configurada na Vercel (o projeto já teve mais de
um caso de passo manual de deploy esquecido).

**Dependência a verificar:** `RESEND_API_KEY` e `NOTIFICATIONS_FROM_EMAIL`
precisam estar configurados em produção. Se não estiverem, `sendEmail` já
falha fechado e loga (não quebra nada) — mas o aviso simplesmente não chega
até alguém configurar. Isso deve ser confirmado durante a implementação.

### 2. Contato com a academia via WhatsApp (painel de plataforma → academia)

**Dados que faltam hoje:** `TenantSnapshot` não carrega o WhatsApp da
academia nem o telefone do dono. Vamos adicionar:
- `whatsapp: string | null` — lido de `organizations.whatsapp` (coluna já
  existe, usada hoje só na vitrine pública; `platformQueries.ts` precisa
  incluir ela no select de `organizations`).
- `ownerPhone: string | null` — lido de `profiles.phone` do dono (mesmo join
  que já existe para `ownerName`/`ownerEmail`, só precisa pedir a coluna).

**Resolução do número a usar:** `t.whatsapp || t.ownerPhone || null` — prefere
o número da própria academia (o que ela já divulga pros alunos); cai para o
telefone pessoal do dono quando a academia ainda não preencheu o próprio
WhatsApp (comum em quem acabou de se cadastrar); `null` quando não há nenhum.

**UI — dois botões, mesmo mecanismo (`buildWhatsAppUrl` de
`lib/utils/whatsappLink.ts`, abre em nova aba, não há chamada de servidor
para montar o link):**

1. **"Mensagem"** — sempre disponível quando há número. Mensagem padrão tipo
   check-in: *"Oi {primeiroNomeDoDono}! Aqui é o suporte do ArenaHub. Passando
   pra saber como estão as coisas na {nomeDaAcademia} — precisa de alguma
   ajuda?"*
2. **"Boas-vindas"** — só aparece para academias criadas nos últimos 7 dias
   **e** que ainda não receberam esse contato (ver auditoria abaixo). Mensagem
   de boas-vindas com link absoluto para `/ajuda/academia` (manual já
   existente) e oferta de ajuda.

Quando não há número resolvido, o botão aparece desabilitado com tooltip
"Sem WhatsApp cadastrado" (nunca escondido — a ausência também é informação).

**Auditoria do contato:** novo valor `message_org` no CHECK constraint de
`platform_admin_audit_log.action` (migration nova). Uma server action simples
`logAcademyContact(orgId, kind: 'checkin' | 'boas_vindas')` é chamada no
`onClick`, antes de abrir o `wa.me` — fire-and-forget, não bloqueia a abertura
do link mesmo se a gravação falhar. É essa gravação que faz o botão
"Boas-vindas" desaparecer depois de usado, e que deixa rastro de "quando foi o
último contato" na ficha da academia.

**Onde aparece:**
- `TenantTable` (lista): ícone de WhatsApp por linha, ao lado do nome.
- Ficha da academia (`[id]/page.tsx`): botão "Mensagem" ao lado do `mailto:`
  existente; botão "Boas-vindas" condicional, descrito acima.

### 3. Botão de suporte no painel da ACADEMIA (academia → plataforma)

**Novo:** entrada "Precisa de ajuda? Fale com o suporte" no painel admin da
academia (`app/(admin)/`), ao lado de onde hoje mora o `HelpButton` (ver
`components/tour/HelpButton`, hoje só no layout do aluno — o admin ganha o seu
próprio ponto de entrada).

**Mecanismo:** mesmo `buildWhatsAppUrl()`, sem chamada de servidor. Número de
destino: constante `PLATFORM_SUPPORT_WHATSAPP = '5531996313913'` (env var
opcional para sobrescrever, sem exigir — é um número fixo da operação, não um
segredo). Mensagem pré-preenchida identifica a academia que está escrevendo:
*"Oi! Sou da academia {nome} ({slug}) e preciso de ajuda."* — para quem recebe
no WhatsApp já saber de quem é antes de abrir o app.

### 4. Exclusão completa de uma academia pelo painel

**Lógica:** migra de `scripts/excluir-academias.sql` para uma função Postgres
nova, `platform_delete_organization(org_id uuid)`, `security definer`,
chamada via `admin.rpc('platform_delete_organization', { org_id })`. A função
reproduz os passos que já funcionam no script manual:

1. Trava de "sinal de vida": aborta (`raise exception`) se a academia tem
   `platform_subscriptions.status = 'active'`, algum `payments` ou algum
   `attendance` registrado. **Sem opção de forçar pela UI** — quem precisar
   forçar continua tendo o script SQL como via de escape deliberada.
2. Congela a lista de usuários "condenados" (sem vínculo em outra academia)
   antes de tocar em `memberships` — mesmo motivo do script: usuário
   multi-academia é preservado, perde só o vínculo com a academia excluída.
3. Varre `pg_constraint` por FKs NO ACTION/RESTRICT apontando para
   `organizations` e as neutraliza (`update ... set null` ou `delete`,
   conforme a coluna aceite nulo) — tolerante a mudança de schema, não
   hardcoda nome de tabela.
4. `delete from organizations where id = org_id` — as FKs em cascata varrem
   turmas, sessões, presenças, memberships, créditos, Liga, torneios etc.
5. Apaga `auth.users` e `profiles` dos usuários condenados.
6. Apaga as linhas de metadado em `storage.objects` associadas (os blobs em
   si **não** são removidos — mesma limitação do script atual; o resultado da
   RPC devolve os caminhos para limpeza manual, igual ao passo 3d do script).

**Server action:** `deleteAcademyCompletely(orgId, confirmName, note?)` em
`features/super-admin/actions.ts`:
- Revalida que `confirmName` bate exatamente com o nome atual da academia
  (defesa em profundidade — o cliente já valida isso antes de habilitar o
  botão, mas o servidor não confia nisso).
- Grava a auditoria (`delete_org`, novo valor no CHECK constraint) **antes**
  de chamar a RPC, com um retrato da academia no `details` (nome, slug,
  cidade, nº de alunos/staff, status da assinatura) — depois da exclusão a
  FK de `organization_id` vira `null` (`on delete set null`), então é esse
  retrato congelado que mantém a auditoria legível. A ficha
  `[id]/page.tsx:73` já trata esse caso ("Academia removida").
- Chama a RPC; se ela abortar pela trava de sinal de vida, devolve a mensagem
  de erro da própria função pro usuário (orientando a suspender/aguardar).

**UI:** nova seção "Zona de risco" dentro de `OrgLifecycleActions` (ou
componente próprio ao lado), com borda vermelha, separada das ações de
trial/cortesia/suspensão já existentes:
- Mostra por que a exclusão está bloqueada, quando está (assinatura
  ativa/pagamento/presença).
- Quando desbloqueada: campo de texto pedindo o nome exato da academia
  (`useConfirm` com `input`, consistente com o padrão de confirmação do
  projeto — nunca `window.confirm`) e botão "Excluir definitivamente".
- Sucesso → redireciona para `/super-admin/academias` (a ficha não existe
  mais) com uma mensagem de confirmação, incluindo o aviso de limpeza manual
  de arquivos quando houver.

### 5. Repaginação da lista e da ficha — foco em ação rápida

Sem reagrupar a lista por status de atenção (opção descartada na brainstorm).
Mudanças pontuais, aditivas:

- **`TenantTable`**: ícone de WhatsApp por linha (abre o contato direto, sem
  precisar entrar na ficha) e um selo "Nova" junto ao nome para academias
  criadas nos últimos 7 dias — dá visibilidade sem reestruturar a tabela.
  `tenantsToCsv` ganha as colunas de WhatsApp/telefone do dono, já que o CSV é
  a via de "levar esse dado pra outro lugar".
- **Ficha da academia**: botão de WhatsApp ao lado do `mailto:` já existente;
  botão de boas-vindas condicional (componente 2); seção "Zona de risco"
  (componente 4) no fim da página, depois do histórico de auditoria.

## Modelo de dados — migrations necessárias

1. **Extensão do CHECK constraint de `platform_admin_audit_log.action`**
   (nova migration): adiciona `'message_org'` e `'delete_org'` aos valores
   aceitos (hoje: `suspend_org`, `reactivate_org`, `extend_trial`,
   `grant_comp`, `revoke_comp`).
2. **Função `platform_delete_organization(org_id uuid)`** (nova migration):
   porta a lógica dos passos 2–6 do script SQL (sinal de vida, preservação de
   usuário multi-org, varredura de FK, cascade delete, limpeza de usuários e
   metadado de storage), `security definer`, sem RLS (só chamável via service
   role, mesmo padrão das outras operações do painel de plataforma).

Nenhuma migration nova é necessária para o WhatsApp da academia
(`organizations.whatsapp`) ou telefone do dono (`profiles.phone`) — as duas
colunas já existem, só não estavam sendo lidas pelo painel de plataforma.

## Testes

- `lib/superAdmin/platformAlerts.ts`: teste unitário do corpo do e-mail
  (conteúdo, fallback de destinatário) com `sendEmail` mockado.
- Resolução do número de contato (`t.whatsapp || t.ownerPhone || null`) e a
  condição do botão "Boas-vindas" (≤ 7 dias e sem contato prévio) são lógica
  pura — testáveis sem I/O, no estilo dos outros arquivos de `lib/`.
- `platform_delete_organization`: não dá para testar em Vitest (é SQL/RPC).
  A trava de "sinal de vida" ganha uma função pura equivalente em TypeScript
  (ex.: `canDeleteAcademy(snapshot): { blocked: boolean; reason?: string }`)
  usada para a UI decidir se mostra o formulário de confirmação ou o aviso de
  bloqueio — essa função pura é testável; a RPC em si é a trava de verdade
  (defesa em profundidade, mesmo padrão do resto do painel).
- `deleteAcademyCompletely`: teste de que `confirmName` divergente do nome
  real é rejeitado antes de chamar a RPC.

## Riscos e dependências

- **E-mail de aviso depende de `RESEND_API_KEY`/`NOTIFICATIONS_FROM_EMAIL`
  configurados em produção** — a confirmar durante a implementação; se
  faltar, a feature degrada em silêncio (loga, não envia) em vez de quebrar o
  cadastro, mas o dono da plataforma não vai saber que não está recebendo os
  avisos a menos que confira o log.
- **Número de WhatsApp da academia pode estar vazio** em academias recém-
  cadastradas (o campo é preenchido depois, em Configurações) — o fallback
  para o telefone do dono cobre a maior parte dos casos, mas ainda existe o
  caso de nenhum dos dois preenchido; tratado como estado visível (botão
  desabilitado), não como erro.
- **Exclusão é irreversível** — não há "lixeira"/soft-delete nesta spec. Se
  no futuro for necessário um caminho de desfazer, isso é uma extensão futura,
  não parte deste trabalho.
