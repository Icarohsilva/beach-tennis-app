// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Nada de banco, sessão nem Satori aqui: a rota é só a ordem das decisões.
vi.mock('@/lib/supabase/server', () => ({ getAuthUser: vi.fn() }))
vi.mock('@/features/retrospectiva/loaders', () => ({
  loadMyRetro: vi.fn(),
  loadOrgRetro: vi.fn(),
}))
vi.mock('@/features/retrospectiva/cardImage', () => ({ renderCardImage: vi.fn() }))

import { getAuthUser } from '@/lib/supabase/server'
import { loadMyRetro, loadOrgRetro } from '@/features/retrospectiva/loaders'
import type { ArenaBrand, MyRetro, OrgRetro } from '@/features/retrospectiva/loaders'
import { renderCardImage } from '@/features/retrospectiva/cardImage'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import { LOGO_MEMO_TTL_MS, satoriRejectedLogos } from '@/features/retrospectiva/logo'
import { dynamic, GET, maxDuration, runtime } from './route'

const ARENA: ArenaBrand = { name: 'Arena Sol', logoUrl: null, brandColor: '#a8834f' }
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

const STUDENT_CARDS: RetroCard[] = [
  { kind: 'abertura', eyebrow: 'Olá, Ana', headline: 'Seu 2026 na Arena Sol', stats: [], note: '22 jul a 8 dez' },
  { kind: 'treinos', eyebrow: 'Seus treinos', headline: 'Dias em que você treinou', stats: [{ value: '47', label: 'treinos' }] },
  { kind: 'resumo', eyebrow: 'Resumo', headline: 'Meu 2026 na Arena Sol', stats: [{ value: '47', label: 'treinos' }] },
]

const ORG_CARDS: RetroCard[] = [
  { kind: 'arena_abertura', eyebrow: 'Retrospectiva da arena', headline: 'O 2026 da Arena Sol', stats: [] },
  { kind: 'arena_numeros', eyebrow: 'Os números', headline: 'O movimento da arena', stats: [{ value: '900', label: 'treinos' }] },
]

function myRetro(over: Partial<MyRetro> = {}): MyRetro {
  return {
    stats: {} as MyRetro['stats'],
    cards: STUDENT_CARDS,
    eligible: true,
    arena: ARENA,
    windowLabel: '22 jul a 8 dez',
    ...over,
  }
}

function orgRetro(over: Partial<OrgRetro> = {}): OrgRetro {
  return {
    stats: {} as OrgRetro['stats'],
    cards: ORG_CARDS,
    topStudents: [{ name: 'Maria Souza', treinos: 80 }],
    arena: ARENA,
    windowLabel: '22 jul a 8 dez',
    ...over,
  }
}

function call(kind: string, query = '') {
  const req = new Request(`https://app.test/api/retrospectiva/card/${kind}${query}`)
  return GET(req, { params: { kind } })
}

beforeEach(() => {
  vi.resetAllMocks()
  // A memória "essa logo quebra o Satori" é de módulo: sem limpar, um caso contaminaria o outro.
  satoriRejectedLogos.clear()
  vi.mocked(getAuthUser).mockResolvedValue({ id: 'user-1' } as never)
  vi.mocked(loadMyRetro).mockResolvedValue(myRetro())
  vi.mocked(loadOrgRetro).mockResolvedValue(orgRetro())
  vi.mocked(renderCardImage).mockImplementation(
    async () => new Response(PNG_BYTES, { headers: { 'content-type': 'image/png' } }) as never,
  )
})

describe('configuração da rota', () => {
  it('roda em Node (fonte lida do disco) e nunca é estática', () => {
    expect(runtime).toBe('nodejs')
    expect(dynamic).toBe('force-dynamic')
  })

  it('maxDuration de 20 s, o mesmo da /home no caminho do OCR: partida a frio do renderizador wasm + leitura da arena', () => {
    expect(maxDuration).toBe(20)
  })
})

describe('GET /api/retrospectiva/card/[kind]: acesso', () => {
  it('sem login → 401, antes de ler qualquer coisa', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)

    const res = await call('treinos')

    expect(res.status).toBe(401)
    expect(loadMyRetro).not.toHaveBeenCalled()
    expect(loadOrgRetro).not.toHaveBeenCalled()
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('sem login também no escopo da arena → 401', async () => {
    vi.mocked(getAuthUser).mockResolvedValue(null)

    const res = await call('arena_numeros', '?escopo=arena')

    expect(res.status).toBe(401)
    expect(loadOrgRetro).not.toHaveBeenCalled()
  })

  it('?escopo=arena sem ser o dono (loadOrgRetro nulo) → 403', async () => {
    vi.mocked(loadOrgRetro).mockResolvedValue(null)

    const res = await call('arena_numeros', '?escopo=arena')

    expect(res.status).toBe(403)
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('aluno sem academia ativa (loadMyRetro nulo) → 404', async () => {
    vi.mocked(loadMyRetro).mockResolvedValue(null)

    const res = await call('treinos')

    expect(res.status).toBe(404)
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('aluno abaixo do mínimo de treinos (eligible: false) → 404: a imagem dele não existe', async () => {
    vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ eligible: false }))

    const res = await call('treinos')

    expect(res.status).toBe(404)
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('só o valor exato "arena" escolhe o escopo do dono; o resto é escopo do aluno', async () => {
    for (const query of ['', '?escopo=aluno', '?escopo=ARENA', '?escopo=arenas', '?escopo=', '?escopo=arena%20']) {
      vi.mocked(loadMyRetro).mockClear()
      vi.mocked(loadOrgRetro).mockClear()

      const res = await call('treinos', query)

      expect(res.status, query).toBe(200)
      expect(loadMyRetro, query).toHaveBeenCalledTimes(1)
      expect(loadOrgRetro, query).not.toHaveBeenCalled()
    }
  })
})

describe('GET /api/retrospectiva/card/[kind]: o kind pedido', () => {
  it('kind fora do deck → 404', async () => {
    const res = await call('ritmo') // válido como tipo, mas este aluno não tem o cartão

    expect(res.status).toBe(404)
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('kind que não existe → 404', async () => {
    for (const kind of ['nao-existe', '__proto__', 'constructor', '']) {
      const res = await call(kind)
      expect(res.status, kind).toBe(404)
    }
    expect(renderCardImage).not.toHaveBeenCalled()
  })

  it('cartão da arena não sai no escopo do aluno, e o do aluno não sai no da arena', async () => {
    const arenaNoAluno = await call('arena_numeros')
    const alunoNaArena = await call('treinos', '?escopo=arena')

    expect(arenaNoAluno.status).toBe(404)
    expect(alunoNaArena.status).toBe(404)
    expect(renderCardImage).not.toHaveBeenCalled()
  })
})

describe('GET /api/retrospectiva/card/[kind]: sucesso', () => {
  it('aluno: 200, PNG, cache privado curto, e renderiza o cartão pedido com a marca da arena', async () => {
    const res = await call('treinos')

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=60')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG_BYTES)
    expect(renderCardImage).toHaveBeenCalledTimes(1)
    expect(renderCardImage).toHaveBeenCalledWith(STUDENT_CARDS[1], ARENA)
  })

  it('dono: ?escopo=arena renderiza o cartão do deck da arena', async () => {
    const res = await call('arena_numeros', '?escopo=arena')

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=60')
    expect(renderCardImage).toHaveBeenCalledWith(ORG_CARDS[1], ARENA)
    expect(loadMyRetro).not.toHaveBeenCalled()
  })

  it('a imagem varia pelo cookie: a sessão e a academia ativa moram nele (aluno e dono)', async () => {
    // Sem `Vary: Cookie`, o cache do navegador servia o cartão de quem saiu (ou da outra
    // arena) por até 60 s: a URL é a mesma para toda conta e toda academia.
    const aluno = await call('treinos')
    const dono = await call('arena_numeros', '?escopo=arena')

    for (const res of [aluno, dono]) {
      expect(res.status).toBe(200)
      expect(res.headers.get('Vary')).toMatch(/\bCookie\b/i)
    }
  })

  it('os cabeçalhos são os da rota, não os da imagem (que seria "public, immutable")', async () => {
    vi.mocked(renderCardImage).mockImplementation(
      async () =>
        new Response(PNG_BYTES, {
          headers: { 'content-type': 'image/png', 'cache-control': 'public, immutable, max-age=31536000' },
        }) as never,
    )

    const res = await call('treinos')

    expect(res.headers.get('Cache-Control')).toBe('private, max-age=60')
  })

  it('a URL não carrega id de aluno: o carregador é chamado sem argumentos, e ?aluno= é ignorado', async () => {
    await call('treinos', '?aluno=outro-usuario&studentId=outro-usuario&id=outro-usuario')

    expect(loadMyRetro).toHaveBeenCalledWith()
    expect(vi.mocked(loadMyRetro).mock.calls[0]).toHaveLength(0)
  })
})

describe('GET /api/retrospectiva/card/[kind]: falhas', () => {
  it('erro ao renderizar → 500 de texto simples, genérico, e registra o erro', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(renderCardImage).mockRejectedValue(new Error('segredo: /var/task/lib/x.ts SELECT *'))

    const res = await call('treinos')

    expect(res.status).toBe(500)
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/)
    const body = await res.text()
    expect(body.length).toBeGreaterThan(0)
    expect(body).not.toMatch(/segredo|var\/task|SELECT/)
    expect(log).toHaveBeenCalledTimes(1)
    expect(String(log.mock.calls[0][0])).toContain('[retrospectiva]')
    // Sem logo não há o que tirar: nada de segunda tentativa.
    expect(renderCardImage).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('o ImageResponse só falha ao ler o corpo (é preguiçoso): também vira 500', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(renderCardImage).mockImplementation(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error('satori explodiu'))
            },
          }),
        ) as never,
    )

    const res = await call('treinos')

    expect(res.status).toBe(500)
    expect(await res.text()).not.toMatch(/satori/)
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })

  it('a leitura da sessão lança (auth fora do ar) → 500 genérico com no-store, sem ler nada', async () => {
    // Fora do try, o Next respondia o 500 padrão dele, sem `no-store`.
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getAuthUser).mockRejectedValue(new Error('auth: connection refused 10.0.0.9:443'))

    const res = await call('treinos')

    expect(res.status).toBe(500)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/)
    const body = await res.text()
    expect(body.length).toBeGreaterThan(0)
    expect(body).not.toMatch(/10\.0\.0\.9|connection|auth:/)
    expect(loadMyRetro).not.toHaveBeenCalled()
    expect(loadOrgRetro).not.toHaveBeenCalled()
    expect(renderCardImage).not.toHaveBeenCalled()
    expect(String(log.mock.calls[0][0])).toContain('[retrospectiva]')
    log.mockRestore()
  })

  it('erro no carregador (banco fora do ar) → 500 genérico, não vaza a mensagem', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(loadMyRetro).mockRejectedValue(new Error('connection refused 10.0.0.5:5432'))

    const res = await call('treinos')

    expect(res.status).toBe(500)
    expect(await res.text()).not.toMatch(/10\.0\.0\.5|connection/)
    expect(renderCardImage).not.toHaveBeenCalled()
    expect(String(log.mock.calls[0][0])).toContain('[retrospectiva]')
    log.mockRestore()
  })

  describe('logo que o renderizador recusa', () => {
    const LOGO_ARENA: ArenaBrand = { ...ARENA, logoUrl: 'https://abc.supabase.co/storage/v1/object/public/org-logos/x/logo.svg' }

    /** Resposta cujo corpo falha ao ser lido, como o ImageResponse quando o Satori lança. */
    function brokenImage(): Response {
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('Failed to parse SVG: missing "viewBox"'))
          },
        }),
      )
    }

    it('falhou com logo → segunda tentativa sem ela, e o cartão sai (200)', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
      vi.mocked(renderCardImage)
        .mockImplementationOnce(async () => brokenImage() as never)
        .mockImplementationOnce(
          async () => new Response(PNG_BYTES, { headers: { 'content-type': 'image/png' } }) as never,
        )

      const res = await call('treinos')

      expect(res.status).toBe(200)
      expect(res.headers.get('Cache-Control')).toBe('private, max-age=60')
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG_BYTES)
      expect(renderCardImage).toHaveBeenCalledTimes(2)
      expect(renderCardImage).toHaveBeenNthCalledWith(1, STUDENT_CARDS[1], LOGO_ARENA)
      expect(renderCardImage).toHaveBeenNthCalledWith(2, STUDENT_CARDS[1], { ...LOGO_ARENA, logoUrl: null })
      expect(String(log.mock.calls[0][0])).toContain('[retrospectiva]')
      log.mockRestore()
    })

    it('a segunda tentativa também falha → 500 genérico (e só duas tentativas)', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
      vi.mocked(renderCardImage).mockImplementation(async () => brokenImage() as never)

      const res = await call('treinos')

      expect(res.status).toBe(500)
      expect(await res.text()).not.toMatch(/viewBox|SVG/)
      expect(renderCardImage).toHaveBeenCalledTimes(2)
      log.mockRestore()
    })

    it('com a logo funcionando, é uma tentativa só', async () => {
      vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))

      const res = await call('treinos')

      expect(res.status).toBe(200)
      expect(renderCardImage).toHaveBeenCalledTimes(1)
      expect(renderCardImage).toHaveBeenCalledWith(STUDENT_CARDS[1], LOGO_ARENA)
    })

    describe('lembra a logo que quebra (um render só nos pedidos seguintes)', () => {
      /** O Satori recusa a logo: o render com ela lança, o sem ela sai. */
      function satoriRecusaALogo() {
        vi.mocked(renderCardImage).mockImplementation(async (_card, arena) =>
          arena.logoUrl
            ? (brokenImage() as never)
            : (new Response(PNG_BYTES, { headers: { 'content-type': 'image/png' } }) as never),
        )
      }

      it('o 1º pedido tenta duas vezes (a segunda prova que era a logo); o 2º já vai direto sem ela', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
        satoriRecusaALogo()

        const primeiro = await call('treinos')
        expect(primeiro.status).toBe(200)
        expect(renderCardImage).toHaveBeenCalledTimes(2)

        vi.mocked(renderCardImage).mockClear()
        const segundo = await call('treinos')

        expect(segundo.status).toBe(200)
        expect(segundo.headers.get('Cache-Control')).toBe('private, max-age=60')
        expect(new Uint8Array(await segundo.arrayBuffer())).toEqual(PNG_BYTES)
        expect(renderCardImage).toHaveBeenCalledTimes(1)
        expect(renderCardImage).toHaveBeenCalledWith(STUDENT_CARDS[1], { ...LOGO_ARENA, logoUrl: null })
        // Só o 1º pedido registra a recusa; o 2º não repete o erro no log.
        expect(log).toHaveBeenCalledTimes(1)
        log.mockRestore()
      })

      it('vale também para outro cartão da mesma arena e para o escopo do dono', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
        vi.mocked(loadOrgRetro).mockResolvedValue(orgRetro({ arena: LOGO_ARENA }))
        satoriRecusaALogo()
        await call('treinos')
        vi.mocked(renderCardImage).mockClear()

        const resumo = await call('resumo')
        const dono = await call('arena_numeros', '?escopo=arena')

        expect(resumo.status).toBe(200)
        expect(dono.status).toBe(200)
        expect(renderCardImage).toHaveBeenCalledTimes(2)
        expect(renderCardImage).toHaveBeenNthCalledWith(1, STUDENT_CARDS[2], { ...LOGO_ARENA, logoUrl: null })
        expect(renderCardImage).toHaveBeenNthCalledWith(2, ORG_CARDS[1], { ...LOGO_ARENA, logoUrl: null })
        log.mockRestore()
      })

      it('é por URL: outra arena, com logo boa, continua desenhando com a logo', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        const BOA: ArenaBrand = { ...ARENA, name: 'Arena Boa', logoUrl: 'https://abc.supabase.co/storage/v1/object/public/org-logos/y/logo.png' }
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
        satoriRecusaALogo()
        await call('treinos')

        vi.mocked(renderCardImage).mockClear()
        vi.mocked(renderCardImage).mockImplementation(
          async () => new Response(PNG_BYTES, { headers: { 'content-type': 'image/png' } }) as never,
        )
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: BOA }))
        await call('treinos')

        expect(renderCardImage).toHaveBeenCalledTimes(1)
        expect(renderCardImage).toHaveBeenCalledWith(STUDENT_CARDS[1], BOA)
        log.mockRestore()
      })

      it('trocar a logo (URL nova) volta a tentar com a logo, sem esperar o prazo', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
        satoriRecusaALogo()
        await call('treinos')

        const NOVA: ArenaBrand = { ...LOGO_ARENA, logoUrl: `${LOGO_ARENA.logoUrl}?v=2` }
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: NOVA }))
        vi.mocked(renderCardImage).mockClear()
        await call('treinos')

        expect(renderCardImage).toHaveBeenNthCalledWith(1, STUDENT_CARDS[1], NOVA)
        log.mockRestore()
      })

      it('só lembra quando a segunda tentativa deu certo: se as duas falham, a logo não é culpada', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
        vi.mocked(renderCardImage).mockImplementation(async () => brokenImage() as never)

        const primeiro = await call('treinos')
        expect(primeiro.status).toBe(500)

        vi.mocked(renderCardImage).mockClear()
        await call('treinos')

        // Sem memória, o 2º pedido repete as duas tentativas, a primeira COM a logo.
        expect(renderCardImage).toHaveBeenCalledTimes(2)
        expect(renderCardImage).toHaveBeenNthCalledWith(1, STUDENT_CARDS[1], LOGO_ARENA)
        log.mockRestore()
      })

      it('depois de 10 min tenta a logo de novo (a causa pode ter passado)', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        // Só o relógio de parede: o ReadableStream do corpo não pode depender de timer falso.
        vi.useFakeTimers({ toFake: ['Date'] })
        try {
          vi.setSystemTime(new Date('2026-12-09T12:00:00Z'))
          vi.mocked(loadMyRetro).mockResolvedValue(myRetro({ arena: LOGO_ARENA }))
          satoriRecusaALogo()
          await call('treinos')

          vi.setSystemTime(Date.now() + LOGO_MEMO_TTL_MS - 1)
          vi.mocked(renderCardImage).mockClear()
          await call('treinos')
          expect(renderCardImage).toHaveBeenCalledTimes(1) // ainda pula a logo

          vi.setSystemTime(Date.now() + 1)
          vi.mocked(renderCardImage).mockClear()
          await call('treinos')
          expect(renderCardImage).toHaveBeenNthCalledWith(1, STUDENT_CARDS[1], LOGO_ARENA)
        } finally {
          vi.useRealTimers()
          log.mockRestore()
        }
      })
    })
  })
})
