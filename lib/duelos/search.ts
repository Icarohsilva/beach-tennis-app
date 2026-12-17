// lib/duelos/search.ts
// Regras puras da busca de adversários (spec §7 "Busca" e §9 "Segurança e privacidade"). Sem I/O,
// sem Supabase: o termo digitado, o filtro de bloqueio e a ordem dos resultados. A consulta ao
// banco mora em `features/duelos/searchQueries.ts`.
import { DUEL_LIMITS } from '@/lib/duelos/rules'

/**
 * O que a busca mostra de uma pessoa (spec §7). É a lista PROMETIDA no aceite
 * (`DUEL_PUBLIC_FIELDS` em `consent.ts`): nome, foto, cidade, esportes, arenas listadas e posição.
 * Telefone, e-mail e data de nascimento não têm lugar aqui e nunca entram no tipo.
 */
export interface DuelPlayerCard {
  id: string
  name: string
  avatarUrl: string | null
  city: string | null
  /** Esportes em que a pessoa aceita duelo. */
  sports: string[]
  /** Nomes das arenas com vínculo ativo e `organizations.is_listed`. Vazio para quem não treina em arena. */
  arenas: string[]
  /**
   * Posição e pontos na temporada corrente, no esporte e formato buscados. `null` sem linha no
   * ranking (ou sem temporada aberta). `position` é `1 + quantos têm MAIS pontos`: empate divide a
   * posição, e a conta é sobre as linhas do cache (`duel_standings`) daquele esporte e formato.
   */
  rank: { position: number | null; points: number } | null
}

/** Uma linha de `duel_blocks`: `blocker_id` bloqueou `blocked_id`. */
export interface DuelBlock {
  blocker_id: string
  blocked_id: string
}

/** Teto do que se procura: o nome mais longo é bem menor, e a consulta vai na URL. */
const MAX_TERM_CHARS = 80

/**
 * O termo digitado, pronto para entrar no `ilike`, ou `null` se não dá para buscar.
 *
 * - Apara as pontas, junta espaços repetidos e troca tab, quebra de linha e caractere de controle por
 *   espaço (um NUL derrubaria a consulta no Postgres).
 * - **`*` sai do termo.** No valor de `like`/`ilike` o PostgREST lê `*` como `%` e não há escape para
 *   ele: "***" viraria "%%%" e listaria a base inteira, que é exatamente o que a busca não pode fazer
 *   (anti-raspagem, spec §7). Nome de pessoa não tem `*`.
 * - O mínimo (`DUEL_LIMITS.searchMinChars`) conta o que sobrou DEPOIS de apará-lo e ANTES do escape,
 *   senão "%" valeria dois caracteres. Abaixo dele devolve `null`: quem chama não consulta o banco.
 * - Escapa a barra invertida, o `%` e o `_` com barra (a barra primeiro, senão o escape de um seria
 *   escapado de novo): "50%_" vira `50\%\_`, texto literal. O chamador envolve o resultado em `%...%`.
 */
export function normalizeSearchTerm(term: string): string | null {
  if (typeof term !== 'string') return null
  // \x00-\x1F e \x7F-\x9F são os caracteres de controle; `\s` já cobre o espaço de qualquer tipo.
  const spaced = term.replace(/[\s\x00-\x1F\x7F-\x9F*]+/g, ' ').trim()
  // Por pontos de código, não por unidades UTF-16: cortar no meio de um par quebraria a consulta.
  const clean = Array.from(spaced).slice(0, MAX_TERM_CHARS).join('').trim()
  if (Array.from(clean).length < DUEL_LIMITS.searchMinChars) return null
  return clean.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Desfaz o escape de `normalizeSearchTerm`: o texto que a pessoa digitou, para comparar com nomes. */
function unescapeTerm(escaped: string): string {
  return escaped.replace(/\\([\\%_])/g, '$1')
}

/**
 * Tira quem tem bloqueio com `viewerId` em QUALQUER sentido: quem ele bloqueou e quem o bloqueou
 * (spec §7). Bloqueio entre duas outras pessoas não tira nenhuma delas da busca dele. Devolve lista
 * nova; a de entrada não muda.
 */
export function excludeBlocked<T extends { id: string }>(
  cards: readonly T[],
  blocks: readonly DuelBlock[],
  viewerId: string,
): T[] {
  const hidden = new Set<string>()
  for (const b of blocks) {
    if (b.blocker_id === viewerId) hidden.add(b.blocked_id)
    else if (b.blocked_id === viewerId) hidden.add(b.blocker_id)
  }
  return cards.filter((c) => !hidden.has(c.id))
}

/** 0: o nome começa com o termo; 1: alguma palavra do nome começa; 2: o termo só aparece no meio. */
function relevance(name: string, term: string): 0 | 1 | 2 {
  const n = name.toLocaleLowerCase('pt-BR')
  if (n.startsWith(term)) return 0
  return n.split(/\s+/).some((w) => w.startsWith(term)) ? 1 : 2
}

/**
 * Ordena os achados: nome que começa com o termo, depois palavra que começa, depois o resto; dentro
 * do mesmo grau, alfabético em pt-BR e, por fim, pelo id (ordem estável). O teto de 20 resultados
 * corta DEPOIS desta ordem, então quem digita "ana" vê "Ana" antes de "Mariana".
 *
 * `normalizedTerm` é o que `normalizeSearchTerm` devolveu (ainda escapado). Devolve lista nova.
 */
export function sortByRelevance<T extends { id: string; name: string }>(
  cards: readonly T[],
  normalizedTerm: string,
): T[] {
  const term = unescapeTerm(normalizedTerm).toLocaleLowerCase('pt-BR')
  const scored = cards.map((c) => ({ c, r: relevance(c.name, term) }))
  scored.sort(
    (a, b) =>
      a.r - b.r ||
      a.c.name.localeCompare(b.c.name, 'pt-BR') ||
      (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0),
  )
  return scored.map((s) => s.c)
}
