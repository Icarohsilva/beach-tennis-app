// lib/retrospectiva/share.ts
// Entrega a imagem do cartão ao aluno: folha nativa de compartilhamento quando o
// aparelho aceita arquivo, download quando não. Só roda no navegador.
//
// NUNCA lança: o botão que chama isto precisa de uma resposta para mostrar, e uma
// exceção solta aqui viraria um clique que "não fez nada".

import type { RetroCardKind } from './cards'

/** De quem é o deck: o do aluno logado ou o da arena (só o dono vê o segundo). */
export type RetroScope = 'aluno' | 'arena'

/**
 * URL do PNG de um cartão. O escopo da arena é o único que leva query: sem ela a
 * rota entende "aluno", e é assim que o deck do aluno nunca pede imagem da arena.
 * O deck (que aquece o cache) e o botão de compartilhar saem desta mesma função:
 * URL diferente entre os dois jogaria fora o cache aquecido. A URL é a mesma para toda
 * conta e toda academia; quem impede o cache de servir a imagem de outro é o
 * `Vary: Cookie` que a rota responde (sessão e academia ativa moram em cookie).
 */
export function cardImageUrl(kind: RetroCardKind, scope: RetroScope): string {
  const base = `/api/retrospectiva/card/${kind}`
  return scope === 'arena' ? `${base}?escopo=arena` : base
}

/** Nome do arquivo que o aluno recebe. */
export function cardImageFilename(kind: RetroCardKind): string {
  return `retrospectiva-2026-${kind}.png`
}

export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'error'

export interface ShareDeps {
  fetchImpl?: typeof fetch
  /** Só `share`/`canShare`: o navegador pode ter um, o outro ou nenhum dos dois. */
  nav?: Partial<Pick<Navigator, 'share' | 'canShare'>>
  download?: (blob: Blob, filename: string) => void
}

/**
 * Quanto esperar antes de revogar a URL do download. Revogar na hora derruba o
 * download em alguns navegadores (o Safari lê a URL de forma assíncrona).
 */
const REVOKE_DELAY_MS = 10_000

/** Baixa o arquivo por um `<a download>` temporário que não sobra no documento. */
function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), REVOKE_DELAY_MS)
  }
}

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

/**
 * Busca o PNG em `url` e o compartilha (ou baixa) com o nome `filename`.
 *
 * - `shared`: a folha nativa aceitou o arquivo.
 * - `cancelled`: o aluno fechou a folha. NÃO é erro (mesmo critério de `ShareDayUse`)
 *   e não cai no download: quem desistiu não quer um arquivo na pasta de downloads.
 * - `downloaded`: o aparelho não compartilha arquivo (ou a folha falhou por outro
 *   motivo) e a imagem foi baixada.
 * - `error`: não deu para obter ou entregar a imagem.
 *
 * No Safari o `share` precisa acontecer dentro do gesto do usuário; por isso a tela
 * aquece o cache desta URL antes (`RetroDeck`), e o `fetch` daqui sai do cache.
 */
export async function shareCardImage(
  url: string,
  filename: string,
  deps: ShareDeps = {},
): Promise<ShareResult> {
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init))
  const nav = deps.nav ?? (typeof navigator === 'undefined' ? {} : navigator)
  const download = deps.download ?? downloadBlob

  try {
    const response = await fetchImpl(url)
    if (!response.ok) return 'error'
    const blob = await response.blob()
    const file = new File([blob], filename, { type: 'image/png' })

    // `nav.share(...)` chamado pelo objeto, não destruturado: solto de `navigator`
    // ele lança "Illegal invocation".
    if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file] })
        return 'shared'
      } catch (error) {
        if (isAbort(error)) return 'cancelled'
        // Outra falha da folha (permissão, aparelho): o download ainda entrega a imagem.
      }
    }

    download(blob, filename)
    return 'downloaded'
  } catch {
    return 'error'
  }
}
