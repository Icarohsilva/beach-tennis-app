# Toolbox de ferramentas avulsas

## Contexto

Pesquisa competitiva no Opivô: menu "Ferramentas" com 7 utilidades (placar eletrônico,
scout de partida, cara ou coroa, sorteio de números, sorteio de duplas, cronômetro de
quadra, chaveamento rápido) que funcionam mesmo sem a pessoa estar vinculada a nenhuma
arena — engajamento "grátis", abre o app mesmo sem aula marcada.

## Decisões (confirmadas com o usuário)

1. **V1 com 4 ferramentas**: placar eletrônico, cara ou coroa, sorteio de duplas,
   cronômetro de quadra. Fora: scout de partida (nichado), sorteio de números (baixo
   valor), chaveamento rápido (se parece demais com o que o módulo de torneio já faz).
2. **Qualquer conta logada**, inclusive sem academia vinculada.

## Por que nenhuma tabela nova

As 4 ferramentas são utilidades de uso único, no momento — ninguém precisa reabrir um
placar de ontem ou um sorteio de duplas da semana passada. Todo estado é client-side e
efêmero (perdido ao fechar/recarregar a página), igual a uma calculadora. Sem
persistência, sem RLS novo, sem migration.

## Design

### Acesso

`app/(dashboard)/ferramentas/page.tsx` — hub simples listando as 4 ferramentas em
cards, igual ao padrão de lista que o resto do app já usa. Funciona dentro do
`(dashboard)/layout.tsx` existente, que **já** atende conta sem academia (hoje serve o
menu "visitante" — ver `BottomNav.tsx`, `VISITOR_NAV`).

**Sem mudar o `BottomNav`**: ele já está no limite de espaço documentado no próprio
código (5 itens no menu de aluno, 3 no de visitante, com folga apertada em 320px). Em vez
de um 6º/4º item, um link "Ferramentas" novo em `/perfil` — tela que existe pros dois
casos (aluno e visitante) e já funciona como "mais opções".

### 1. Placar eletrônico — `/ferramentas/placar`

A mais trabalhosa das 4. Reducer puro e testável em `lib/ferramentas/scoreboard.ts`:
ponto → game → set, regra de vantagem padrão (sem variante "sem vantagem"/golden point
configurável nesta v1 — complexidade adiada pra quando pedirem), indicador de quem está
sacando (toque pra trocar), desfazer/refazer/zerar.

**Deliberadamente separado de `lib/torneios/matchScore.ts`**: aquele valida um placar
FINAL já fechado para a classificação de um torneio; isto aqui é um contador AO VIVO,
ponto a ponto, sem torneio nem partida registrada por trás. São dois problemas
diferentes — forçar os dois na mesma abstração deixaria pior os dois.

UI: dois painéis empilhados (Dupla/Jogador A e B), número grande do ponto atual, número
menor do placar de games, bolinha indicando quem saca. Estilo navy/dourado da marca (ver
`app/globals.css` tokens), não o preto/lima que o Opivô usa.

### 2. Cara ou coroa — `/ferramentas/cara-ou-coroa`

Animação de moeda girando (CSS), resultado aleatório (`Math.random() < 0.5`). Sem lógica
nova de domínio.

### 3. Sorteio de duplas — `/ferramentas/sorteio-duplas`

Campo de texto (um nome por linha) → embaralha com Fisher-Yates simples → mostra as
duplas formadas, e quem sobrou de fora se o total for ímpar. **Não** reaproveita os
algoritmos de sorteio de `lib/torneios/schedule/` (regra de gênero, minimizar parceiro
repetido etc.) — isso é o informal e rápido, de propósito mais simples que o sorteio
sério de torneio.

### 4. Cronômetro de quadra — `/ferramentas/cronometro`

Cronômetro (iniciar/pausar/zerar) com aviso de rodízio a cada N minutos configurável
(input numérico simples): ao bater o intervalo, pisca a tela e chama
`navigator.vibrate()` quando disponível (silencioso onde o navegador não suporta — sem
checagem de feature-detection extra além do optional chaining).

## Fora de escopo

- Scout de partida, sorteio de números, chaveamento rápido (ficam para uma rodada
  futura, se fizerem falta).
- Qualquer persistência (histórico de placares, de sorteios).
- Item novo no `BottomNav`.
- Variante de pontuação "sem vantagem" no placar eletrônico.

## Testes

- `lib/ferramentas/scoreboard.ts` ganha `.test.ts`: ponto normal, vantagem/deuce, fechar
  game, fechar set, desfazer.
- Sorteio de duplas: função de embaralhar em pares testada separadamente (distribui
  sempre em pares de 2, sobra só quando ímpar).
- Sem teste de integração — tudo client-side, sem banco envolvido.
