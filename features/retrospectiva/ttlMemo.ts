// features/retrospectiva/ttlMemo.ts
// Memória pequena, por instância da função, com prazo por entrada e teto de tamanho.
// Existe porque a imagem do cartão repete o mesmo trabalho (buscar a logo da arena,
// descobrir que ela quebra o Satori) a cada pedido, e o servidor não tem onde guardar
// isso entre pedidos: instância quente reaproveita, instância fria começa do zero, e
// tudo bem, porque o resultado é só uma economia.
//
// O teto existe para a instância não crescer sem limite com arenas diferentes; quando
// estoura, sai o que já venceu e, se ainda sobrar, a entrada mais antiga.

export interface TtlMemo<V> {
  /**
   * A entrada viva, embrulhada: o valor pode ser `null` (um "não tem" lembrado), e isso
   * é diferente de a chave não estar aqui, que devolve `undefined`.
   */
  get(key: string): { value: V } | undefined
  set(key: string, value: V, ttlMs: number): void
  clear(): void
  /** Quantas entradas ainda valem. */
  readonly size: number
}

interface Entry<V> {
  value: V
  expiresAt: number
}

export function createTtlMemo<V>(options: {
  maxEntries: number
  /** Relógio injetável (ms). O padrão é `Date.now`, então `vi.setSystemTime` também o move. */
  now?: () => number
}): TtlMemo<V> {
  const { maxEntries } = options
  // `() => Date.now()` e não `Date.now`: a leitura tardia deixa os timers falsos do teste
  // (que trocam o `Date` global) moverem o relógio da memória também.
  const now = options.now ?? (() => Date.now())
  // A ordem de inserção do Map é a idade: a primeira chave é a mais antiga.
  const entries = new Map<string, Entry<V>>()

  function dropExpired(): void {
    const t = now()
    entries.forEach((entry, key) => {
      if (entry.expiresAt <= t) entries.delete(key)
    })
  }

  return {
    get(key) {
      const entry = entries.get(key)
      if (!entry) return undefined
      if (entry.expiresAt <= now()) {
        entries.delete(key)
        return undefined
      }
      return { value: entry.value }
    },

    set(key, value, ttlMs) {
      // Apagar antes de gravar move a chave para o fim: regravar a faz a mais nova.
      entries.delete(key)
      dropExpired()
      entries.set(key, { value, expiresAt: now() + ttlMs })
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },

    clear() {
      entries.clear()
    },

    get size() {
      dropExpired()
      return entries.size
    },
  }
}
