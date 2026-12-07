'use client'
import { useEffect, useState } from 'react'

interface WakeLockSentinelLike {
  release(): Promise<void>
  addEventListener(type: 'release', cb: () => void): void
}

/**
 * Mantém a tela acesa enquanto `active`. O Wake Lock é solto pelo navegador
 * sempre que a aba some, então é pedido de novo ao voltar. Sem suporte (iOS
 * antigo, navegador sem a API) devolve `supported: false` e a ferramenta segue
 * funcionando, só que a tela pode apagar.
 */
export function useWakeLock(active: boolean): { supported: boolean; locked: boolean } {
  const [supported, setSupported] = useState(true)
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    const api = typeof navigator !== 'undefined'
      ? (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock
      : undefined
    if (!api) {
      setSupported(false)
      return
    }
    if (!active) {
      setLocked(false)
      return
    }

    let sentinel: WakeLockSentinelLike | null = null
    let cancelled = false

    async function acquire() {
      try {
        const s = await api!.request('screen')
        if (cancelled) {
          void s.release()
          return
        }
        sentinel = s
        setLocked(true)
        s.addEventListener('release', () => setLocked(false))
      } catch {
        // Negado (economia de bateria, aba oculta): tenta de novo ao voltar.
        setLocked(false)
      }
    }

    function onVisible() {
      if (document.visibilityState === 'visible') void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release()
      setLocked(false)
    }
  }, [active])

  return { supported, locked }
}
