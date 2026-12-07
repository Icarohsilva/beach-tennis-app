'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * useState que sobrevive a recarregar a página. O celular bloqueia a tela no
 * meio do jogo e o navegador descarta a aba: sem isto o placar voltava a 0 x 0.
 *
 * Lê o localStorage DEPOIS da montagem (e não no useState inicial) para o HTML
 * do servidor e o primeiro render do cliente serem iguais. Devolve também o
 * `reset`, que volta ao valor inicial (e, ao regravar, a próxima abertura
 * também começa do zero).
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
): [T, (next: T | ((prev: T) => T)) => void, () => void] {
  const [value, setValue] = useState<T>(initial)
  const hydrated = useRef(false)
  const initialRef = useRef(initial)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw !== null) setValue(JSON.parse(raw) as T)
    } catch {
      // JSON corrompido ou storage bloqueado: segue no valor inicial.
    }
    hydrated.current = true
  }, [key])

  useEffect(() => {
    if (!hydrated.current) return
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Modo privado/cota cheia: a ferramenta continua, só não persiste.
    }
  }, [key, value])

  const reset = useCallback(() => {
    setValue(initialRef.current)
  }, [])

  return [value, setValue, reset]
}
