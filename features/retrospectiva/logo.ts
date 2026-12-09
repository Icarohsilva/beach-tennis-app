// features/retrospectiva/logo.ts
// Busca a logo da arena e a entrega como data URI, o formato que o Satori aceita num
// <img> sem precisar de rede dentro da renderização.
//
// A logo é ENFEITE: qualquer coisa que dê errado devolve `null` (e a imagem cai no
// nome da arena em texto). Esta função nunca lança — uma logo fora do ar não pode
// derrubar o cartão que o aluno quer compartilhar.
//
// O resultado fica lembrado por instância (`logoMemo`): sem isso, cada cartão pedido
// (o deck aquece até seis de uma vez) refazia a ida ao Storage, de até 3 s e 512 KB,
// pela mesma logo.
import { createTtlMemo, type TtlMemo } from './ttlMemo'

/** Mesmo teto do upload em `features/branding/actions.ts`. */
export const MAX_LOGO_BYTES = 512 * 1024

/** Quanto esperamos pela logo (conexão + corpo). Passou disso, segue sem ela. */
export const LOGO_TIMEOUT_MS = 3000

/** Quanto uma logo buscada com sucesso fica lembrada. A URL leva `?v=`, então trocar a logo muda a chave. */
export const LOGO_MEMO_TTL_MS = 10 * 60_000

/**
 * Quanto uma falha fica lembrada. Menor de propósito: falha pode ser passageira (Storage
 * fora do ar por um instante), e a logo não pode ficar sumida por 10 min por causa disso.
 * Mesmo assim, uma URL quebrada deixa de ser buscada a cada pedido.
 */
export const LOGO_FAILURE_TTL_MS = 2 * 60_000

/** Teto de entradas por instância: a memória não cresce com o número de arenas. */
export const LOGO_MEMO_MAX_ENTRIES = 20

type LogoType = 'image/png' | 'image/jpeg' | 'image/svg+xml'

const LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/svg+xml']

// O host do Supabase Storage hospedado. Fora ele, só o host do próprio
// NEXT_PUBLIC_SUPABASE_URL (domínio personalizado ou instância própria).
const SUPABASE_HOST_SUFFIX = '.supabase.co'

/**
 * Trava de SSRF. `organizations.logo_url` é sempre uma URL pública do Storage
 * (`features/branding/actions.ts`), mas o servidor não deve buscar o que está numa
 * coluna de texto sem conferir: uma linha adulterada faria a função da Vercel
 * requisitar rede interna ou metadados da nuvem. Só `https:`, sem credenciais, e só
 * o host do Supabase.
 */
function isTrustedLogoUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  if (url.username || url.password) return false

  const host = url.hostname.toLowerCase()
  if (host.endsWith(SUPABASE_HOST_SUFFIX)) return true

  const configured = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!configured) return false
  try {
    return host === new URL(configured).hostname.toLowerCase()
  } catch {
    return false
  }
}

/** Tipo declarado no cabeçalho, sem parâmetros (`image/svg+xml; charset=utf-8`). */
function declaredType(header: string | null): LogoType | null {
  const type = (header ?? '').split(';')[0].trim().toLowerCase()
  return LOGO_TYPES.includes(type) ? (type as LogoType) : null
}

/**
 * Os bytes são mesmo do tipo declarado? Barra a página de erro em HTML servida como
 * `image/png` e, principalmente, o arquivo que o Satori não decodificaria: ele
 * lança dentro do `ImageResponse` e a imagem inteira viraria 500 por causa de uma
 * logo. É conferência de assinatura, não decodificação completa.
 */
function matchesType(bytes: Uint8Array, type: LogoType): boolean {
  if (type === 'image/png') {
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)
  }
  if (type === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  // SVG é texto: o começo é BOM/espaço opcional e depois <svg, <?xml, <!-- ou <!DOCTYPE.
  const head = new TextDecoder('utf-8').decode(bytes.slice(0, 512)).replace(/^﻿/, '')
  return /^\s*<(svg|\?xml|!--|!doctype)/i.test(head)
}

/** O data URI da logo, ou `null` quando a busca falhou (também lembrado, por menos tempo). */
export type LogoMemo = TtlMemo<string | null>

export function createLogoMemo(now?: () => number): LogoMemo {
  return createTtlMemo<string | null>({ maxEntries: LOGO_MEMO_MAX_ENTRIES, now })
}

/** A memória da instância. Exportada para o teste limpar entre casos. */
export const logoMemo: LogoMemo = createLogoMemo()

/**
 * Logos que o Satori recusou ao DESENHAR (SVG sem `viewBox`, PNG corrompido): a assinatura
 * que `matchesType` confere não pega isso. Quem desenha é a rota, que descobre a recusa
 * e só então marca a URL aqui; os pedidos seguintes pulam direto para o cartão sem logo,
 * em vez de renderizar duas vezes a cada pedido.
 */
export const satoriRejectedLogos: TtlMemo<true> = createTtlMemo<true>({
  maxEntries: LOGO_MEMO_MAX_ENTRIES,
})

export function logoBreaksSatori(url: string, memo: TtlMemo<true> = satoriRejectedLogos): boolean {
  return memo.get(url) !== undefined
}

/**
 * Marca a logo como "o Satori não desenha". O conteúdo de uma URL não muda (a chave leva
 * o `?v=`), então o prazo é o mesmo do acerto: longo o bastante para valer a pena, curto
 * o bastante para a logo voltar sozinha se a causa era outra.
 */
export function rememberLogoBreaksSatori(url: string, memo: TtlMemo<true> = satoriRejectedLogos): void {
  memo.set(url, true, LOGO_MEMO_TTL_MS)
}

/** Busca e valida a logo. Devolve `null` em qualquer problema; nunca lança. */
async function fetchLogoDataUri(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  const controller = new AbortController()
  // O mesmo relógio cobre a conexão e a leitura do corpo: abortar o sinal derruba os dois.
  const timer = setTimeout(() => controller.abort(), LOGO_TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      // Redirecionamento sairia da trava de host acima.
      redirect: 'error',
    })
    if (!res.ok) return null

    const type = declaredType(res.headers.get('content-type'))
    if (!type) return null

    // Recusa cedo pelo cabeçalho, sem baixar o corpo...
    const declaredLength = Number(res.headers.get('content-length'))
    if (Number.isFinite(declaredLength) && declaredLength > MAX_LOGO_BYTES) return null

    // ...e confere o tamanho real, porque o cabeçalho pode faltar ou mentir.
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_LOGO_BYTES) return null
    if (!matchesType(bytes, type)) return null

    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`
  } catch {
    // Rede, abort, redirecionamento recusado: tudo é "sem logo".
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function loadLogoDataUri(
  url: string | null,
  fetchImpl: typeof fetch = fetch,
  memo: LogoMemo = logoMemo,
): Promise<string | null> {
  // As travas vêm ANTES da memória: URL que não é do Storage nunca é buscada nem lembrada.
  if (!url || !isTrustedLogoUrl(url)) return null

  const hit = memo.get(url)
  if (hit) return hit.value

  const uri = await fetchLogoDataUri(url, fetchImpl)
  memo.set(url, uri, uri === null ? LOGO_FAILURE_TTL_MS : LOGO_MEMO_TTL_MS)
  return uri
}
