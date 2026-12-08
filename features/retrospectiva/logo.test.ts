// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadLogoDataUri, MAX_LOGO_BYTES } from './logo'

/** Texto como bytes, num buffer próprio (o `encode` devolve ArrayBufferLike, que o Response não aceita). */
function utf8(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new TextEncoder().encode(text))
}

// URL no formato real do Supabase Storage (features/branding/actions.ts).
const LOGO_URL = 'https://abc.supabase.co/storage/v1/object/public/org-logos/x/logo.png?v=1'

// Só as assinaturas importam: o leitor confere que os bytes são do tipo declarado.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
const SVG = utf8('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>')

function ok(body: BodyInit, contentType: string, extra: Record<string, string> = {}): Response {
  return new Response(body, { status: 200, headers: { 'content-type': contentType, ...extra } })
}

/** `fetch` falso que devolve sempre a mesma resposta e registra as chamadas. */
function fakeFetch(res: Response | (() => Response)) {
  return vi.fn(async (_url: string, _init?: RequestInit) => (typeof res === 'function' ? res() : res))
}

/** Corpo do tamanho pedido, começando com a assinatura de PNG. */
function pngOfSize(bytes: number): Uint8Array<ArrayBuffer> {
  const body = new Uint8Array(bytes)
  body.set(PNG.slice(0, Math.min(PNG.length, bytes)))
  return body
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('loadLogoDataUri: o que aceita', () => {
  it('PNG ok → data URI em base64 com o mesmo conteúdo', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('JPEG e SVG também (e o content-type pode vir com charset)', async () => {
    const jpeg = await loadLogoDataUri(LOGO_URL, fakeFetch(() => ok(JPEG, 'image/jpeg')) as unknown as typeof fetch)
    const svg = await loadLogoDataUri(
      LOGO_URL,
      fakeFetch(() => ok(SVG, 'Image/SVG+XML; charset=utf-8')) as unknown as typeof fetch,
    )

    expect(jpeg?.startsWith('data:image/jpeg;base64,')).toBe(true)
    expect(svg?.startsWith('data:image/svg+xml;base64,')).toBe(true)
  })

  it('SVG que começa com BOM, declaração XML ou comentário também vale', async () => {
    for (const head of ['﻿<?xml version="1.0"?>', '  \n<!-- logo -->', '<!DOCTYPE svg>']) {
      const body = utf8(`${head}<svg></svg>`)
      const uri = await loadLogoDataUri(LOGO_URL, fakeFetch(() => ok(body, 'image/svg+xml')) as unknown as typeof fetch)
      expect(uri?.startsWith('data:image/svg+xml;base64,')).toBe(true)
    }
  })

  it('aceita exatamente o teto de 512 KB', async () => {
    const fetchImpl = fakeFetch(() => ok(pngOfSize(MAX_LOGO_BYTES), 'image/png'))

    const uri = await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri?.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('o host configurado em NEXT_PUBLIC_SUPABASE_URL também vale (domínio próprio)', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.arenahub.example')
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await loadLogoDataUri(
      'https://db.arenahub.example/storage/v1/object/public/org-logos/x/logo.png',
      fetchImpl as unknown as typeof fetch,
    )

    expect(uri?.startsWith('data:image/png;base64,')).toBe(true)
  })
})

describe('loadLogoDataUri: o que recusa (sempre null, nunca lança)', () => {
  it('url nula ou vazia → null, sem buscar', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await expect(loadLogoDataUri(null, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    await expect(loadLogoDataUri('', fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('resposta não-2xx → null', async () => {
    for (const status of [404, 403, 500]) {
      const fetchImpl = fakeFetch(() => new Response('x', { status, headers: { 'content-type': 'image/png' } }))
      await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    }
  })

  it('image/webp (e qualquer outro tipo) → null', async () => {
    for (const type of ['image/webp', 'image/gif', 'text/html', 'application/octet-stream']) {
      const fetchImpl = fakeFetch(() => ok(PNG, type))
      await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    }
  })

  it('sem content-type → null', async () => {
    // Corpo binário: o Response não inventa um content-type.
    const fetchImpl = fakeFetch(() => new Response(PNG, { status: 200 }))

    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
  })

  it('erro de rede → null', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })

    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
  })

  it('content-length acima de 512 KB → null, sem ler o corpo', async () => {
    const arrayBuffer = vi.fn(async () => new ArrayBuffer(8))
    const fake = {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'image/png', 'content-length': String(MAX_LOGO_BYTES + 1) }),
      arrayBuffer,
    }
    const fetchImpl = vi.fn(async () => fake)

    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it('corpo real acima de 512 KB → null, mesmo sem content-length ou com ele mentindo', async () => {
    const big = pngOfSize(MAX_LOGO_BYTES + 1)

    const semHeader = fakeFetch(() => ok(big, 'image/png'))
    await expect(loadLogoDataUri(LOGO_URL, semHeader as unknown as typeof fetch)).resolves.toBeNull()

    const mentindo = fakeFetch(() => ok(big, 'image/png', { 'content-length': '100' }))
    await expect(loadLogoDataUri(LOGO_URL, mentindo as unknown as typeof fetch)).resolves.toBeNull()
  })

  it('bytes que não são do tipo declarado → null (HTML dito como PNG)', async () => {
    const html = utf8('<html><body>erro</body></html>')

    await expect(
      loadLogoDataUri(LOGO_URL, fakeFetch(() => ok(html, 'image/png')) as unknown as typeof fetch),
    ).resolves.toBeNull()
    await expect(
      loadLogoDataUri(LOGO_URL, fakeFetch(() => ok(PNG, 'image/svg+xml')) as unknown as typeof fetch),
    ).resolves.toBeNull()
    await expect(
      loadLogoDataUri(LOGO_URL, fakeFetch(() => ok(new Uint8Array(0), 'image/png')) as unknown as typeof fetch),
    ).resolves.toBeNull()
  })
})

describe('loadLogoDataUri: só busca em lugar conhecido (SSRF)', () => {
  it.each([
    ['http, mesmo em host do Supabase', 'http://abc.supabase.co/storage/v1/object/public/org-logos/x/logo.png'],
    ['host estranho', 'https://evil.example.com/logo.png'],
    ['rede interna', 'https://169.254.169.254/latest/meta-data'],
    ['localhost', 'https://localhost/logo.png'],
    ['sufixo falso (supabase.co dentro de outro domínio)', 'https://abc.supabase.co.evil.example.com/logo.png'],
    ['domínio que só termina parecido', 'https://evilsupabase.co/logo.png'],
    ['credenciais na URL', 'https://user:senha@abc.supabase.co/logo.png'],
    ['host real escondido depois do @', 'https://abc.supabase.co@evil.example.com/logo.png'],
    ['esquema file', 'file:///etc/passwd'],
    ['texto que não é URL', 'logo.png'],
  ])('%s → null, sem buscar', async (_nome, url) => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await expect(loadLogoDataUri(url, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('o host do ambiente só vale quando bate inteiro', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.arenahub.example')
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await expect(
      loadLogoDataUri('https://db.arenahub.example.evil.com/logo.png', fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('não segue redirecionamento: o fetch vai com redirect "error"', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(fetchImpl.mock.calls[0][1]?.redirect).toBe('error')
  })
})

describe('loadLogoDataUri: tempo limite de 3 s', () => {
  /** `fetch` que nunca responde sozinho: só termina quando o sinal aborta. */
  function hangingFetch() {
    return vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
    })
  }

  it('passa um AbortSignal e desiste depois de 3 s → null', async () => {
    vi.useFakeTimers()
    const fetchImpl = hangingFetch()

    const pending = loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal)

    await vi.advanceTimersByTimeAsync(2999)
    expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await expect(pending).resolves.toBeNull()
    expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })

  it('o limite também vale para a leitura do corpo (cabeçalho veio, corpo trava)', async () => {
    vi.useFakeTimers()
    const fetchImpl = vi.fn(async (_url: string, init?: RequestInit) => {
      const slowBody = () =>
        new Promise<ArrayBuffer>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        })
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: slowBody,
      }
    })

    const pending = loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)
    await vi.advanceTimersByTimeAsync(3000)

    await expect(pending).resolves.toBeNull()
  })

  it('resposta rápida não deixa timer pendente', async () => {
    vi.useFakeTimers()
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri).not.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
