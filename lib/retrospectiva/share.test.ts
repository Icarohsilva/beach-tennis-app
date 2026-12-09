// lib/retrospectiva/share.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cardImageFilename, cardImageUrl, shareCardImage } from './share'

const URL_PNG = '/api/retrospectiva/card/abertura'
const FILENAME = 'retrospectiva-2026-abertura.png'

/**
 * `fetch` que devolve um PNG de mentira. Não usa `new Response(blob)`: o Blob do jsdom
 * não é o do Node, e o `Response` do Node não sabe ler o dele.
 */
function fetchOk(): typeof fetch {
  const response = {
    ok: true,
    blob: async () => new Blob(['png'], { type: 'image/png' }),
  } as unknown as Response
  return vi.fn(async () => response)
}

function abortError(): DOMException {
  return new DOMException('The user aborted a request.', 'AbortError')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('URL e nome do arquivo do cartão', () => {
  it('o escopo do aluno não leva query; o da arena leva ?escopo=arena', () => {
    expect(cardImageUrl('treinos', 'aluno')).toBe('/api/retrospectiva/card/treinos')
    expect(cardImageUrl('arena_numeros', 'arena')).toBe('/api/retrospectiva/card/arena_numeros?escopo=arena')
  })

  it('o arquivo se chama retrospectiva-2026-<cartão>.png', () => {
    expect(cardImageFilename('resumo')).toBe('retrospectiva-2026-resumo.png')
  })
})

describe('shareCardImage', () => {
  it('com canShare verdadeiro, entrega o arquivo à folha nativa e devolve "shared"', async () => {
    const share = vi.fn(async () => undefined)
    const canShare = vi.fn(() => true)
    const download = vi.fn()

    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: { share, canShare },
      download,
    })

    expect(result).toBe('shared')
    expect(share).toHaveBeenCalledTimes(1)
    const arg = (share.mock.calls[0] as unknown[])[0] as { files: File[] }
    expect(arg.files).toHaveLength(1)
    expect(arg.files[0]).toBeInstanceOf(File)
    expect(arg.files[0].name).toBe(FILENAME)
    expect(arg.files[0].type).toBe('image/png')
    // A pergunta ao navegador é feita com o MESMO arquivo que depois é enviado.
    expect(canShare).toHaveBeenCalledWith({ files: arg.files })
    expect(download).not.toHaveBeenCalled()
  })

  it('busca a imagem pela URL recebida', async () => {
    const fetchImpl = fetchOk()
    await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl,
      nav: { share: vi.fn(async () => undefined), canShare: () => true },
      download: vi.fn(),
    })
    expect(fetchImpl).toHaveBeenCalledWith(URL_PNG)
  })

  it('fechar a folha de compartilhamento (AbortError) devolve "cancelled", sem baixar nada', async () => {
    const download = vi.fn()
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: {
        share: vi.fn(async () => {
          throw abortError()
        }),
        canShare: () => true,
      },
      download,
    })
    expect(result).toBe('cancelled')
    expect(download).not.toHaveBeenCalled()
  })

  it('falha da folha que não é cancelamento cai no download e devolve "downloaded"', async () => {
    const download = vi.fn()
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: {
        share: vi.fn(async () => {
          throw new DOMException('Permissão negada', 'NotAllowedError')
        }),
        canShare: () => true,
      },
      download,
    })
    expect(result).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(1)
    const [blob, name] = download.mock.calls[0] as [Blob, string]
    expect(blob).toBeInstanceOf(Blob)
    expect(name).toBe(FILENAME)
  })

  it('sem canShare, baixa o arquivo e devolve "downloaded"', async () => {
    const download = vi.fn()
    const share = vi.fn(async () => undefined)
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: { share },
      download,
    })
    expect(result).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(1)
    expect(share).not.toHaveBeenCalled()
  })

  it('com canShare falso (navegador que não compartilha arquivo), baixa o arquivo', async () => {
    const download = vi.fn()
    const share = vi.fn(async () => undefined)
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: { share, canShare: () => false },
      download,
    })
    expect(result).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(1)
    expect(share).not.toHaveBeenCalled()
  })

  it('com canShare verdadeiro mas sem share, baixa o arquivo em vez de estourar', async () => {
    const download = vi.fn()
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: { canShare: () => true },
      download,
    })
    expect(result).toBe('downloaded')
    expect(download).toHaveBeenCalledTimes(1)
  })

  it('resposta que não é ok devolve "error", sem compartilhar nem baixar', async () => {
    const share = vi.fn(async () => undefined)
    const download = vi.fn()
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: vi.fn(async () => new Response('nope', { status: 500 })),
      nav: { share, canShare: () => true },
      download,
    })
    expect(result).toBe('error')
    expect(share).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })

  it('erro de rede no fetch devolve "error" (nunca lança)', async () => {
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
      nav: { share: vi.fn(), canShare: () => true },
      download: vi.fn(),
    })
    expect(result).toBe('error')
  })

  it('erro ao ler o corpo da resposta devolve "error"', async () => {
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: vi.fn(
        async () =>
          ({
            ok: true,
            blob: async () => {
              throw new Error('corpo cortado')
            },
          }) as unknown as Response,
      ),
      nav: { share: vi.fn(), canShare: () => true },
      download: vi.fn(),
    })
    expect(result).toBe('error')
  })

  it('o download também não lança: falha ao baixar vira "error"', async () => {
    const result = await shareCardImage(URL_PNG, FILENAME, {
      fetchImpl: fetchOk(),
      nav: {},
      download: () => {
        throw new Error('sem permissão')
      },
    })
    expect(result).toBe('error')
  })
})

describe('shareCardImage: download padrão', () => {
  afterEach(() => {
    vi.useRealTimers()
    // O jsdom não traz createObjectURL: o teste instala e desinstala o seu.
    Reflect.deleteProperty(URL, 'createObjectURL')
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  })

  it('cria uma URL de objeto, clica num <a download> temporário e a revoga depois', async () => {
    vi.useFakeTimers()
    const createObjectURL = vi.fn(() => 'blob:retro-1')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      // No momento do clique o link existe no documento, com nome e destino certos.
      expect(this.download).toBe(FILENAME)
      expect(this.href).toBe('blob:retro-1')
      expect(document.body.contains(this)).toBe(true)
    })

    const result = await shareCardImage(URL_PNG, FILENAME, { fetchImpl: fetchOk(), nav: {} })

    expect(result).toBe('downloaded')
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(1)
    // Não deixa o link sujando o documento.
    expect(document.querySelector('a[download]')).toBeNull()
    // A revogação é adiada: revogar na hora cancela o download em alguns navegadores.
    expect(revokeObjectURL).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:retro-1')
  })
})
