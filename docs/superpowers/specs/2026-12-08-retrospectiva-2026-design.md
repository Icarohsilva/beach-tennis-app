# Retrospectiva 2026 (estilo "Wrapped")

**Data:** 2026-12-08
**Status:** fase 1 implementada

Legenda: **[pedido]** foi dito ou aprovado por quem pediu; **[call]** é decisão minha,
com o motivo, para ser corrigida na leitura.

## 1. Intenção

Dar ao aluno, ainda em dezembro, uma retrospectiva da frequência dele na arena em
cartões verticais animados, e cada cartão vira uma imagem 9:16 para o Stories. Dar ao
dono o equivalente: "o ano da sua arena". Usa só o que já está gravado, sem coleta nova.

O foco **[pedido]** é a frequência: **check-ins realizados, presenças confirmadas e
quantidade de treinos**. Liga, torneios e day use estavam no pedido original e entram
depois (seção 8).

O porquê de negócio não foi dito além disso. **[call]** A premissa de trabalho é que o
cartão compartilhado faz o aluno mostrar a arena (e o app) na rede social e reforça o
hábito de treinar. Nada abaixo depende de a premissa estar certa.

## 2. Metas, não-metas e anti-metas

**Metas**
- Aluno com treinos suficientes abre `/retrospectiva` e percorre um deck de cartões.
- Cada cartão gera um PNG 1080×1920 compartilhável pela folha do celular.
- Dono vê `/admin/retrospectiva` com os mesmos três números somados da arena.
- Sem migração, sem coleta nova, no ar em dezembro.

**Não-metas (nesta entrega)**
- Cartões de Liga, torneios e day use (fase 2).
- Percentil ou ranking contra colegas ("top 10% da arena"): precisa de varredura da
  arena a cada abertura e é ruidoso em arena pequena.
- Soma entre arenas: vale a academia ativa, como crédito e carteira.
- Retrospectiva de dependente sem login.
- Página pública ou prévia de link (OG) da retrospectiva.
- Congelar os números em 1º de janeiro (seção 7).
- Abrir o Stories já carregado: a web não faz isso (seção 5).

**Anti-metas** (falhas mesmo que "funcione")
- Número que contradiz o que o app já mostra (home, relatórios).
- Nome de terceiro (parceiro, adversário, outro aluno) em imagem compartilhável.
- Cartão constrangedor para quem treinou pouco.
- Prometer "ano inteiro" quando a base confiável começa em 22/07.
- Imagem quebrada ou sem fonte no iPhone.

## 3. Definições dos números

Todas **[pedido]**, exceto onde marcado.

**Janela [call]:** de `ATTENDANCE_TRACKING_START` (2026-07-22, `lib/utils/attendanceReport.ts`,
o mesmo corte dos relatórios) até o menor entre hoje (BRT) e 2026-12-31. O app tem
presença gravada desde junho, mas os próprios relatórios só confiam a partir de 22/07.
Por isso o título é **"Seu 2026 na {arena}"** e a legenda diz o período ("22 jul a 8 dez"),
nunca "seu ano".

| Número | Regra | Fonte |
|---|---|---|
| **Presenças confirmadas** | linhas com status `present`, qualquer origem (professor, app, Wellhub/TotalPass), em sessões da arena na janela | `attendance` ⨝ `class_sessions` |
| **Check-ins realizados** | confirmações do aluno pelo app com GPS **validado** + check-ins de Wellhub/TotalPass, **com ou sem aula ligada**. Pendentes e recusadas ficam de fora. Conta eventos (linhas) [call] | `self_checkins` (`status='validated'`) + `checkins` |
| **Treinos** | **dias distintos** com ao menos uma presença, check-in validado ou check-in de parceiro | união das três fontes, deduplicada por data |

- Por que três números diferentes: em produção, das 1.276 presenças, 825 são do professor,
  240 do app e 211 do Wellhub. Dos 802 check-ins de parceiro, **555 não têm aula ligada**
  e nunca viram presença; sem eles, quem treina por Wellhub apareceria com metade do ano.
- Check-in e presença do mesmo treino não se somam: por isso "treinos" conta dias.
  Dois treinos no mesmo dia valem 1, como `countDistinctCheckinDays` já faz na home
  (spec 2026-07-29-checkin-diario-unico).
- Datas são as já gravadas (`session_date`, `checkin_date`), sem conversão de fuso.
- Derivados baratos, das mesmas linhas **[call]**: dia da semana favorito, horário
  favorito (só onde há aula ligada; check-in avulso não tem hora), mês mais forte e maior
  sequência de semanas seguidas com treino. `computeStreakWeeks` (`lib/liga/streak.ts`)
  mede a sequência **atual**, não a maior da janela, então a maior é função nova.
- **Piso [call]:** `MIN_TREINOS = 3`. Abaixo disso a entrada na home não aparece e a rota
  mostra um estado vazio gentil. "Você treinou 1 vez" num cartão compartilhável não
  serve a ninguém. Em produção, a mediana é de 8 presenças e 35 de 79 alunos passam de 10.
- **Escopo [call]:** academia ativa (`getActiveOrgId`). Quem treina em duas arenas troca
  de arena e vê a outra.

## 4. Experiência do aluno

- **Entrada [call]:** card na `/home` ("Sua retrospectiva 2026"), visível do deploy até
  2027-01-31 e só para quem passa do piso. Datas e piso em constantes num arquivo só.
- **Rota:** `app/(dashboard)/retrospectiva/page.tsx` + `loading.tsx` (convenção do projeto),
  `export const dynamic = 'force-dynamic'`.
- **Deck da fase 1** [call], cada item é um cartão que só existe se tiver dado:
  1. Abertura: "Seu 2026 na {arena}", nome, período.
  2. Treinos: o número grande, contado na tela.
  3. Presenças confirmadas e check-ins realizados, com uma linha dizendo a diferença
     ("check-in: você avisou que chegou. Presença: confirmada na chamada").
  4. Seu ritmo: dia da semana e horário favoritos.
  5. Mês mais forte e maior sequência (a sequência só se for de 2 semanas ou mais).
  6. Resumo: os três números, logo e nome da arena. É o cartão feito para compartilhar.
- Navegação à la Stories: toque avança e volta, barras de progresso no topo, avanço
  automático curto e pausa ao segurar. Respeita `prefers-reduced-motion`.
- Visual: tema azul-marinho do app com as cores da arena (`brand_color`, logo). O
  desenho fino dos cartões fica com o construtor, com revisão por captura de tela
  (seção 12).

## 5. Imagem e compartilhamento

Abordagem escolhida **[pedido: opção A]**: o servidor gera o PNG com `next/og`
(`ImageResponse`).

- Rota `app/api/retrospectiva/card/[card]/route.tsx`, runtime Node, 1080×1920.
- **Autenticação própria:** o `middleware.ts` exclui `/api` do matcher, então a rota usa
  `getAuthUser`/`getActiveOrgId` e **não recebe id de aluno na URL**. Só se gera o
  cartão de quem está logado.
- **Uma só fonte de números e textos:** uma função pura devolve a lista de cartões
  (`{ kind, título, número, legenda }`). A tela e o template da imagem renderizam a
  partir dela, para a tela e o PNG nunca divergirem. São dois templates (a imagem só
  entende um subconjunto de CSS), um conteúdo.
- **Fonte:** o `next/font` do app não serve ao `ImageResponse`, que precisa do arquivo.
  Embutir Sora estática (TTF/OTF/WOFF; fonte variável e WOFF2 não funcionam) e incluí-la
  em `outputFileTracingIncludes`, como já é feito para o modelo do Tesseract: o rastreador
  da Vercel não enxerga arquivo lido por `fs`.
- **Cores:** `brand_color` da arena resolvido para hex no servidor (a imagem não lê
  variável CSS). Logo ausente ou que falha cai para o nome da arena em texto.
- **Privacidade:** a imagem leva só o próprio aluno. Nenhum nome de terceiro.
  Rodapé discreto "ArenaHub" no padrão do `PoweredBy` **[call]**.
- **Botão Compartilhar:** busca o PNG, e com `navigator.canShare({ files })` chama
  `navigator.share({ files })`. Sem suporte, vira "Baixar imagem". Cancelar a folha
  não é erro (mesmo tratamento de `ShareDayUse.tsx`). Na folha o aluno escolhe
  Instagram e depois Stories; a web não consegue abrir o Stories já carregado.
- **Cache [call]:** `private`, curto. Os números mudam até 31/12.

## 6. O ano da arena (dono)

- **Rota:** `app/(admin)/admin/retrospectiva/page.tsx` + `loading.tsx`, item no menu de
  `app/(admin)/layout.tsx`, nova `AdminArea` `'retrospectiva'` em `lib/org/permissions.ts`,
  **só dono [call]** (o pedido foi "para o dono", e o professor não precisa publicar
  resultado da arena).
- **Conteúdo:** os mesmos três números somados (treinos = soma dos treinos de cada
  aluno, ou seja, aluno-dia), alunos que treinaram, aulas realizadas, mês mais cheio,
  dia da semana e horário mais cheios e turma mais frequentada.
- **Definições [call]:** "alunos que treinaram" conta quem tem ao menos 1 treino na
  janela, **inclusive quem foi arquivado depois** (é retrospectiva, não cadastro ativo).
  "Aulas realizadas" são as sessões da janela com ao menos 1 presença confirmada.
  O piso de 3 treinos é do aluno, não da arena: o painel do dono mostra os números
  mesmo numa arena pequena.
- **Nomes [call]:** a tela do dono pode listar os 5 mais assíduos (ele já vê nomes no
  painel). A **imagem para compartilhar nunca traz nome de aluno.**
- **Cálculo:** leituras paginadas com `fetchAllPages` (presença, `self_checkins`,
  `checkins` da janela) reduzidas por função pura. Sem cache na v1.
- Imagem pela mesma rota, com o mesmo critério de autenticação, exigindo dono.

## 7. Números ao vivo, sem retrato congelado **[pedido]**

Calculado na abertura, sem tabela nova. Os cartões levam a data ("até 8 dez"). Como a
janela termina em 31/12, depois de 1º de janeiro os números se estabilizam sozinhos e o
retrato congelado deixa de ser necessário. Só mudariam por correção retroativa de
presença. Se isso incomodar, congelar em janeiro é uma tabela e um cron, depois.

## 8. Entrega em fases **[pedido]**

**Fase 1 (dezembro):** biblioteca pura com testes, leitura do aluno e da arena, deck,
rota de imagem e compartilhamento, card na home, painel do dono, documentação em `CLAUDE.md`.

**Fase 2 (em seguida):** cartões de Liga (pontos do período somando temporadas, divisão
final, medalhas, elogios recebidos; só em arena com Liga ligada e respeitando
`liga_opted_out`), de torneios (partidas, vitórias e parceiros via `lib/torneios/playerStats.ts`;
nomes só na tela, nunca na imagem) e de day use. Cada um é uma função que devolve `null`
sem dado, então não muda o encanamento. Dado real hoje: 24 alunos com partida confirmada
e 4 com day use, então o ganho no lançamento seria pequeno.

## 9. Abordagens consideradas

**Imagem**
- **A) Servidor com `next/og` (escolhida).** PNG igual em qualquer celular, sem
  dependência. Custo: dois templates e a fonte embutida.
- **B) Navegador com `html-to-image`.** Imagem fiel ao cartão animado, mas o Safari do
  iPhone costuma errar fonte e degradê, e o Stories é majoritariamente iPhone.
- **C) Canvas à mão.** Funciona em todo navegador, mas o cartão é desenhado duas vezes
  e sem ferramenta de layout.

**Números**
- **Ao vivo (escolhido)** contra **retrato congelado**: o congelado não serve para
  lançar antes do fim do ano, e a janela fechada em 31/12 já estabiliza o resultado.

## 10. Restrições do projeto

`CLAUDE.md` vale integralmente. Os pontos que esta feature toca:
- Identidade e academia só pelos helpers memoizados de `lib/supabase/server.ts`.
  Nunca `supabase.auth.getUser()` direto e nunca `@supabase/supabase-js` direto.
- Toda leitura que cresce com a arena passa por `fetchAllPages` (teto de 1.000 linhas
  que não dá erro) e `chunk` em `.in(...)`.
- Toda página nova nasce com `loading.tsx` (`PageLoading`).
- Botões pelo `components/ui/Button`, confirmação por `useConfirm`, nunca nativos.
- Piso de 320 px: cartões testados em 320/375/414 (a bancada `test:responsive`
  ganha uma fixture), e todo grid com `sm:`/`md:` declara `grid-cols-1`.
- Testes Vitest ao lado do código. Rodar `npm run lint`, `npm run test:run` e
  `npm run build` antes de dar por pronto.

## 11. Riscos e verificações iniciais

- **`next/og` não foi exercitado neste ambiente** (sem `node_modules`). O primeiro passo
  do plano é um spike: PNG com a fonte, em runtime Node, num preview da Vercel. Se
  falhar, recua-se para a opção C.
- **Compartilhar arquivo no iPhone** exige gesto do usuário e `canShare`; validar em
  aparelho real. A reserva é o download.
- **Custo do painel do dono** cresce com as linhas da arena. Hoje são milhares, o que é
  trivial; se uma arena passar de dezenas de milhares, vira RPC ou cache.
- **Número que não bate com outra tela.** Os testes cobrem o cenário Wellhub (check-in
  sem aula), dois treinos no mesmo dia, check-in pendente e aluno só com presença do professor.

## 12. Deixado ao construtor

Layout e animação de cada cartão (dentro do tema do app e das zonas seguras do Stories),
textos finos em pt-BR, nome dos arquivos além dos citados, como resolver `brand_color`
para hex, estrutura dos testes da rota de imagem, e a função da maior sequência de semanas.

## 13. Notas da implementação (fase 1)

Desvios e decisões que o texto acima não prevê; o corpo da spec ficou como foi aprovado.

- A rota da imagem é `app/api/retrospectiva/card/[kind]/route.tsx` (o parâmetro é `kind`, não
  `[card]` como na seção 5). Responde 401 sem sessão, 403 para `?escopo=arena` sem dono e 404 abaixo
  do piso ou para `kind` fora do deck do escopo. O cache é `private, max-age=60`: o `ImageResponse`
  sairia `public, immutable` por um ano. Se o Satori recusar a logo, a rota tenta de novo sem ela.
- O painel do dono (seção 6) é uma grade de 5 cartões parados, cada um com o seu Compartilhar, e não
  um deck como o do aluno (`RetroCardView layout="grid"`, medidas em `cqw`).
- O deck do aluno sobe por portal e isola o fundo (`RetroStage`: `inert`, foco e toque), por causa do
  `PullToRefresh` do app instalado. Nada disso estava no desenho.
- As constantes (`RETRO_WINDOW_START`, `RETRO_YEAR_END`, `ENTRY_UNTIL`, `MIN_TREINOS`,
  `MIN_STREAK_WEEKS`) estão em `lib/retrospectiva/period.ts`; a primeira reexporta
  `ATTENDANCE_TRACKING_START`.
- O spike da seção 11 foi feito localmente (`next/og` com Sora em runtime Node, e o `.nft.json` do
  build lista as duas fontes). **Pendente, manual:** ver o PNG num preview da Vercel e o
  compartilhamento num iPhone real, que o ambiente de desenvolvimento não tem.
