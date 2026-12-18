# Duelos: confronto direto — plano

> Executar tarefa a tarefa. Spec: `docs/superpowers/specs/2026-12-17-duelos-confronto-direto-design.md`.

**Meta:** telas de confronto direto dos Duelos. **Stack:** Next 14, Supabase (service role), Vitest.

## Restrições globais
Pt-BR; Card/Button de `components/ui`; piso 320px; `loading.tsx` por pasta de página; identidade só por `getAuthUser()`; id do adversário vem da URL e passa por `isUuid`.

## Tarefa 1: regras puras `lib/duelos/headToHead.ts` (+ teste)
- `leaderLabel(w, l): { text: string; tone: 'ahead'|'behind'|'even' }` ("Você lidera", "Ele lidera", "Empatados"); `scoreLine(w, l): string` ("5 x 2"); `topOpponents(list, n=3)`; `sortByDuels` já vem de `getDuelHistory`.
- Teste: empate, lidera, atrás, 0 x 0, corte em 3.

## Tarefa 2: consulta `getHeadToHead(userId, opponentId, limit = 20)` em `features/duelos/rankingQueries.ts` (+ testes no mesmo arquivo de teste)
- Devolve `null` se o adversário não está ativo nos Duelos ou não há confronto confirmado; senão `{ opponent: {id,name,avatarUrl}, wins, losses, games: {duelId, won, mine, theirs, ranked, sport, format, playedAt}[] }` do mais novo ao mais antigo.
- Testes: vitória/derrota, lados invertidos, só confirmados, parceiro de dupla não é adversário, sem confronto → null, saiu dos Duelos → null.

## Tarefa 3: telas
- `features/duelos/HeadToHeadList.tsx`, `HeadToHeadDetail.tsx`, `MyConfrontosCard.tsx` (+ testes de render); páginas `app/(dashboard)/liga/duelos/confrontos/page.tsx` e `[adversario]/page.tsx` com `loading.tsx`; card na home (`DuelosHome` recebe `history`).
- Bancada responsiva: bloco com as três a 320/375/414.

## Tarefa 4: CLAUDE.md (seção Duelos) e verificação (`vitest`, `tsc`, `lint`, `test:responsive`).
