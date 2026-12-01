# Teatro ArenaHub: material do projeto de Reels animados

| Arquivo | O que é | Vai para o projeto do Claude? |
|---|---|---|
| `00-prompt-do-projeto.md` | As instruções do projeto. | Sim, no campo **Instruções** |
| `01-base-de-conhecimento-arenahub.md` | Tudo o que o ArenaHub faz (220 funcionalidades conferidas no código), preço, jornadas, objeções e o que pode ou não ser prometido. Os links internos estão marcados "nunca publicar". | Sim, em **Conhecimento** |
| `02-biblia-da-serie.md` | Elenco, cenários, estilo visual, voz, legendas, música, hashtags, descrições e os 7 quadros fixos. | Sim |
| `03-roteiros-30-dias.md` | 90 roteiros prontos, 3 por dia, com índice. | Sim |
| `05-prompts-gemini-elenco-e-cenarios.md` | Prompt base de cada personagem, poses e cenários para o Gemini. | Sim |
| `06-lote-dia-01.md` | Os prompts completos (prontos para colar) de tudo que os 3 vídeos do Dia 01 usam. Serve também de modelo para o projeto. | Sim |
| `07-inventario-imagens.md` | A lista do que já foi gerado. **É o único arquivo que você atualiza** (marca `[x]`). | Sim, e **substitui** quando atualizar |

## Passo a passo: criar o projeto no Claude

1. Entre em **claude.ai** e abra **Projetos** > **Criar projeto**. Nome: "Teatro ArenaHub".
2. Em **Instruções do projeto**, cole o conteúdo do `00-prompt-do-projeto.md` **a partir da linha horizontal** (`---`). Não cole o título nem a frase de cima.
3. Em **Conhecimento**, anexe os arquivos `01`, `02`, `03`, `05`, `06` e `07`.
4. Abra uma conversa nova dentro do projeto e teste: "Me dá os 3 vídeos do dia 1". A resposta tem de começar pelo bloco **Imagens necessárias** e depois trazer os 3 roteiros com a ficha de montagem.

## Rotina

**Uma vez só (o elenco):** gere no Gemini as imagens do `06-lote-dia-01.md`, salve com os nomes exatos e marque `[x]` no `07`. Ari, Bia, Dona Cida, Caderninho e Caos, com as poses, e os cenários principais ficam prontos para sempre.

**Toda semana (ou todo dia):**

1. Peça ao projeto: "Me dá os 3 vídeos de amanhã" (ou "os 21 da próxima semana").
2. Leia o bloco **Imagens necessárias**. Na maioria dos dias vem "nenhuma nova"; quando aparece personagem ou cenário que ainda não existe (Rafa, pilates, piscina), vem o prompt completo de cada imagem.
3. Gere só essas no Gemini, marque no `07` e substitua o `07` no Conhecimento do projeto.
4. Mande para o Claude Code (no repositório) as imagens novas e o texto da entrega: ele monta e renderiza os MP4 no modelo em `video/`.
5. Agende no Meta Business Suite (o projeto entrega a tabela e o passo a passo para o Claude for Chrome com o pedido "Agendar a semana").

Ou seja: **o sistema não pede imagens todo dia**. Ele pede só o que falta no inventário, e isso diminui rápido: depois das primeiras semanas, quase todo vídeo sai só com imagens que você já tem.

## Quando publicar

| Horário | Vídeo | Formato |
|---|---|---|
| 7h a 9h | Dica rápida, "como funciona" | Motion graphics ou teatro curto |
| 12h a 13h | Drama: sem sistema x com ArenaHub | Teatro |
| 19h a 21h | Humor, teatro, tendência ou diferencial | Teatro, com clipe do Veo opcional |

## Modelo em código

Fica em `video/` (Remotion, fora do build do app). `cd video && npm install`, depois `npm run studio` para editar vendo o vídeo, ou `npm run render` para gerar o MP4 em `video/out/`. Hoje existe o modelo de motion graphics (`AbreACortina`); o modelo do teatro, com os personagens do Gemini, é montado quando o primeiro lote de imagens chegar.

## Manter atualizado

Quando sair funcionalidade nova, peça ao projeto um vídeo "Novidade" e acrescente na base o trecho que ele sugerir (seção 3 e "Histórico de evoluções"). Depois substitua o `01` no projeto.
