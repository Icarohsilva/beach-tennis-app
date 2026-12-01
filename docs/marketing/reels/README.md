# Teatro ArenaHub: material do projeto de Reels animados

| Arquivo | O que é |
|---|---|
| `00-prompt-do-projeto.md` | Instruções para colar no Projeto do Claude que gera os vídeos. |
| `01-base-de-conhecimento-arenahub.md` | Tudo o que o ArenaHub faz (220 funcionalidades conferidas no código), preço, jornadas, objeções, regras do que pode e não pode ser prometido e links (internos marcados como "nunca publicar"). |
| `02-biblia-da-serie.md` | Elenco, cenários, estilo visual, voz, legendas, música, hashtags, fórmulas de descrição e os 7 quadros fixos. |
| `03-roteiros-30-dias.md` | 90 roteiros prontos, 3 por dia, a partir de 30/11/2026. |
| `05-prompts-gemini-elenco-e-cenarios.md` | Prompts para o Gemini gerar o elenco (com poses) e os cenários que o modelo de vídeo anima. |
| `06-lote-dia-01.md` | Os prompts completos (prontos para colar) de tudo que os 3 vídeos do Dia 01 usam, com a lista de arquivos. |

## Como montar o Projeto no Claude

1. Crie um projeto novo (ex.: "Teatro ArenaHub").
2. Em **Instruções**, cole o conteúdo do `00-prompt-do-projeto.md` (a partir da linha horizontal).
3. Em **Conhecimento**, anexe os arquivos `01`, `02`, `03` e `05`.
4. Peça: "Me dá os 3 vídeos de hoje".

## Quando publicar

| Horário | Vídeo | Formato |
|---|---|---|
| 7h a 9h | Dica rápida, "como funciona" | Motion graphics ou teatro curto |
| 12h a 13h | Drama: sem sistema x com ArenaHub | Teatro (personagens do Gemini animados no código) |
| 19h a 21h | Humor, teatro, tendência ou diferencial | Teatro, com clipe do Veo opcional |

Rotina sugerida: uma vez por semana, gerar os 21 vídeos da semana e agendar todos no Meta Business Suite (dá para pedir ao Claude for Chrome com o passo a passo que o projeto entrega, confirmando cada post).

## Produzir os vídeos

Primeiro, uma vez só: gere no Gemini o elenco (com poses) e os cenários com os prompts do `05` e guarde os arquivos com os nomes indicados lá. Depois, para cada vídeo, o projeto entrega a ficha de montagem e o vídeo é renderizado pelo modelo em código.

### Modelo em código

O modelo fica em `video/` (Remotion, fora do build do app). `cd video && npm install`, depois `npm run studio` para editar vendo o vídeo, ou `npm run render` para gerar o MP4 em `video/out/`. Os textos de cada vídeo ficam nas listas no topo de `video/src/AbreACortina.tsx`.

## Manter atualizado

Quando sair funcionalidade nova, peça ao projeto um vídeo "Novidade" e acrescente na base o trecho que ele sugerir (seção 3 e "Histórico de evoluções"). Depois reanexe o `01` atualizado no projeto.
