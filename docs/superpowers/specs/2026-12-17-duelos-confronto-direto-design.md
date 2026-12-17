# Duelos: confronto direto (design curto)

**Intenção.** Dar graça ao duelo: ver quantas vitórias e derrotas se tem contra cada pessoa ("Rafa: 5 x 2"). Fase 1 de três (2: foto do perfil nos confrontos; 3: cartão de compartilhar, no molde da Retrospectiva).

**Achado.** `getDuelHistory` (features/duelos/rankingQueries.ts) já devolve `byOpponent` (vitórias e derrotas por adversário; ignora cancelado, expirado e contestado; quem saiu vira "Jogador removido"). Nenhuma tela o usa. Falta a tela e a lista dos últimos jogos de um par.

**Abordagens.** (a) só ler `getDuelHistory` e listar: não dá os jogos de cada par; (b) tabela/view nova de confrontos: dado derivado a mais para manter, sem ganho nesta escala; (c) **escolhida**: reaproveitar `getDuelHistory` para a lista e uma consulta nova `getHeadToHead` para o detalhe do par, sem mudança no banco.

**Desenho (aprovado pelo dono).**
1. Card "Meus confrontos" na home dos Duelos: 3 adversários mais enfrentados com o placar de cada um, e "Ver todos".
2. `/liga/duelos/confrontos`: uma linha por adversário (nome, vitórias x derrotas), ordenada por mais confrontos; quem está ganhando de você ganha destaque.
3. `/liga/duelos/confrontos/[adversario]`: placar geral e últimos jogos (data, placar, valendo ponto ou amistoso).
4. Cada pessoa só vê o próprio histórico. Amistoso conta no confronto (como no retrospecto). Sem mudança no banco.

**Não-objetivos.** Foto e cartão de compartilhar (fases 2 e 3). Pré-preencher o adversário no formulário de novo duelo (botão leva ao formulário em branco; a escolha do adversário continua pela busca).

**Anti-objetivo.** Vazar dado de terceiro: o id do adversário na URL só abre se existir confronto confirmado com quem está logado; senão 404.
