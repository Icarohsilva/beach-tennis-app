# Página "Parceiros" (Wellhub e TotalPass) — desenho curto

Data: 18/12/2026. Contexto: a integração de check-in da TotalPass foi homologada hoje
(o evento de teste chegou e a confirmação respondeu 200). A arena não acha onde acompanhar a
TotalPass: o menu diz "Controle Wellhub", e o check-in da TotalPass que não casa com
aluno cai em Integrações mostrando só o código.

## Intenção

Uma página de acompanhamento por parceiro, com o mesmo peso para Wellhub e TotalPass, e o
aluno conseguindo se vincular sozinho, inclusive o mensalista.

## Decidido com o dono

1. **"Controle Wellhub" vira "Parceiros"**, no mesmo lugar do menu. A rota segue
   `/admin/wellhub` (há ~20 links para ela, inclusive no painel e na fila de atenção).
2. **Abas Wellhub | TotalPass** no topo (`?parceiro=`; sem parâmetro abre Wellhub). Cada aba:
   - KPIs só daquele parceiro (alunos, check-ins no mês, pendências, deixou de receber,
     bloqueados) e a fila de pendências só dele;
   - **situação da integração**: conectada ou não (e ambiente) e quando chegou o último
     check-in, com link para Integrações;
   - **"Check-ins sem aluno"**: os `pending_checkins` daquele parceiro com NOME, data, código
     e o botão de vincular (`resolvePendingCheckin`, que já grava o código na ficha). Sai de
     Integrações, que fica só para conectar as chaves.
   - O check-in pelo app com print continua só na aba Wellhub.
3. **Mensalista ativo pode informar o código** no Perfil › Acesso por parceiro. Para ele o
   código só REGISTRA os check-ins (presença e contagem): `memberships.partner` NÃO muda, então
   ele segue entrando pelo plano (`resolveClassAccess`) e nunca gera pendência
   (`ensureMissedCheckin` só age com `partner`). O casamento do webhook já é pela coluna do
   código, independente de `partner`, então nada muda no ingest para isso.

## Decisões minhas (o dono pode corrigir)

- **Código da TotalPass sem diferença de maiúscula/minúscula.** O código vem em maiúsculas
  (`EQ2B3FBK`, exemplo da documentação); 2 dos 4 códigos gravados têm minúscula e nunca casariam.
  `normalizePartnerId` passa a receber o parceiro e põe a TotalPass em maiúsculas na escrita
  (perfil, ficha, vincular) e na busca do webhook; uma migração de dados corrige os gravados.
  O Wellhub não muda (o token dele é numérico).
- O nome do check-in avulso sai do payload por parceiro (`user.name` na TotalPass), numa
  função pura testada ao lado de `wellhubMemberName`.
- "Último check-in" = o mais recente entre `checkins` (validação do parceiro) e
  `pending_checkins` daquele parceiro.

## Abordagens consideradas

- **Abas dentro da página atual (escolhida):** reaproveita consultas, linhas e cobrança que
  já tratam os dois parceiros; o filtro `parceiro` já existe e vira a aba.
- Página nova `/admin/totalpass` copiando a do Wellhub: duplica ~900 linhas e as duas
  divergiriam na primeira mudança de regra.
- Só renomear o menu: resolve o "não acho", mas deixa o check-in avulso sem nome e fora da página.

## Fora do escopo

- Ficha do aluno no admin para mensalista (o admin segue usando "tipo de aluno").
- Check-in por print para TotalPass.
- Integração de reservas (booking) da TotalPass.
