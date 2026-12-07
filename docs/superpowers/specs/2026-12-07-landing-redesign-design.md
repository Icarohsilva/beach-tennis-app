# Landing page — redesign visual e reposicionamento — Design

Data: 2026-12-07

## Contexto

A landing (`app/page.tsx` + `app/landing.module.css`, ~940 linhas de CSS) está correta e
funciona, mas foi escrita para um alvo que deixou de ser o alvo. Ela abre confrontando o
caderninho e o grupo de WhatsApp — isto é, fala com um dono de arena que nunca teve sistema.

O alvo passou a ser o contrário: **dono de arena que já paga por um sistema e sabe comparar.**
Isso é tirar cliente de concorrente, não converter amador. E muda o argumento central: gestão de
aula todo sistema promete; engajamento do aluno (Liga, torneios, pontuação), não.

Há um segundo leitor, e ele é parte do objetivo: o dono da empresa onde o autor trabalha, lendo a
mesma página para decidir se isto é produto ou projeto paralelo. Para ele o acabamento **é** o
argumento — ele não vai medir MRR, vai bater o olho. Uma página só atende os dois, porque os dois
querem a mesma coisa: profundidade e cara de produto financiado.

Referência de inspiração trazida pelo autor: `sistemawebquadras.com.br`, aberta em browser e
analisada em screenshot (não por texto — o visual dela só existe depois do JS).

## O problema de tradução

O relevo da referência são cinco dispositivos concretos:

1. Um objeto 3D flutuando com sombra projetada de verdade (uma placa de gramado com corte de
   terra, pairando sobre o gradiente).
2. Recorte de pessoa sobre uma forma chapada da marca.
3. Cards-satélite: cartões brancos pequenos, sombra difusa, espalhados ao redor do sujeito.
4. Cards que cruzam a fronteira entre duas seções.
5. Colagem de fotos reais em placas arredondadas, inclinadas, empilhadas em profundidades
   diferentes.

**Os cinco dependem de fundo claro.** Sombra escura sobre branco lê como profundidade na hora.
Sobre `#0b1b33`, sombra preta é invisível. Copiar a técnica ao pé da letra exigiria clarear a
página — o que briga com o Design System (CLAUDE.md §Design System) e com o app inteiro atrás do
login, que é escuro.

A saída, decidida com o autor: **a página segue toda escura e a profundidade vem de luz
modelada**, não de sombra sobre claro. Um refletor único, acima e à esquerda — que é,
literalmente, o assunto do produto: a arena à noite.

## Objetivos

- Parecer um sistema grande e maduro para quem **já entende de sistema**.
- Pôr Liga, torneios e contagem de pontos no centro do argumento, não como bônus.
- Trazer relevo/profundidade real a hero, cards de recurso e card de preço.
- Trazer cenário real (foto de quadra/jogo) para o lugar hoje ocupado só por mockup abstrato.
- Mostrar as integrações Wellhub/TotalPass com tratamento 3D.

## Não-objetivos

- Mudar planos, tiers ou regra de negócio **dentro deste trabalho**. Duas coisas saíram daqui
  para fora de propósito: o preço passou a R$ 69,90 (commit próprio, `PLATFORM_PLAN`), e a Liga
  nascer ligada em academia nova virou tarefa separada (§Decisão 15).
- Mexer em rota, autenticação, banco ou em qualquer coisa atrás do login.
- Trocar as famílias tipográficas (Sora + Inter são as do app; trocar dessincroniza o produto e
  custa carregamento).
- Clarear a página, mesmo em seções isoladas.

## Anti-objetivos

O que faria isto fracassar mesmo funcionando:

- **Estampar número de tração.** Hoje é 1 arena e 50 alunos. Banda de métricas joga contra nos
  dois leitores: quem compara sistemas lê "1 arena" como risco, e quem avalia sociedade não
  precisa que lhe contem — vai perguntar. Número inflado numa página que chega a um sócio em
  potencial destrói a conversa que a página existe para abrir. **Não há bloco de números.**
- **Trocar um template por outro.** Dark + um acento é um default tão batido quanto o atual. Se o
  resultado for "cards iguais com o mesmo raio e a mesma sombra cinza", o trabalho falhou mesmo
  entregando relevo.
- **Falar em abstrato.** "Gestão completa", "tudo num app só" é linguagem de sistema iniciante. A
  credibilidade aqui vem de especificidade: a regra na tela.

## Restrições

- Piso de 320px (CLAUDE.md §Responsividade). Todo grid com `sm:`/`md:` declara `grid-cols-1`.
- `prefers-reduced-motion` respeitado; nenhuma animação essencial à leitura.
- Sem dependência nova. Sem WebGL/Three.js — `QuadraViva` já documenta por que canvas 2D venceu
  Three.js aqui (23 MB para a mesma imagem, público no 4G da quadra).
- **Não existem os logos do Wellhub e do TotalPass no repositório**, e marca de parceiro tem regra
  de uso própria. O bloco nasce com placeholder marcado, dimensionado para receber o arquivo
  oficial depois.
- A página é Server Component; o que precisar de estado continua em `app/_landing/*` com
  `'use client'`.

## Abordagens consideradas

**1. A página é o sistema rodando.** Cada seção é uma superfície real do app montada em HTML/CSS
(não print): o painel da arena no hero, a tela da Liga com divisões e pesos reais, o check-in do
Wellhub chegando, a chave do torneio. O relevo serve a isso — cada tela é uma placa elevada,
iluminada de cima, com as peças se sobrepondo. A prova é a especificidade: dá para ler a regra na
tela. Custo: a mais cara em CSS, cada "tela" vira componente.

**2. Vender a plataforma, não as telas.** Página institucional: módulos como sistema, diagrama de
integrações, multi-tenant, LGPD. Custo baixo, convence por checklist — mas é exatamente o template
SaaS enterprise que o autor quer deixar. Convence a cabeça e não o olho, e o olho é metade do
objetivo.

**3. A arena viva.** Foto grande, Liga e torneios como coração, o app como o que faz a comunidade
girar. Bonita e diferente, mas para quem já tem sistema soa rasa: ele procura a gestão e não acha.

**Escolhida: 1**, com a fotografia da 3 como atmosfera e os sinais da 2 como faixa discreta, nunca
como seção. Motivo: é preciso parecer grande sem ter número, e a única coisa que faz isso
honestamente é mostrar o sistema de perto. A 2 iguala aos grandes em vez de superá-los; a 3 foge
da briga que o autor escolheu comprar.

## O sistema de profundidade — "Luz de quadra"

Uma só fonte de luz, acima e à esquerda. A regra que faz tudo ler como um ambiente: **o brilho
fica sempre na aresta de cima, a sombra sempre embaixo e um pouco à direita.** Nada recebe sombra
igual nos quatro lados — esse borrão `rgba(0,0,0,.1)` uniforme sob cada card é justamente o visual
genérico que se quer abandonar.

Cores (identidade intacta, estendida para baixo para a sombra ter onde cair):

```
--pit       #06101f   novo: o fundo do fundo
--base      #0b1b33   página (bg-surface)
--plate     #13284a   placa elevada (bg-surface-card)
--plate-hi  #1b3560   topo da placa / hover
--sand      #d9b98c   luz de borda e acento (brand-400)
--sand-deep #a8834f   fim escuro do gradiente (brand-500)
```

Elevação em três degraus; cada um é ambiente + contato + brilho de topo:

| Degrau | Onde | Composição |
|---|---|---|
| `lift-1` | chips, pills, tags | `inset 0 1px 0 #fff1f` · `0 2px 4px` · `0 8px 20px` |
| `lift-2` | cards de recurso, passos | `lift-1` + `0 18px 40px` |
| `lift-3` | placa do hero, card de preço | `lift-2` + `0 40px 80px` + rim areia no topo |
| `well` | nicho do ícone (o toque soft-UI) | `inset 0 2px 6px` + `inset 0 -1px 0 #fff0a` |

**O raio codifica a elevação** (10 / 18 / 28px), em vez de um raio só em tudo. Isso é o que
impede o resultado de virar o "kit de cards SaaS".

## Decisões

1. **Sai o pill do hero.** `PLATAFORMA DE GESTÃO PARA ACADEMIAS E ESCOLAS ESPORTIVAS` some —
   pedido direto do autor, apontado em screenshot.

2. **Sai o confronto.** A headline deixa de citar caderninho e grupo de WhatsApp. A nova fala do
   que o app faz, para quem já tem sistema.

3. **A seção "Problema" é substituída, não removida.** Hoje ela é "você reconhece isso?" com três
   dores do amador. No lugar entra **o diferencial** — Liga, torneios e pontuação. É troca, não
   adição: a página não cresce em número de seções.

4. **O conteúdo da Liga é o real, não decorativo.** Divisões Bronze → Prata → Ouro → Diamante
   (`lib/liga/divisions.ts`); pesos presença 10, semana seguida 5, inscrição em torneio 30,
   vitória 50 (`DEFAULT_LIGA_WEIGHTS`); medalhas com os nomes do catálogo ("Pegando o ritmo",
   "Century", "Querido da quadra", `lib/liga/medals.ts`). Se o default mudar no código, a landing
   fica desatualizada — ver §Risco conhecido.

5. **Integrações em 3D de CSS, sem imagem e sem biblioteca.** Duas placas de parceiro inclinadas
   em perspectiva real (`perspective` + `transform-style: preserve-3d`), flutuando sobre a placa
   do painel de presença, com o check-in descendo de uma para a outra e a sombra de cada uma
   caindo na de baixo. Abaixo de 640px e sob `prefers-reduced-motion` a perspectiva é desligada e
   o bloco vira empilhamento plano — `preserve-3d` com `backdrop-filter` é caro em Android de
   entrada, e os dois nunca aparecem juntos no mesmo contexto.

6. **Foto real entra como atmosfera, não como herói.** `public/landing/hero.jpg` (turma de beach
   tennis na areia, hoje sem uso no repositório) entra atrás da placa do hero, escurecida e com
   máscara, de modo que o objeto iluminado continue sendo a interface. O mockup de celular não
   sai: passa a se sobrepor à placa do painel, que é o que cria camada.

7. **Saem os três emojis flutuantes do hero** (🎾🏆🏐, `.floatEmoji`). Emoji animado flutuando é
   o sinal mais barato de produto amador na página — briga de frente com o objetivo.

8. **Saem os `→` colados no texto dos botões** e os rótulos em CAIXA ALTA espaçada acima de cada
   título (`.labelUp`, `.eyebrow`). Os dois são marcas de template genérico. O rótulo vira uma
   linha de quadra em areia + texto em caixa normal; as palavras permanecem. *(Decisão do
   implementador, marcada como tal: o autor pediu o corte no hero; estender ao resto é extensão
   coerente com "mudar tudo na página".)*

9. **Gradiente de uma palavra por headline (`.hl`) fica em um lugar só**, no hero. Repetido em
   toda seção é tell de página gerada. *(Decisão do implementador.)*

10. **Preço deixa de ser ancorado no barato.** O valor permanece. Saem a comparação com aula
    avulsa, o `~R$ 1,66/dia` e o tom de "pode entrar que é baratinho". Quem já paga por sistema lê
    preço baixo como produto raso. **Isto não muda o preço nem o contrato** — só a vitrine. A
    letra miúda do Contrato de Assinatura continua, por obrigação.

11. **Movimento: um momento orquestrado, não fade-up em toda seção.** Hoje quase toda seção está
    embrulhada em `Reveal`, que é o default genérico. O `Reveal` permanece no componente mas é
    aplicado só onde ganha. *(Decisão do implementador.)*

12. **Tipografia: mesmas famílias, tratamento novo.** Escala mais firme, tracking mais fechado no
    display, hierarquia por peso e tamanho em vez de por cor.

13. **A página responde "e os meus dados?" com onboarding assistido, não com importação.** A
    objeção central de quem troca de sistema não tinha resposta no desenho. Não existe importação
    de alunos no repositório (só exportação CSV no super-admin), e o FAQ atual responde isso na
    moldura do caderninho, que a Decisão 2 aposenta. A página promete **"a gente monta a sua
    arena com você"** — cadastro de turmas e horários junto com o dono. Nunca promete trazer os
    dados do sistema antigo: isso seria compromisso operacional sem ferramenta. Construir
    importador é projeto à parte, não entra aqui.

14. **A metade do aluno encolhe para faixa, não é cortada.** A seção "Para alunos" é hoje o único
    caminho da landing para o funil de aula experimental (`createTrialBooking` na vitrine da
    arena), que está vivo. Cortá-la mataria o funil em silêncio; mantê-la inteira divide a página
    ao meio justo onde ela precisa convencer um comprador técnico, e os números "Grátis / Sem
    compromisso" gritam barato numa página que parou de vender barato (Decisão 10). Vira **faixa
    curta com link para `/arenas`**: o funil continua, o pitch para de ser diluído. O item
    `#alunos` do menu acompanha.

15. **A Liga nasce ligada em academia nova — em tarefa separada.** `system_settings.liga_enabled`
    é default desligado, então a arena que cria conta no mês grátis não vê Liga nenhuma até
    alguém ligar em Configurações. Com a Liga virando o argumento central, isso faria a página
    prometer o que o teste não entrega — e esse é justamente o comprador que vai testar. A
    mudança de default **não é feita neste trabalho**: é regra de negócio, vai em tarefa própria.
    A página escreve a Liga como recurso do produto, sem hedge de "opcional".

## Decisões do implementador

Pontos que o revisor do documento levantou e que foram resolvidos sem o autor, listados aqui para
ele poder contestar:

- **Os tokens de profundidade ficam locais da landing**, no `:root` do próprio módulo CSS, não em
  `globals.css` nem no `tailwind.config.ts`. Promovê-los alcançaria toda tela logada, o que os
  não-objetivos proíbem, e transformaria a validação em "regredir o app inteiro". Custo aceito:
  a landing fica com um vocabulário de superfície mais rico que o do app.
- **O bloco 3D é só do Wellhub.** O autor pediu Wellhub nominalmente, e é o único parceiro com
  webhook de entrada (`/api/webhooks/wellhub`); `/admin/integracoes` só trata dele. O TotalPass é
  eixo de cobrança (`memberships.partner`) e parceiro de day use, não integração de entrada.
  Duas placas simétricas anunciariam paridade que não existe, e é o primeiro bloco que um
  comprador que entende de sistema vai testar. O TotalPass continua citado onde já é citado.
- **Três superfícies novas, não seis.** Hero (painel da arena), Liga, check-in Wellhub. A chave de
  torneio não vira superfície própria: entra como peça dentro da seção do diferencial. O
  `LiveDemo` permanece e é reaproveitado — ele já é um artefato de superfície do app.
- **`QuadraViva` fica, e passa a ser a única camada de fundo do hero.** Saem o `heroBg` de
  gradiente e o `heroNoise`: com a foto e a placa iluminada entrando, seriam quatro camadas
  disputando a vista que carrega o argumento inteiro. A quadra fica porque a geometria dela é a
  mesma do convite impresso entregue nas arenas, e essa continuidade está documentada no
  componente.
- **A bolha do WhatsApp (`WhatsAppChat`) e o `StickyCta` ficam**, restilizados. São da mesma
  família de tell que os emojis da Decisão 7, mas a bolha é canal de lead vivo: cortar é decisão
  comercial, não de acabamento.
- **A faixa de sinais de plataforma só afirma o que o repositório prova**: multi-tenant, webhook
  do Wellhub, Mercado Pago e PIX, exportação de dados. Não afirma LGPD, backup, uptime nem tempo
  de resposta de suporte — são compromissos que não dá para verificar no código. A faixa aponta
  para as páginas legais que já existem (`LegalFooterLinks`) em vez de asseverar.
- **Nada é mergeado com placeholder de logo visível.** O bloco do Wellhub nasce na branch com o
  espaço dimensionado e marcado; a mescla espera o arquivo oficial. Para o segundo leitor, um
  placeholder à vista é pior que bloco nenhum.

## O que fica para quem implementa

- A redação exata das novas headlines e subtítulos, dentro da direção fixada aqui (falar do app,
  sem confronto, específico em vez de abstrato).
- A escolha de quais fotos de `public/auth-backgrounds/` entram além de `hero.jpg`, e o
  enquadramento de cada uma.
- A decomposição em componentes dentro de `app/_landing/` (hoje: `LiveDemo`, `QuadraViva`,
  `Reveal`, `StickyCta`, `WhatsAppChat`).
- Se `landing.module.css` deve ser quebrado em arquivos por seção. Hoje são 939 linhas; o redesign
  cresce isso.

## Risco conhecido

Os números da Liga na landing (10/5/30/50) são **cópia** dos defaults de
`DEFAULT_LIGA_WEIGHTS`, não leitura. A academia pode sobrescrever os pesos em
`system_settings`, e o default pode mudar no código — nos dois casos a landing passa a prometer
uma régua que não é a de ninguém em particular. É aceito de propósito: a landing descreve o
sistema de fábrica, não a configuração de uma arena. Se o default mudar, este arquivo e a landing
mudam junto.

## Validação

- `npm run build` e `npm run lint` limpos.
- Screenshot antes/depois em 320px, 375px e 1440px (o antes já está capturado).
- Nenhum elemento estourando a viewport nas três larguras (mesma medição de `tests/overflow.ts`).
- `npm run test:responsive` verde (bancada de fixtures; a landing não está nela, mas os
  componentes compartilhados sim).
- `/` faz parte de `PUBLICAS` em `tests/responsive-rotas.spec.ts` — rodar essa rota.
