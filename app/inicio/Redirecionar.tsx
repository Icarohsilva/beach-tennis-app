'use client'

// app/inicio/Redirecionar.tsx
// Leva o app instalado para a casa certa SEM recarregar o documento (ver app/inicio/page.tsx):
// a abertura animada mora no layout raiz, e uma navegação do cliente o preserva, então ela
// segue rodando enquanto a próxima tela carrega por baixo. O `redirect()` do servidor, depois
// que a casca já foi enviada, vira um `meta refresh` de 1 s que recarrega a página e corta a
// animação no meio (medido: o nó da abertura não sobrevive).
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Se a hidratação nunca terminar, o app não pode ficar preso nesta rota. */
const RECARREGAR_APOS_MS = 5000

export function Redirecionar({ para }: { para: string }) {
  const router = useRouter()

  useEffect(() => {
    router.replace(para)
    const id = window.setTimeout(() => window.location.replace(para), RECARREGAR_APOS_MS)
    return () => window.clearTimeout(id)
  }, [router, para])

  return null
}
