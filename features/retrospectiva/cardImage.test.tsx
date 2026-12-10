// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import type { ArenaBrand } from './loaders'
import { ARENA_NAME_SIZE, ARENA_NAME_SIZE_WITH_LOGO, CONTENT_WIDTH, renderCardImage } from './cardImage'
import { ellipsize } from './ellipsize'
import { loadSoraFonts } from './fonts'
import { logoMemo } from './logo'
import { readPngSize } from './testing/pngSize'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

// Logo no formato que o Storage devolve; o fetch é sempre falso nestes testes.
const LOGO_URL = 'https://abc.supabase.co/storage/v1/object/public/org-logos/x/logo.png?v=1'

const ARENA: ArenaBrand = { name: 'Arena Sol', logoUrl: null }

const SHORT_CARD: RetroCard = {
  kind: 'treinos',
  eyebrow: 'Seus treinos',
  headline: 'Dias em que você treinou',
  stats: [{ value: '47', label: 'treinos' }],
}

const FOUR_STATS_CARD: RetroCard = {
  kind: 'arena_ritmo',
  eyebrow: 'O ritmo',
  headline: 'O que mais enche a arena',
  stats: [
    { value: 'setembro', label: 'mês mais cheio' },
    { value: 'quarta-feira', label: 'dia mais cheio' },
    { value: '19h', label: 'horário mais cheio' },
    { value: 'Iniciante da noite com Ação e Coração', label: 'turma mais frequentada' },
  ],
}

const OPENING_CARD: RetroCard = {
  kind: 'abertura',
  eyebrow: 'Olá, José',
  headline: 'Seu 2026 na Arena Sol',
  stats: [],
  note: '22 jul a 8 dez',
}

afterEach(() => {
  vi.unstubAllGlobals()
  // A logo fica lembrada por instância (também a que falhou, por 2 min); sem limpar, a
  // primeira resposta de `fetch` falsa valeria para todos os testes seguintes, que usam a mesma URL.
  logoMemo.clear()
})

async function pngOf(card: RetroCard, arena: ArenaBrand, options?: Parameters<typeof renderCardImage>[2]) {
  const response = await renderCardImage(card, arena, options)
  return response.arrayBuffer()
}

function expectStoryPng(buf: ArrayBuffer) {
  expect(Array.from(new Uint8Array(buf).slice(0, 4))).toEqual(PNG_SIGNATURE)
  expect(readPngSize(buf)).toEqual({ width: 1080, height: 1920 })
}

/** `fetch` falso que devolve a logo da arena (PNG). */
function stubLogoFetch(logo: Uint8Array<ArrayBuffer>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(logo, { status: 200, headers: { 'content-type': 'image/png' } })),
  )
}

/** Um PNG de verdade (logo de 300x100) feito com o próprio ImageResponse. */
async function makeLogoPng(): Promise<Uint8Array<ArrayBuffer>> {
  const fonts = await loadSoraFonts()
  const res = new ImageResponse(
    <div style={{ display: 'flex', width: 300, height: 100, background: '#2563eb', color: '#fff', fontSize: 40 }}>
      LOGO
    </div>,
    { width: 300, height: 100, fonts },
  )
  return new Uint8Array(await res.arrayBuffer())
}

describe('renderCardImage', () => {
  it('gera PNG 1080x1920 para um cartão com acentos', async () => {
    const card: RetroCard = {
      ...SHORT_CARD,
      eyebrow: 'Presenças e check-ins',
      headline: 'Você marcou presença: açaí, coração e ação',
      stats: [{ value: '1.234', label: 'presenças confirmadas' }],
      note: 'Check-in: você avisou que chegou. Presença: confirmada na chamada.',
    }

    expectStoryPng(await pngOf(card, ARENA))
  })

  it('cartão sem estatísticas e com nota (abertura)', async () => {
    expectStoryPng(await pngOf(OPENING_CARD, ARENA))
  })

  it('cartão com quatro estatísticas, uma delas com valor comprido', async () => {
    expectStoryPng(await pngOf(FOUR_STATS_CARD, ARENA))
  })

  it('sem logo (logoUrl nulo) cai no nome da arena em texto', async () => {
    expectStoryPng(await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null }))
  })

  it('nome de arena de 60 caracteres não quebra o layout', async () => {
    const name = 'Arena Beach Tennis e Esportes de Areia Costa Dourada Norte 2'
    expect(name).toHaveLength(60)

    expectStoryPng(await pngOf(SHORT_CARD, { ...ARENA, name }))
    // O cartão de resumo repete o nome na manchete: o caso mais comprido.
    expectStoryPng(
      await pngOf(
        { ...OPENING_CARD, kind: 'resumo', headline: `Meu 2026 na ${name}` },
        { ...ARENA, name },
      ),
    )
  })

  it('o nome da arena passa pelo ellipsize: a imagem é a mesma do nome já cortado', async () => {
    // Sem a ligação, o nome comprido seguiria inteiro para o CSS do Satori, que deixa as
    // reticências fora da caixa. O PNG do nome longo tem de ser idêntico, byte a byte,
    // ao do nome que o ellipsize já entregaria cortado.
    const name = 'Complexo Esportivo Amaral Mendes Beach Tennis'
    const cut = ellipsize(name, ARENA_NAME_SIZE, CONTENT_WIDTH)
    expect(cut).not.toBe(name)

    const longo = Buffer.from(await pngOf(SHORT_CARD, { ...ARENA, name }))
    const cortado = Buffer.from(await pngOf(SHORT_CARD, { ...ARENA, name: cut }))

    expect(longo.equals(cortado)).toBe(true)
  })

  it('logo que falha (rede) → PNG válido, igual ao do cartão sem logo', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    vi.stubGlobal('fetch', fetchMock)

    const comFalha = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })
    const semLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expectStoryPng(comFalha)
    expect(comFalha.byteLength).toBe(semLogo.byteLength)
  })

  it('logo que carrega entra na imagem (PNG diferente do cartão sem logo)', async () => {
    const logo = await makeLogoPng()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(logo, { status: 200, headers: { 'content-type': 'image/png' } })),
    )

    const comLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })
    const semLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null })

    expectStoryPng(comLogo)
    expect(comLogo.byteLength).not.toBe(semLogo.byteLength)
  })

  describe('cabeçalho: logo EM CIMA do nome da arena', () => {
    /** Faixa vertical [primeira, última] das linhas que têm pixel que bate com `match`, na faixa y0..y1. */
    async function inkRows(
      buf: ArrayBuffer,
      match: (r: number, g: number, b: number) => boolean,
      y0: number,
      y1: number,
    ): Promise<[number, number] | null> {
      const { data, info } = await sharp(Buffer.from(buf)).raw().toBuffer({ resolveWithObject: true })
      let first = -1
      let last = -1
      for (let y = y0; y < y1; y++) {
        for (let x = 60; x < info.width - 60; x++) {
          const i = (y * info.width + x) * info.channels
          if (match(data[i], data[i + 1], data[i + 2])) {
            if (first < 0) first = y
            last = y
            break
          }
        }
      }
      return first < 0 ? null : [first, last]
    }
    // A logo de teste é um bloco azul #2563eb; o nome é areia clara (#F3EDE2).
    const isLogo = (r: number, g: number, b: number) => r < 80 && g > 70 && g < 130 && b > 200
    const isName = (r: number, g: number, b: number) => r > 200 && g > 190 && b > 170

    it('com logo: a logo vem primeiro e o nome da arena aparece logo abaixo dela', async () => {
      stubLogoFetch(await makeLogoPng())
      const buf = await pngOf(SHORT_CARD, { ...ARENA, name: 'Arena Sol', logoUrl: LOGO_URL })

      const logo = await inkRows(buf, isLogo, 200, 700)
      expect(logo).not.toBeNull()
      // O nome é texto claro na faixa logo abaixo da logo (antes da manchete).
      const name = await inkRows(buf, isName, logo![1] + 1, logo![1] + 60)
      expect(name).not.toBeNull()
      expect(name![0] - logo![1]).toBeLessThan(30) // colado na logo, não solto
      // A logo continua no topo da zona segura (250 px do início).
      expect(logo![0]).toBeGreaterThanOrEqual(250)
    })

    it('sem logo: só o nome, sem nada azul de logo, no mesmo ponto onde a logo começaria', async () => {
      const buf = await pngOf(SHORT_CARD, { ...ARENA, name: 'Arena Sol', logoUrl: null })

      expect(await inkRows(buf, isLogo, 200, 700)).toBeNull()
      const name = await inkRows(buf, isName, 200, 400)
      expect(name).not.toBeNull()
    })

    it('logo que falha cai no mesmo cartão sem logo: só o nome (sem logo e sem nome duplicado)', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          throw new TypeError('fetch failed')
        }),
      )
      const comFalha = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })
      const semLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null })
      expect(Buffer.from(comFalha).equals(Buffer.from(semLogo))).toBe(true)
    })

    it('o nome embaixo da logo também passa pelo ellipsize (corpo menor, mesma largura útil)', async () => {
      const name = 'Complexo Esportivo Amaral Mendes Beach Tennis Clube'
      const cut = ellipsize(name, ARENA_NAME_SIZE_WITH_LOGO, CONTENT_WIDTH)
      expect(cut).not.toBe(name)
      stubLogoFetch(await makeLogoPng())

      const longo = Buffer.from(await pngOf(SHORT_CARD, { ...ARENA, name, logoUrl: LOGO_URL }))
      logoMemo.clear()
      stubLogoFetch(await makeLogoPng())
      const cortado = Buffer.from(await pngOf(SHORT_CARD, { ...ARENA, name: cut, logoUrl: LOGO_URL }))

      expect(longo.equals(cortado)).toBe(true)
    })
  })

  it('logo SVG com largura e altura entra na imagem', async () => {
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="#fff"/></svg>',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(svg, { status: 200, headers: { 'content-type': 'image/svg+xml' } })),
    )

    const comLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })
    const semLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null })

    expectStoryPng(comLogo)
    expect(comLogo.byteLength).not.toBe(semLogo.byteLength)
  })

  it('logo SVG só com viewBox (o que o Illustrator e o Figma exportam) entra na imagem', async () => {
    // É o SVG mais comum e o que a arena sobe em /admin: sem `width`/`height`, só o
    // viewBox. Em produção 2 das 3 logos cadastradas são SVG, então um viewBox que o
    // Satori não aceitasse tiraria a logo da arena do cartão sem nenhum erro.
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 120"><rect width="400" height="120" fill="#f472b6"/></svg>',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(svg, { status: 200, headers: { 'content-type': 'image/svg+xml' } })),
    )

    const comLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })
    const semLogo = await pngOf(SHORT_CARD, { ...ARENA, logoUrl: null })

    expectStoryPng(comLogo)
    expect(comLogo.byteLength).not.toBe(semLogo.byteLength)
  })

  it('SVG sem viewBox nem largura/altura faz o corpo falhar: é por isso que a rota tenta sem a logo', async () => {
    // O ImageResponse é preguiçoso: renderCardImage devolve a resposta, e o erro do
    // Satori ("missing viewBox") só aparece ao ler o corpo. Este teste fixa o
    // comportamento que justifica o plano B de app/api/retrospectiva/card/[kind]/route.tsx;
    // se uma atualização do Next consertar isso, ele cai e o plano B pode ser reavaliado.
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="300" height="100" fill="#fff"/></svg>',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(svg, { status: 200, headers: { 'content-type': 'image/svg+xml' } })),
    )

    const response = await renderCardImage(SHORT_CARD, { ...ARENA, logoUrl: LOGO_URL })

    await expect(response.arrayBuffer()).rejects.toThrow()
  })

  describe('cores da plataforma (azul-marinho e areia), nunca as da arena cliente', () => {
    /** [r, g, b] do pixel (x, y) do PNG. */
    async function pixelsOf(buf: ArrayBuffer, points: [number, number][]): Promise<number[][]> {
      const { data, info } = await sharp(Buffer.from(buf)).raw().toBuffer({ resolveWithObject: true })
      return points.map(([x, y]) => {
        const i = (y * info.width + x) * info.channels
        return [data[i], data[i + 1], data[i + 2]]
      })
    }

    it('o fundo é azul de ponta a ponta (canto de cima, meio e pé), sem tom dourado', async () => {
      const buf = await pngOf(SHORT_CARD, ARENA)
      const pixels = await pixelsOf(buf, [
        [1000, 30],
        [60, 960],
        [540, 1890],
      ])
      for (const [r, , b] of pixels) {
        expect(b).toBeGreaterThan(r + 20) // azul domina; dourado/laranja teria r > b
      }
    })

    it('o destaque é a areia da logo (#D9B98C) e o cartão tem esse tom em algum lugar', async () => {
      const buf = await pngOf(SHORT_CARD, ARENA)
      const { data, info } = await sharp(Buffer.from(buf)).raw().toBuffer({ resolveWithObject: true })
      let sand = 0
      for (let i = 0; i < data.length; i += info.channels) {
        if (Math.abs(data[i] - 0xd9) < 6 && Math.abs(data[i + 1] - 0xb9) < 6 && Math.abs(data[i + 2] - 0x8c) < 6) sand++
      }
      expect(sand).toBeGreaterThan(500)
    })

    // Cada renderização do PNG leva ~1,3 s aqui e bem mais no CI: o prazo padrão (5 s) estourava com
    // cinco delas. São três (base, uma cor forte e uma fora da lista) e o prazo é explícito.
    it('uma cor de marca vinda da arena (mesmo que alguém a passe) não muda um pixel', { timeout: 60_000 }, async () => {
      const base = new Uint8Array(await pngOf(SHORT_CARD, ARENA))
      for (const color of ['#dc2626', '#123456']) {
        const arena = { ...ARENA, brandColor: color } as unknown as ArenaBrand
        expect(new Uint8Array(await pngOf(SHORT_CARD, arena))).toEqual(base)
      }
    })
  })

  it('usa a Sora de verdade: sem a fonte o PNG sai diferente (não é fallback silencioso)', async () => {
    // Se a Sora não carregasse, o Satori cairia calado numa fonte padrão e todos os
    // testes de "PNG válido" continuariam passando. Por isso a prova é comparativa:
    // o mesmo cartão com as fontes memoizadas (duas vezes, para provar que a
    // memoização não quebra a segunda chamada) e com `fonts: []`, que faz o
    // next/og usar a fonte embutida. A Sora tem outras métricas, então o
    // PNG tem de ter outro tamanho.
    const primeira = await pngOf(SHORT_CARD, ARENA)
    const segunda = await pngOf(SHORT_CARD, ARENA)
    const semSora = await pngOf(SHORT_CARD, ARENA, { fonts: [] })

    expectStoryPng(primeira)
    expectStoryPng(segunda)
    expectStoryPng(semSora)
    expect(segunda.byteLength).toBe(primeira.byteLength)
    expect(semSora.byteLength).not.toBe(primeira.byteLength)
  })

  it.each([
    ['sem logo', false],
    ['com logo (e o nome embaixo dela)', true],
  ])('o rodapé ArenaOrbi é desenhado e não encosta no conteúdo do cartão mais cheio, %s', async (_label, withLogo) => {
    // O rodapé tem ~85 px (símbolo, nome e slogan) e o conteúdo mora numa caixa de
    // `overflow: hidden` que encolhe para dar lugar a ele. Se um dia o rodapé crescer, o
    // cartão mais cheio perde a última linha SEM erro nenhum. Por isso a prova é nos pixels:
    // o `resumo` com o nome de arena de 60 letras (manchete de 4 linhas, 3 estatísticas e
    // a nota) é o pior caso, e entre a última linha dele e o rodapé tem de sobrar respiro.
    const name = 'Arena Beach Tennis e Esportes de Areia Costa Dourada Norte 2'
    const resumo: RetroCard = {
      kind: 'resumo',
      eyebrow: 'Resumo',
      headline: `Meu 2026 na ${name}`,
      stats: [
        { value: '12.345', label: 'treinos' },
        { value: '12.345', label: 'presenças confirmadas' },
        { value: '12.345', label: 'check-ins realizados' },
      ],
      note: '22 jul a 8 dez',
    }

    if (withLogo) stubLogoFetch(await makeLogoPng())
    const arena = { ...ARENA, name, logoUrl: withLogo ? LOGO_URL : null }

    const { data, info } = await sharp(Buffer.from(await pngOf(resumo, arena)))
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true })

    // Linhas com tinta clara (texto), fora a margem lateral; juntas em blocos de linhas.
    const inked: number[] = []
    for (let y = 0; y < info.height; y++) {
      let hit = false
      for (let x = 60; x < info.width - 60 && !hit; x++) hit = data[y * info.width + x] > 110
      if (hit) inked.push(y)
    }
    const blocks: Array<[number, number]> = []
    for (const y of inked) {
      const last = blocks[blocks.length - 1]
      if (last && y - last[1] <= 3) last[1] = y
      else blocks.push([y, y])
    }

    // O último bloco é o rodapé (símbolo e texto se sobrepõem na vertical); o de antes é a nota.
    expect(blocks.length).toBeGreaterThan(2)
    const [footer, note] = [blocks[blocks.length - 1], blocks[blocks.length - 2]]
    expect(footer[1] - footer[0]).toBeGreaterThan(60)
    expect(footer[0] - note[1]).toBeGreaterThanOrEqual(16)
    // E o rodapé fica dentro da zona segura de baixo (250 px do fim).
    expect(footer[1]).toBeLessThanOrEqual(info.height - 250)
  })
})
