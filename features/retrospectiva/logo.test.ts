// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createLogoMemo,
  LOGO_FAILURE_TTL_MS,
  LOGO_MEMO_MAX_ENTRIES,
  LOGO_MEMO_TTL_MS,
  loadLogoDataUri,
  logoBreaksSatori,
  logoMemo,
  MAX_LOGO_BYTES,
  rememberLogoBreaksSatori,
  satoriRejectedLogos,
} from './logo'
import { createTtlMemo } from './ttlMemo'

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

/**
 * Busca com memória nova a cada chamada. Vários testes abaixo chamam a função mais de uma
 * vez com a MESMA URL e respostas diferentes (um laço de tipos, de status); com a memória
 * da instância, só a primeira chamada buscaria e as outras passariam sem provar nada. A
 * memória tem os testes próprios mais adiante.
 */
const load = (url: string | null, fetchImpl?: typeof fetch) => loadLogoDataUri(url, fetchImpl, createLogoMemo())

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
  // A memória por instância é de módulo: sem limpar, o resultado de um teste vazaria para o seguinte.
  logoMemo.clear()
  satoriRejectedLogos.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('loadLogoDataUri: o que aceita', () => {
  it('PNG ok → data URI em base64 com o mesmo conteúdo', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await load(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('JPEG e SVG também (e o content-type pode vir com charset)', async () => {
    const jpeg = await load(LOGO_URL, fakeFetch(() => ok(JPEG, 'image/jpeg')) as unknown as typeof fetch)
    const svg = await load(
      LOGO_URL,
      fakeFetch(() => ok(SVG, 'Image/SVG+XML; charset=utf-8')) as unknown as typeof fetch,
    )

    expect(jpeg?.startsWith('data:image/jpeg;base64,')).toBe(true)
    expect(svg?.startsWith('data:image/svg+xml;base64,')).toBe(true)
  })

  it('SVG que começa com BOM, declaração XML ou comentário também vale', async () => {
    for (const head of ['﻿<?xml version="1.0"?>', '  \n<!-- logo -->', '<!DOCTYPE svg>']) {
      const body = utf8(`${head}<svg></svg>`)
      const uri = await load(LOGO_URL, fakeFetch(() => ok(body, 'image/svg+xml')) as unknown as typeof fetch)
      expect(uri?.startsWith('data:image/svg+xml;base64,')).toBe(true)
    }
  })

  it('aceita exatamente o teto de 512 KB', async () => {
    const fetchImpl = fakeFetch(() => ok(pngOfSize(MAX_LOGO_BYTES), 'image/png'))

    const uri = await load(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri?.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('o host configurado em NEXT_PUBLIC_SUPABASE_URL também vale (domínio próprio)', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.arenahub.example')
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await load(
      'https://db.arenahub.example/storage/v1/object/public/org-logos/x/logo.png',
      fetchImpl as unknown as typeof fetch,
    )

    expect(uri?.startsWith('data:image/png;base64,')).toBe(true)
  })
})

describe('loadLogoDataUri: o que recusa (sempre null, nunca lança)', () => {
  it('url nula ou vazia → null, sem buscar', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await expect(load(null, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    await expect(load('', fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('resposta não-2xx → null', async () => {
    for (const status of [404, 403, 500]) {
      const fetchImpl = fakeFetch(() => new Response('x', { status, headers: { 'content-type': 'image/png' } }))
      await expect(load(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    }
  })

  it('image/webp (e qualquer outro tipo) → null', async () => {
    for (const type of ['image/webp', 'image/gif', 'text/html', 'application/octet-stream']) {
      const fetchImpl = fakeFetch(() => ok(PNG, type))
      await expect(load(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    }
  })

  it('sem content-type → null', async () => {
    // Corpo binário: o Response não inventa um content-type.
    const fetchImpl = fakeFetch(() => new Response(PNG, { status: 200 }))

    await expect(load(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
  })

  it('erro de rede → null', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })

    await expect(load(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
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

    await expect(load(LOGO_URL, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(arrayBuffer).not.toHaveBeenCalled()
  })

  it('corpo real acima de 512 KB → null, mesmo sem content-length ou com ele mentindo', async () => {
    const big = pngOfSize(MAX_LOGO_BYTES + 1)

    const semHeader = fakeFetch(() => ok(big, 'image/png'))
    await expect(load(LOGO_URL, semHeader as unknown as typeof fetch)).resolves.toBeNull()

    const mentindo = fakeFetch(() => ok(big, 'image/png', { 'content-length': '100' }))
    await expect(load(LOGO_URL, mentindo as unknown as typeof fetch)).resolves.toBeNull()
  })

  it('bytes que não são do tipo declarado → null (HTML dito como PNG)', async () => {
    const html = utf8('<html><body>erro</body></html>')

    await expect(
      load(LOGO_URL, fakeFetch(() => ok(html, 'image/png')) as unknown as typeof fetch),
    ).resolves.toBeNull()
    await expect(
      load(LOGO_URL, fakeFetch(() => ok(PNG, 'image/svg+xml')) as unknown as typeof fetch),
    ).resolves.toBeNull()
    await expect(
      load(LOGO_URL, fakeFetch(() => ok(new Uint8Array(0), 'image/png')) as unknown as typeof fetch),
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

    await expect(load(url, fetchImpl as unknown as typeof fetch)).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('o host do ambiente só vale quando bate inteiro', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.arenahub.example')
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await expect(
      load('https://db.arenahub.example.evil.com/logo.png', fetchImpl as unknown as typeof fetch),
    ).resolves.toBeNull()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('não segue redirecionamento: o fetch vai com redirect "error"', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await load(LOGO_URL, fetchImpl as unknown as typeof fetch)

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

    const pending = load(LOGO_URL, fetchImpl as unknown as typeof fetch)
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

    const pending = load(LOGO_URL, fetchImpl as unknown as typeof fetch)
    await vi.advanceTimersByTimeAsync(3000)

    await expect(pending).resolves.toBeNull()
  })

  it('resposta rápida não deixa timer pendente', async () => {
    vi.useFakeTimers()
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const uri = await load(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(uri).not.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('loadLogoDataUri: memória por instância', () => {
  /** Relógio de mentira, passado à memória (o `fetch` e o timer de 3 s não dependem dele). */
  function clock(start = 5_000_000) {
    let t = start
    return { now: () => t, advance: (ms: number) => (t += ms) }
  }

  const urlN = (n: number) => `https://abc.supabase.co/storage/v1/object/public/org-logos/${n}/logo.png?v=1`

  it('o prazo e o teto são os combinados: 10 min, 2 min para falha, 20 entradas', () => {
    expect(LOGO_MEMO_TTL_MS).toBe(10 * 60_000)
    expect(LOGO_FAILURE_TTL_MS).toBe(2 * 60_000)
    expect(LOGO_MEMO_MAX_ENTRIES).toBe(20)
  })

  it('a segunda chamada da mesma URL não busca de novo e devolve o mesmo data URI', async () => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    const first = await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)
    const second = await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)

    expect(first).not.toBeNull()
    expect(second).toBe(first)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('sem memória injetada, usa a da instância (a mesma entre chamadas)', async () => {
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)
    await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('URLs diferentes não compartilham entrada: cada uma tem o seu conteúdo', async () => {
    const memo = createLogoMemo(clock().now)
    const a = fakeFetch(() => ok(PNG, 'image/png'))
    const b = fakeFetch(() => ok(JPEG, 'image/jpeg'))

    const uriA = await loadLogoDataUri(urlN(1), a as unknown as typeof fetch, memo)
    const uriB = await loadLogoDataUri(urlN(2), b as unknown as typeof fetch, memo)

    expect(uriA?.startsWith('data:image/png;')).toBe(true)
    expect(uriB?.startsWith('data:image/jpeg;')).toBe(true)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })

  it('o prazo de 10 min vale: 1 ms antes é acerto, no prazo busca de novo', async () => {
    const c = clock()
    const memo = createLogoMemo(c.now)
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))
    const run = () => loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)

    await run()
    c.advance(LOGO_MEMO_TTL_MS - 1)
    await run()
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    c.advance(1)
    await run()
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('a logo trocada (URL nova, com outro ?v=) é buscada na hora, sem esperar o prazo', async () => {
    const memo = createLogoMemo(clock().now)
    const velha = fakeFetch(() => ok(PNG, 'image/png'))
    const nova = fakeFetch(() => ok(JPEG, 'image/jpeg'))

    await loadLogoDataUri(LOGO_URL, velha as unknown as typeof fetch, memo)
    const uri = await loadLogoDataUri(LOGO_URL.replace('v=1', 'v=2'), nova as unknown as typeof fetch, memo)

    expect(uri?.startsWith('data:image/jpeg;')).toBe(true)
    expect(nova).toHaveBeenCalledTimes(1)
  })

  it('o teto de 20 entradas: a 21ª tira a mais antiga, que volta a ser buscada', async () => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))
    const run = (n: number) => loadLogoDataUri(urlN(n), fetchImpl as unknown as typeof fetch, memo)

    for (let n = 1; n <= LOGO_MEMO_MAX_ENTRIES + 1; n += 1) await run(n)
    expect(fetchImpl).toHaveBeenCalledTimes(21)
    expect(memo.size).toBe(LOGO_MEMO_MAX_ENTRIES)

    await run(2) // continua na memória
    expect(fetchImpl).toHaveBeenCalledTimes(21)
    await run(1) // foi a que saiu
    expect(fetchImpl).toHaveBeenCalledTimes(22)
  })

  it('falha também é lembrada: URL quebrada não é buscada de novo a cada pedido', async () => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = fakeFetch(() => new Response('nao achei', { status: 404 }))
    const run = () => loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)

    await expect(run()).resolves.toBeNull()
    await expect(run()).resolves.toBeNull()
    await expect(run()).resolves.toBeNull()

    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('a falha vale só 2 min (menos que o acerto): depois disso tenta de novo e pode dar certo', async () => {
    const c = clock()
    const memo = createLogoMemo(c.now)
    let up = false
    const fetchImpl = fakeFetch(() => (up ? ok(PNG, 'image/png') : new Response('x', { status: 503 })))
    const run = () => loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)

    await expect(run()).resolves.toBeNull()
    up = true
    c.advance(LOGO_FAILURE_TTL_MS - 1)
    await expect(run()).resolves.toBeNull() // ainda lembra da falha
    expect(fetchImpl).toHaveBeenCalledTimes(1)

    c.advance(1)
    const uri = await run()
    expect(uri?.startsWith('data:image/png;')).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['erro de rede', () => Promise.reject(new TypeError('fetch failed'))],
    ['tipo que não serve', () => Promise.resolve(ok(PNG, 'image/webp'))],
    ['bytes que não são do tipo', () => Promise.resolve(ok(utf8('<html></html>'), 'image/png'))],
    ['acima de 512 KB', () => Promise.resolve(ok(pngOfSize(MAX_LOGO_BYTES + 1), 'image/png'))],
  ])('toda falha (%s) é lembrada', async (_nome, answer) => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = vi.fn(async () => answer())

    await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)
    await loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)

    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('a falha por tempo esgotado (3 s) também é lembrada', async () => {
    vi.useFakeTimers()
    const memo = createLogoMemo(() => Date.now())
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
    })

    const pending = loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)
    await vi.advanceTimersByTimeAsync(3000)
    await expect(pending).resolves.toBeNull()

    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)).resolves.toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('as travas valem antes da memória: URL não confiável nunca entra nela e nunca é buscada', async () => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))

    for (const url of ['https://evil.example.com/logo.png', 'http://abc.supabase.co/logo.png', 'logo.png', '']) {
      await expect(loadLogoDataUri(url, fetchImpl as unknown as typeof fetch, memo)).resolves.toBeNull()
    }

    expect(fetchImpl).not.toHaveBeenCalled()
    expect(memo.size).toBe(0)
  })

  it('a trava vence a memória: host que deixou de ser confiável não sai dela, mesmo já lembrado', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.arenahub.example')
    const url = 'https://db.arenahub.example/storage/v1/object/public/org-logos/x/logo.png'
    const memo = createLogoMemo(clock().now)
    const fetchImpl = fakeFetch(() => ok(PNG, 'image/png'))
    await expect(loadLogoDataUri(url, fetchImpl as unknown as typeof fetch, memo)).resolves.not.toBeNull()

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '') // a configuração mudou: o host já não é o do Supabase

    await expect(loadLogoDataUri(url, fetchImpl as unknown as typeof fetch, memo)).resolves.toBeNull()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('continua sem lançar com a memória no meio', async () => {
    const memo = createLogoMemo(clock().now)
    const fetchImpl = vi.fn(async () => {
      throw new Error('boom')
    })

    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)).resolves.toBeNull()
    await expect(loadLogoDataUri(LOGO_URL, fetchImpl as unknown as typeof fetch, memo)).resolves.toBeNull()
  })
})

describe('logo que o Satori recusou: memória por instância', () => {
  const clock = () => {
    let t = 9_000_000
    return { now: () => t, advance: (ms: number) => (t += ms) }
  }

  it('começa sem nada, e lembra só a URL marcada', () => {
    const memo = createTtlMemo<true>({ maxEntries: LOGO_MEMO_MAX_ENTRIES, now: clock().now })

    expect(logoBreaksSatori(LOGO_URL, memo)).toBe(false)
    rememberLogoBreaksSatori(LOGO_URL, memo)

    expect(logoBreaksSatori(LOGO_URL, memo)).toBe(true)
    expect(logoBreaksSatori(LOGO_URL.replace('v=1', 'v=2'), memo)).toBe(false)
  })

  it('vale por 10 min: 1 ms antes ainda pula a logo, no prazo tenta de novo', () => {
    const c = clock()
    const memo = createTtlMemo<true>({ maxEntries: LOGO_MEMO_MAX_ENTRIES, now: c.now })
    rememberLogoBreaksSatori(LOGO_URL, memo)

    c.advance(LOGO_MEMO_TTL_MS - 1)
    expect(logoBreaksSatori(LOGO_URL, memo)).toBe(true)

    c.advance(1)
    expect(logoBreaksSatori(LOGO_URL, memo)).toBe(false)
  })

  it('tem teto de 20 entradas, como a da logo (a memória da instância, a que a rota usa)', () => {
    const urlN = (n: number) => `https://abc.supabase.co/storage/v1/object/public/org-logos/${n}/logo.svg`

    for (let n = 1; n <= LOGO_MEMO_MAX_ENTRIES + 1; n += 1) rememberLogoBreaksSatori(urlN(n))

    expect(logoBreaksSatori(urlN(1))).toBe(false)
    expect(logoBreaksSatori(urlN(2))).toBe(true)
    expect(satoriRejectedLogos.size).toBe(LOGO_MEMO_MAX_ENTRIES)
  })

  it('a memória da instância é a usada quando nenhuma é passada', () => {
    rememberLogoBreaksSatori(LOGO_URL)

    expect(logoBreaksSatori(LOGO_URL)).toBe(true)
    expect(satoriRejectedLogos.get(LOGO_URL)).toEqual({ value: true })
  })
})
