// Admin falso e encadeável para os testes da leitura da Retrospectiva.
//
// Não interpreta filtro nenhum: só REGISTRA cada chamada (tabela, select, eq/neq/gte/lte/in,
// order, range) e devolve as linhas configuradas para a tabela. O que o teste afirma é o
// que a leitura PEDIU ao banco, e é por isso que o fake não finge ser o banco.
//
// O `range` fatia as linhas de verdade: assim o laço de `fetchAllPages` termina por
// página incompleta, como no PostgREST, e dá para testar a leitura de mais de uma página.

export type FilterOp = 'eq' | 'neq' | 'gte' | 'lte' | 'in'

export interface RecordedFilter {
  op: FilterOp
  column: string
  value: unknown
}

export interface RecordedQuery {
  table: string
  select: string | null
  filters: RecordedFilter[]
  order: { column: string; ascending: boolean } | null
  ranges: [number, number][]
}

export interface FakeAdmin {
  /** Cast para o `AdminClient` das funções testadas. */
  client: never
  /** Uma entrada por `from(...)`, na ordem em que as consultas foram abertas. */
  queries: RecordedQuery[]
  /** Consultas de uma tabela. */
  of(table: string): RecordedQuery[]
  /** Valor do filtro `op(column)` da primeira consulta da tabela, ou undefined. */
  filterValue(table: string, op: FilterOp, column: string): unknown
  /**
   * A primeira consulta da tabela aplicou o filtro `op(column)`? Diferente de
   * `filterValue`, distingue "sem filtro" de "filtro com valor undefined" (o que
   * `.eq('student_id', undefined)` registraria).
   */
  hasFilter(table: string, op: FilterOp, column: string): boolean
  /** A tabela foi aberta alguma vez? */
  touched(table: string): boolean
}

export function makeFakeAdmin(tables: Record<string, unknown[]>): FakeAdmin {
  const queries: RecordedQuery[] = []

  const from = (table: string) => {
    const query: RecordedQuery = { table, select: null, filters: [], order: null, ranges: [] }
    queries.push(query)

    const rows = () => {
      const all = tables[table] ?? []
      const range = query.ranges[query.ranges.length - 1]
      return range ? all.slice(range[0], range[1] + 1) : all
    }
    const filter = (op: FilterOp) => (column: string, value: unknown) => {
      query.filters.push({ op, column, value })
      return builder
    }

    const builder = {
      select: (columns: string) => {
        query.select = columns
        return builder
      },
      eq: filter('eq'),
      neq: filter('neq'),
      gte: filter('gte'),
      lte: filter('lte'),
      in: filter('in'),
      order: (column: string, opts?: { ascending?: boolean }) => {
        query.order = { column, ascending: opts?.ascending ?? true }
        return builder
      },
      range: (a: number, b: number) => {
        query.ranges.push([a, b])
        return builder
      },
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      // Thenable: `await query` (fetchAllPages, leitura em bloco) resolve como o PostgREST.
      then: <T>(
        onFulfilled: (value: { data: unknown[]; error: null }) => T,
        onRejected?: (reason: unknown) => T,
      ) => Promise.resolve({ data: rows(), error: null }).then(onFulfilled, onRejected),
    }
    return builder
  }

  return {
    client: { from } as never,
    queries,
    of: (table) => queries.filter((q) => q.table === table),
    filterValue: (table, op, column) =>
      queries
        .find((q) => q.table === table)
        ?.filters.find((f) => f.op === op && f.column === column)?.value,
    hasFilter: (table, op, column) =>
      queries.find((q) => q.table === table)?.filters.some((f) => f.op === op && f.column === column) ??
      false,
    touched: (table) => queries.some((q) => q.table === table),
  }
}
