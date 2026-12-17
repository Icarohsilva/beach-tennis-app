# Quadras & Aluguel — pacote adicional ArenaHub

Data: 2026-12-08 · Status: design aprovado em conversa, aguardando revisão do documento

## 1. Intenção

Hoje o ArenaHub gerencia a **escola** da arena: aulas, professores, alunos, Wellhub/TotalPass,
day use e torneios. Falta o que muitas arenas fazem num sistema separado (Opivô, Atacante,
Agendei): **alugar quadra**. O objetivo é fechar esse buraco e transformar o ArenaHub no
sistema completo da arena, vendendo isso como **pacote adicional de R$ 39,90/mês** sobre o
plano de R$ 69,90.

O que o diferencia de quem já existe:

- **Escola + aluguel no mesmo sistema.** Quem só aluga ou só joga pelada vira contato da arena,
  e a arena oferece aula experimental. App só de aluguel não tem aula para oferecer.
- **Racha de verdade**: cada participante paga a própria parte pelo próprio link, sem conta.
- **Pelada aberta** criada pelo jogador e divulgada por link.
- **Imersão**: maquete 3D ao vivo da arena e foto 360° de cada quadra.
- **Financeiro único** da arena: aulas, parceiros, quadras, day use, torneios e repasse,
  incluindo o acerto do professor que aluga quadra para aula particular.

Pesquisa que sustentou as escolhas: Playtomic (racha com garantia de quem reservou, partidas
abertas, séries recorrentes), Anny (mapa 3D), ClubSpark SmartAccess (PIN + refletor),
CourtReserve + PlaySight (gravação disparada pela reserva), Raqto/PlayOn (racha no Brasil).
Nenhum junta escola, aluguel, racha e pelada.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- A dona da arena enxerga e controla **tudo que ocupa cada espaço** numa agenda só, sem venda dupla.
- Qualquer pessoa (aluno ou não) reserva e paga online em poucos toques, pelo celular.
- A galera divide o valor sem o organizador adiantar o dinheiro dos outros.
- A arena que não comprou vê o adicional e pode silenciar o anúncio para sempre.

**Não-objetivos (agora)**
- Despesas externas no financeiro (luz, aluguel do imóvel). O financeiro mostra **só o que passa pelo app**.
- Câmera com gravação automática e portão/refletor por PIN: dependem de hardware; ficam para depois.
- Preço dinâmico automático. O app **sugere** o horário ocioso; quem muda preço é a dona.
- Multiunidade (Doze Eldorado + Doze Inconfidentes). Cada unidade continua sendo uma academia.
- Retrospectiva estilo Wrapped: corre em paralelo, em outra branch e outro chat.

**Anti-objetivos (seria fracasso mesmo funcionando)**
- Vender o mesmo horário duas vezes, inclusive em clique simultâneo.
- Quebrar aula, day use ou torneio que hoje funcionam (fila, cota, feriado, estorno).
- Anúncio que continua chegando depois do "não quero receber".
- O organizador do racha virar cobrador: o app cobra cada um, ele só convida.

## 3. Restrições do projeto (valem para todas as fases)

Herdadas do `CLAUDE.md`: helpers memoizados de identidade (`getActiveOrgId` etc.),
`fetchAllPages` em lista que cresce, RLS com `(select auth.uid())` e `auth_admin_org_ids()`,
`loading.tsx` em toda pasta com `page.tsx`, piso de 320px e os cinco defeitos de responsividade,
`useConfirm` em vez de `window.confirm`, botões sempre pelo `<Button>`, export em `.xlsx`
(`buildXlsx`), rotas públicas liberadas em `middleware.ts`, regras puras em `lib/` com teste
co-localizado. Horário de referência: America/Sao_Paulo (BRT, −03:00), como o resto do app.
Cada fase atualiza o `CLAUDE.md` com o que criou (é como este repositório guarda o porquê).

## 4. Abordagens consideradas (núcleo: ninguém ocupa o mesmo espaço ao mesmo tempo)

1. **Cada módulo na sua tabela, app confere antes de gravar.** Mexe pouco, mas a conferência é
   do app: dois cliques no mesmo segundo passam, e cada módulo novo precisa lembrar de conferir.
2. **Tabela de ocupação única, alimentada automaticamente, com trava no banco.** ← **escolhida**
   Módulos antigos seguem como estão; o banco espelha aula/day use/torneio numa tabela
   `space_occupancies`; o aluguel grava direto nela; uma *exclusion constraint* do Postgres
   recusa sobreposição. Encaixe forçado fica fora da trava. Custo: os espelhamentos precisam
   acompanhar toda mudança nos módulos antigos (testes por módulo).
3. **Tudo vira "reserva de espaço"** (turma e day use reescritos como tipos de reserva).
   Mais limpo, mas reescreve regras finas em produção. Descartada pelo risco.

## 5. Plano base × adicional

| Plano base (todas as arenas) | Adicional Quadras (+R$ 39,90, 15 dias grátis uma vez) |
|---|---|
| Cadastro de espaços (fase 1) | Aluguel avulso com preços, descontos e cupons (fase 2) |
| Agenda única sem sobreposição, arrastar/editar (fase 1) | Racha com link por pessoa (fase 3) |
| Planta de cima no painel (fase 1) | Pelada aberta + funil para a escola (fase 4) |
| Caixa da arena com as fontes que já existem (fase 6) | Mensalista, festa por orçamento, aluguel de professor (fase 5) |
| | Maquete 3D e 360° na vitrine e na reserva (fase 2) |
| | Linhas de quadra no caixa e acerto do professor (fase 6) |

A agenda única é base porque é ela que impede aula e day use de colidirem: tirá-la de quem não
compra seria manter um defeito de propósito.

## 6. Fases

Cada fase é entregável sozinha, num PR próprio, nesta ordem:
**1 → 7 (pode correr em paralelo a 2) → 2 → 3 → 4 → 5 → 6.**

### Fase 1 — Espaços e agenda única (base)

**Espaço** (`spaces`): tipo `court` (padrão) ou `other` (salão, churrasqueira, quiosque); nome;
modalidades (só `court`); coberta; iluminação; capacidade de pessoas (só `other`); horário de
funcionamento **por espaço e por dia da semana** (a coberta fecha mais tarde); foto comum;
foto 360 (equiretangular, opcional); posição/tamanho/rotação no mapa; ordem; ativo.

**Ocupação** (`space_occupancies`): espaço, período (`tstzrange`), origem
(`class_session | dayuse_slot | tournament | rental | event | block`), id da origem,
`forced` (bool), status. Constraint:
`EXCLUDE USING gist (space_id WITH =, period WITH &&) WHERE (status = 'active' AND NOT forced)`
(precisa da extensão `btree_gist`).

- **Espelhamento** por trigger a partir de `class_sessions` (espaço = override da sessão ou da
  turma; horário idem — nunca ler `classes.start_time` para uma sessão), `dayuse_slots` e
  torneios. Cancelar/inativar na origem libera a ocupação.
- **Torneio** ganha quadras usadas + início/fim (default: horário de funcionamento daquele dia).
  Hoje torneio só tem `date`.
- **Moldes recorrentes também ocupam.** Turmas ativas, recorrências de day use e (fase 5)
  mensalistas reservam o horário nas datas **ainda não geradas**: a disponibilidade é
  `ocupações ∪ projeção dos moldes` (pulando feriado, como a geração já pula). Sem isso, um
  aluguel feito para daqui a 6 semanas colidiria com a aula que a grade gerasse depois.
  Criar/editar molde que bate em ocupação futura mostra os conflitos e a dona decide
  (forçar ou mudar).
- **Encaixe forçado**: só dono/co-dono. O app mostra quem é afetado (alunos, quem alugou) e
  passa pelos cancelamentos que já existem (`setSessionCancelled`, `cancelDayUseSlotBookings`,
  estorno de aluguel) com aviso. A ocupação forçada grava `forced = true`.
- **Migração**: cada número de quadra distinto em uso por academia vira um espaço "Espaço N"
  (`court`); `classes`, overrides de sessão, `dayuse_slots` e `dayuse_recurrences` ganham
  `space_id` preenchido a partir do número. Sobreposição pré-existente entra como `forced` e é
  listada para a dona resolver: **nada é cancelado sozinho**. Os formulários trocam o
  "Espaço 1/Espaço 2" fixo pelo seletor de espaços cadastrados.

**Telas (admin)**
- Cadastro de espaços, com editor do mapa (arrastar/girar retângulos; ninguém modela 3D).
- **Agenda**: colunas = espaços, linhas = horários, blocos coloridos por origem
  (aula, aluguel, pelada, festa, day use). **Arrastar** muda espaço/horário; **tocar** abre a
  edição. Antes de gravar, o app mostra quem é afetado e avisa cada um. Indicadores do dia
  (ocupação, horário ocioso que mais se repete).
- **Mapa ao vivo** com as duas visualizações e chave para alternar: **planta de cima** (padrão
  no painel) e **maquete 3D** (padrão na vitrine/reserva, só com o adicional).
  Protótipo aprovado como direção: `.superpowers/brainstorm/quadras/mapa-reserva-agenda.html`.

**Decisões do plano da Fase 1** (`docs/superpowers/plans/2026-12-08-quadras-fase1-espacos-agenda.md`)
1. **Número como chave.** `spaces.number` liga o espaço ao inteiro `court` das tabelas antigas, que
   **não** ganham `space_id`: trocar a coluna exigiria mexer em todo escritor legado de uma vez.
   Vale o que o texto de Migração acima diz, menos o `space_id` nessas tabelas.
2. **Editor do mapa e maquete 3D vão para a fase 2.** A fase 1 entrega cadastro, agenda e
   conflitos. `spaces` **não** tem colunas de posição, tamanho ou rotação no mapa: elas nascem
   com o editor, na fase 2 (a planta ao vivo da fase 1 é um cartão por espaço, sem geometria).
3. **Day use não arrasta na agenda.** `updateDayUseSlot` nunca muda data, horário nem quadra,
   com ou sem reserva (mover = cancelar e criar, para os alunos serem avisados e estornados).
   Só aula agendada e futura arrasta, e só o dono.
4. **Toda academia nasce com os espaços 1 e 2**, além dos números já em uso: os formulários
   antigos ofereciam "Espaço 1/Espaço 2" fixos, e uma academia sem turma ainda ficaria com o
   seletor vazio. A semeadura é `on conflict do nothing`, então rodar a migração de novo não
   desfaz nome nem tipo que a academia já mudou. Academia criada depois da migração ganha os
   mesmos dois por trigger em `organizations` (`seed_default_spaces`).
5. **`space_occupancies` não tem `status`.** A constraint é
   `EXCLUDE USING gist (space_id WITH =, period WITH &&) WHERE (NOT forced)`: cancelar ou
   inativar na origem **apaga** a linha de ocupação, em vez de marcá-la. Basta para as origens
   da fase 1, que guardam o próprio histórico. A fase 2, se quiser manter o aluguel cancelado
   na tabela, precisa acrescentar `status` e **recriar** a EXCLUDE com `status = 'active'` no
   `WHERE`; sem isso a linha cancelada continuaria bloqueando o horário.
6. **"Indicadores do dia" (ocupação, horário ocioso que mais se repete) não foram feitos** na
   fase 1: a agenda entrega a grade e a planta ao vivo, sem esses números. Ficam pendentes.
7. **A confirmação de mover mostra a CONTAGEM de alunos avisados, não os nomes**
   ("Mover aula?" → `Kids · Quadra 2 · 20:15–21:15` / `7 alunos serão avisados.`). Com 8 a 12
   alunos a lista empurraria os botões para fora de um celular de 320px, e o que o dono decide
   ali é "aviso essa turma agora?"; a lista está a um toque, na ficha da aula. No celular o
   arrasto só começa pela alça do bloco: no bloco inteiro, rolar a página remarcava aula.
8. **As três migrações vão ANTES do código** (`20261208120000_spaces.sql`,
   `…120100_space_occupancy_mirror.sql` e o backfill `…120200_space_occupancy_backfill.sql`,
   separado para não segurar por uma transação só o `ALTER TABLE tournaments` e os locks dos
   triggers). O código lê `spaces`, `tournaments.court_numbers` e `end_time` sem plano B; só os
   rótulos degradam (`getSpaceNames` cai em "Espaço N" se a leitura falhar).

**Pendências para fases seguintes**
- Escritor não forçado (aluguel) deve tomar o `pg_advisory_xact_lock` por espaço de
  `put_occupancy` e conferir linhas `forced`: a constraint `WHERE NOT forced` não as vê.
- Ordem dos locks: `sync_source_occupancies` já toma os locks de UMA chamada em ordem crescente
  de quadra (torneio com `{3,1,2}` trava 1, 2, 3). O que resta: um lote da grade (vários
  `class_sessions` num statement) trava na ordem das linhas, e dois lotes concorrentes em
  ordens opostas ainda podem dar deadlock (o Postgres aborta um dos dois com erro).
- A marca `forced` posta pelo admin se perde em cancelar → reabrir a aula.
- Origens desconhecidas (`rental`, `event`, `block`) são ignoradas em silêncio pela agenda: a
  fase 2 precisa renderizá-las.
- Arrastar por toque foi testado só em emulação (Chromium do Playwright, eventos de toque via
  CDP, 320px, na bancada): deslizar o corpo rola a página, a alça arrasta. Falta um aparelho real.
- A rota real `/admin/agenda` só foi verificada em preview/build, sem `.env.local`.
- Antes de aplicar as migrações: contar espaços criados por academia e `forced_reason = 'conflict'`.

### Fase 2 — Reserva avulsa e pagamento (adicional)

- **Preço**: tabela por espaço × dia da semana × faixa de horário (R$/hora). Reserva que
  atravessa faixa é proporcional por fração de 30 min *(decisão minha)*.
- **Duração e passo**: a arena escolhe por espaço as durações (1h, 1h30, 2h…) e o passo de
  início (30 ou 60 min).
- **Descontos**: aluno com plano ativo, em % (opcional, a arena liga); desconto avulso dado
  pela dona numa reserva (valor ou %, com motivo); **cupom** com código, validade e limite de
  usos. Desconto não acumula: vale o maior *(decisão minha)*.
- **Pagamento** configurável por espaço, como o day use: antecipado (padrão) ou na arena.
  Reusa `resolveDayUsePaymentMethod` como desenho (Mercado Pago, PIX com comprovante, carteira,
  `on_site`) e a mesma regra "preço é preço": sem forma online, cai para `on_site` e o admin é avisado.
- **Segurar o horário**: reserva antecipada nasce `holding` com prazo (30 min Mercado Pago,
  24h PIX manual, como o day use). O RPC de reserva cancela holds vencidos do mesmo espaço
  **na mesma transação** antes de inserir — senão um hold expirado bloquearia a constraint.
- **Cancelamento**: a arena cancela → devolve sempre. O jogador cancela → devolve só dentro da
  **mesma janela** das aulas/day use (`canCancelWithRefund`), para carteira ou PIX, pelo fluxo
  de estorno humano que já existe.
- **Quem reserva**: qualquer pessoa com conta só do app (sem membership), WhatsApp obrigatório.
- **Vitrine pública** `/reservar/[slug]`: modalidade → dia → duração → horários livres em
  alguma quadra → quadra (maquete 3D, foto, botão "Ver em 360°") → pagar. Também acessível da
  vitrine da arena (`/arenas/[slug]`). O visualizador 360 carrega a biblioteca 3D **só ao tocar**.
- Aluguel entra na agenda e no mapa ao vivo.

### Fase 3 — Racha (adicional)

- **Partida = reserva + cotas.** O organizador diz quantas pessoas jogam (padrão pela
  modalidade: 4 beach tennis, 8 vôlei, editável). Valor dividido igual; o centavo que sobra
  fica com o organizador.
- Cota é **sua** (paga na hora, segura a quadra), **convite** (link pessoal pelo WhatsApp) ou
  **vaga aberta** (qualquer um com o link da partida).
- **Regra B (escolhida):** cada um paga a sua parte **até o prazo da arena** (configurável,
  padrão 3h antes do início). No prazo com cota em aberto, o organizador recebe o aviso
  "faltam R$ X, pague para manter a quadra"; sem pagamento, a reserva cai e quem pagou recebe
  de volta. O organizador tem "pagar o restante" sempre disponível.
- **Reserva feita já dentro do prazo** (ex.: 19h para as 20h com prazo de 3h): o organizador
  paga o total na hora, e o que os amigos pagarem pelos links vira **saldo na carteira dele**
  naquela arena *(decisão minha — sem isso a quadra ficaria presa sem garantia nenhuma)*.
- **Pagador sem conta**: nome + WhatsApp, link no formato de `/p/[token]` (credencial de
  portador). Depois de pagar, convite para criar conta. Texto de privacidade (LGPD) no link,
  porque o contato vira lead da arena.
- **Desistência** de quem pagou: dentro da janela, devolve e a cota reabre; fora, perde.
  Pagador sem conta não tem carteira: a devolução é só por PIX (a chave é pedida no próprio link).
- **Organizador cancela a partida inteira**: a mesma janela vale para todos, e a tela avisa
  antes de confirmar quantas pessoas perdem o valor *(decisão minha)*.

### Fase 4 — Pelada aberta e funil para a escola (adicional)

- **Pelada = partida com vagas abertas.** O organizador escolhe: só pelo link, ou também na
  vitrine da arena ("partidas abertas hoje"). Opcional: nível (iniciante/intermediário/avançado)
  e gênero (mista/masculina/feminina). Página pública `/partida/[id]`.
- Pelada criada **pela arena** num horário vazio é o **day use** que já existe; não se duplica.
- **Liga**: aluno que joga partida pelo app ganha ponto (nova fonte em `extraPoints`,
  best-effort). Placar opcional pelas ferramentas de quadra.
- **Contatos**: quem pagou cota vira contato da arena. Tela "jogadores que não são alunos" com
  "jogou N vezes, nunca fez aula" e mensagem pronta de WhatsApp com o link da aula
  experimental da vitrine.

### Fase 5 — Mensalista, festa e professor (adicional)

**Mensalista**
- Horário fixo semanal (espaço, dia, início/fim), mesmo par molde → data das aulas e do day use.
- Cobrança mensal antecipada num dia escolhido pela arena: nº de datas do mês × preço da hora −
  desconto de mensalista (%). **Feriado não entra na conta.**
- Pode ser dividido entre o grupo com links por pessoa, na regra B; não fechando, o responsável
  quita ou as datas do mês voltam a ficar livres.
- Falta avisada dentro do prazo vira saldo na carteira e libera o horário para outro aluguel.
- Encerrar (mensalista ou dona) libera as datas futuras não pagas.

**Festa (pedido de orçamento)** — depende de quantidade de pessoas, por isso não é reserva direta.
- O cliente (com ou sem conta) informa dia, horário, espaços (várias quadras + churrasqueira),
  número de pessoas e o que quer. Os espaços ficam **pré-reservados** por um prazo configurável.
- A dona responde no app com valor, itens e **sinal**; o cliente paga o sinal pelo link e o
  restante até a data. Uma festa = um preço, um pagamento, um cancelamento para todos os
  espaços. Sem resposta no prazo, a pré-reserva cai.
- **Pacotes prontos** opcionais ("Aniversário Kids: 2h, quadra + churrasqueira, até 20
  crianças, R$ 600") são reservados direto; o que fugir deles vira orçamento.

**Professor**
- O professor reserva quadra para aula particular com **preço de professor** definido pela arena.
  O pagamento não é antecipado: entra no **acerto do mês** (fase 6).

### Fase 6 — Caixa da arena (base + linhas do adicional)

Tela única por mês, **só com o que passou pelo app**:
- **Entrou**: aulas (planos, avulsas, experimental), Wellhub/TotalPass, day use, torneios e,
  com o adicional, quadras (aluguel, racha, mensalista, festa).
- **A receber**: cotas em aberto, saldo de festa, pagamentos na arena sem baixa, devedores de aula.
- **Saiu**: estornos, repasse aos professores, taxa do gateway (`marketplace_fee`).
- Por quadra: receita e ocupação por hora (mapa de calor). Export `.xlsx`.
- **Acerto do professor**: repasse das turmas (`computeTeacherPayoutCents`) − quadras que ele
  alugou = quanto a arena paga (ou cobra). A tela de repasse atual passa a mostrar isso.

### Fase 7 — Venda do adicional (pode correr em paralelo à fase 2)

- `platform_subscriptions` ganha o estado do adicional (nenhum, em teste, ativo, cancelado),
  fim do teste e "teste já usado". **15 dias grátis, uma vez por arena.**
- Ativo: o valor da assinatura no Mercado Pago sobe para R$ 109,80 (atualização da
  preapproval existente); cancelar o adicional volta a R$ 69,90 sem tocar no plano.
- Uma checagem única `hasCourtsAddon(orgId)` (no padrão de `lib/billing/guard.ts`) trava as
  telas, as actions e as rotas públicas do adicional. Sem o adicional, a vitrine não oferece
  reserva de quadra.
- **Anúncio para quem não comprou**: banner no topo do painel após o login, aviso no sino e
  **cadeados** com prévia nas telas do adicional. Teto: 1 banner por semana, 1 aviso por mês.
- **"Não quero receber mais"**: gravado na academia; a partir daí nenhum banner, aviso ou
  notificação do adicional. A compra continua disponível em Assinatura (loja não é anúncio).
  Os cadeados também somem para quem silenciou *(decisão minha: cadeado é anúncio)*.
- O painel da plataforma (`/super-admin`) passa a mostrar adesão ao adicional e o MRR dele.

## 7. Modelo de dados (rascunho; nomes finais ficam com o builder)

- `spaces` — fase 1.
- `space_occupancies` — fase 1 (constraint de exclusão; triggers de espelhamento).
- `space_prices`, configurações do aluguel em `system_settings` (durações, passo, forma de
  pagamento, % aluno, % mensalista, prazo do racha, preço de professor, prazo da pré-reserva de festa).
- `rentals` (avulso, professor, data de mensalista) e `rental_quotas` (cotas com token, pagador
  com/sem conta, ligação com `payments`).
- `rental_series` (mensalista), `rental_coupons`.
- `event_requests` (festa: pedido, orçamento, sinal, itens) e `event_packages`.
- Colunas novas: `space_id` em `classes`, override de sessão, `dayuse_slots`,
  `dayuse_recurrences`; quadras e horário em torneios; estado do adicional em
  `platform_subscriptions`; opt-out e últimas exibições do anúncio na academia.
- Pagamentos novos entram em `payments` com tipos próprios (`court_rental`, `rental_quota`,
  `event_deposit`, `event_balance`, `rental_series`) para o caixa agrupar por origem.

## 8. Decisões tomadas na revisão do documento (minhas, para conferir)

- **Quem mexe na agenda**: dono e co-dono arrastam, editam e forçam encaixe; professor vê a
  agenda inteira e o próprio aluguel de aula particular, sem mexer no resto.
- **Desconto de aluno no racha** vale sobre o total, pela situação do **organizador** — calcular
  por cota faria o preço de cada um depender de quem mais entrou.
- **Crédito de aula não paga quadra.** Saldo em dinheiro da carteira paga (abatimento parcial,
  como no day use, porque a reserva expira e devolve o saldo).
- **Adicional cancelado ou teste vencido**: reservas e mensalidades já pagas são honradas até a
  data; nada novo é vendido; mensalista não renova; a agenda e os espaços continuam (são base).
- **Pré-reserva de festa e holds** ocupam o espaço como `active` com prazo; a liberação do
  vencido acontece no RPC que grava uma nova ocupação no mesmo espaço e numa passada do cron
  diário, para o mapa não mostrar ocupado o que já venceu (a leitura também filtra prazo vencido).

## 8.1 Decisões do plano da Fase 2A

Decisões do plano `docs/superpowers/plans/2026-12-10-quadras-fase2a-aluguel-reserva-pagamento.md`
em relação a este documento:

- **A fase 2 virou dois PRs.** O 2A entrega preço, desconto, cupom, pagamento, a página pública
  `/reservar/[slug]`, o painel do aluguel e o aluguel de balcão. O **2B** (PR separado): editor do
  mapa, maquete 3D e foto 360°. A reserva do 2A mostra a foto comum do espaço (`spaces.photo_url`).
- **Gate por cortesia até a fase 7.** O adicional nasce desligado em toda academia; o admin da
  plataforma liga "Adicional de quadras" em `/super-admin/[id]` (em `platform_subscriptions`, com
  auditoria). A fase 7 troca o interruptor por cobrança, com a MESMA checagem `hasCourtsAddon`.
- **Aluguel de balcão entra no 2A**: tocar num horário vazio da agenda abre "Novo aluguel" (espaço,
  horário, nome + WhatsApp, desconto avulso com motivo, pagar na arena ou já pago). O desconto avulso
  da dona existe **só** aqui.
- **Configuração por espaço** (liga, durações, passo, pagamento antecipado ou na arena) são colunas de
  `spaces`; o que é da academia inteira (% de aluno, horizonte) fica em `system_settings`. O §6
  listava tudo em `system_settings`, mas "por espaço" pede coluna.
- **Pagamento que chega depois do prazo do hold** vira estorno, como no day use, e não reconfirmação.
- **Comprovante de PIX enviado segura o horário** até a dona conferir (`hold_until` zerado no envio).
- **Aluguel não muda de horário nem de espaço** (trigger recusa): mover = cancelar e criar.
- **Uso de cupom volta quando a reserva cai sem ter sido paga**; cancelar reserva confirmada não devolve.
- **Aluguel de balcão sem conta não gera `payments`** (`payments.student_id` é NOT NULL): a baixa fica em
  `rentals.payment_status`/`paid_method`. **A fase 6 (caixa) tem de ler as duas fontes.**
- **Desconto não acumula: vale o maior** (aluno, cupom ou avulso); empate: aluno > avulso > cupom.
- **Os "indicadores do dia" da agenda** (pendência da fase 1) continuam fora.
- **Aluguel não se encaixa à força**: aula, day use e torneio por cima de um aluguel são recusados mesmo
  com `allowConflicts` (o dono cancela o aluguel antes em `/admin/aluguel`, que devolve e avisa).
  Encaixe sobre aula e day use segue confirmável.
- **Aula cancelada não libera o horário do aluguel**: a disponibilidade mantém a projeção da turma ativa
  com sessão cancelada (a geração a reabre), e a geração não reabre aula sobre aluguel vivo
  (`rentalBlocked`).
- **A preferência do Mercado Pago expira com o hold** (`expires` + `expiration_date_to`).

Pagamento duplicado de uma mesma reserva (mais de uma preferência para o mesmo `payments.id`) NÃO abre
estorno: o segundo pagamento colide com `unique (rental_id)` e só alerta o Sentry. Pendência, precisa de
desenho próprio.

Pendências conhecidas e adiadas: cancelamento pelo aluno de aluguel `on_site` não devolve o uso do cupom;
comprovante em análise segura o horário sem limite de tempo; enumeração de cupons por `quoteRental`
(rate limit do Firewall); estorno de aluguel expirado sem nova tentativa; professor sem leitura de aluguel
por RLS.

Pendências que sobraram do 2A: rate limit (Vercel Firewall) em `getAvailabilityAction`/`quoteRental`;
fase 6 tratar aluguel pago na arena e depois cancelado e ler as duas fontes de baixa; o estorno de day use
(`refunds.ts`) ainda conta `on_site` pago como gateway; lista de conflitos rotula aluguel só como
"Aluguel"; deadlock estreito entre o webhook e a baixa da arena (lock do espaço × lock da linha): a reserva, a baixa
e o webhook repetem UMA vez ao receber 40P01 (a mensagem "tente de novo" cobre o que persistir); `getStudentRefunds` sem filtro por aluguel.

## 9. O que fica com o builder

Nomes de tabelas/colunas/rotas finais; a biblioteca do visualizador 360; o algoritmo de
projeção dos moldes recorrentes; o formato do editor do mapa; textos das telas e mensagens de
WhatsApp; a divisão interna de cada fase em PRs menores, desde que cada fase entregue sozinha;
como o RPC de reserva se encaixa com `wallet_apply` e com o fluxo de estorno existente.

## 10. Depois (fora deste pacote por ora)

Aviso de chuva para quadra descoberta (previsão Open-Meteo) e remarcação pela regra da arena;
sugestão de preço para horário ocioso; gravação de vídeo disparada pela reserva; PIN de acesso
e refletor automático; multiunidade.
