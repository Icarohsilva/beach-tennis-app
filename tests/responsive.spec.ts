// tests/responsive.spec.ts
// Responsividade dos componentes de risco, medida na bancada de fixtures
// (app/dev/responsivo). Roda SEM credencial de Supabase — é a parte que qualquer
// pessoa, e o CI, consegue rodar num container limpo.
//
// Para as rotas reais do app (que exigem sessão e banco), ver responsive-rotas.spec.ts.
import { test, expect } from '@playwright/test'
import {
  LARGURAS,
  conteudoCortado,
  emLargura,
  elementosQueEstouram,
  esperarSemRolagemHorizontal,
  invasaoDaFaixaReservada,
  linhasDeTexto,
} from './overflow'

const BANCADA = '/dev/responsivo'

/** Um bloco por componente; o nome casa com o `data-rig` da bancada. */
const BLOCOS = [
  'hero-header',
  'class-card',
  'checkin-progress',
  'frequencia',
  'liga-hero',
  'standings-table',
  'division-ranking',
  'confronto-dupla',
  'event-stats',
  'stat-cards-moeda',
  'update-banner',
  'linha-rotulo-chip',
  'agenda-quadras',
  'aluguel-reservar',
  'aluguel-checkout',
  'aluguel-status',
  'aluguel-painel',
  'aluguel-balcao',
  'retro-card',
  'retro-org',
] as const

/** iPhone SE: o celular mais baixo que o deck da Retrospectiva atende. */
const ALTURA_CELULAR_BAIXO = 568

/**
 * Alturas em que o deck é medido. 568 é o iPhone SE. 701 é o primeiro px acima do corte antigo
 * do degrau compacto (700), onde o resumo com arena de 50 letras invadia a faixa do botão de
 * Compartilhar em 400-448 px de largura; 720 é o corte novo (`max-height:720px`, o degrau
 * compacto vale ATÉ ele). Entre 721 e 900 vale o degrau de tela alta, que cabe com folga.
 */
const ALTURAS_DO_DECK = [ALTURA_CELULAR_BAIXO, 701, 720] as const

/** Faixa reservada no pé do cartão para o botão de Compartilhar (`pb-[...+6rem]`). */
const FAIXA_DO_COMPARTILHAR_PX = 96

/**
 * Quantos cartões a bancada deve conter. Sem o número exato, um seletor que deixasse de
 * casar (ou uma fixture que perdesse um cartão) faria a asserção de corte passar sobre
 * menos cartões do que pensa medir.
 */
const MOLDURAS_DO_DECK = 3
// Os 5 cartões do dono, na grade e de novo na coluna de 224px.
const CARTOES_DO_DONO = 5 * 2

for (const width of LARGURAS) {
  test.describe(`${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      // O aviso de cookies é fixo no rodapé e encobriria metade da bancada nos
      // screenshots — que são o artefato desta suíte. Mesma chave do componente.
      await page.addInitScript(() =>
        window.localStorage.setItem('arenahub_cookie_notice_dismissed_v1', '1'),
      )
      await page.goto(BANCADA)
      await emLargura(page, width)
    })

    test('a bancada não rola de lado', async ({ page }) => {
      await esperarSemRolagemHorizontal(page, width)
    })

    test('a bancada tem todos os blocos esperados', async ({ page }) => {
      // Sem isto, um bloco removido por engano transformaria a suíte em verde vazio:
      // "nenhum elemento estoura" é trivialmente verdadeiro sobre nada.
      for (const bloco of BLOCOS) {
        await expect(page.locator(`[data-rig="${bloco}"]`)).toHaveCount(1)
      }
    })

    for (const bloco of BLOCOS) {
      test(`nenhum elemento estoura em ${bloco}`, async ({ page }) => {
        const culpados = await elementosQueEstouram(page, `[data-rig="${bloco}"]`)
        expect(culpados, `estouros em ${bloco} @ ${width}px:\n${culpados.join('\n')}`).toEqual([])
      })
    }

    // Contrato de legibilidade, não de geometria: um rótulo de KPI é uma etiqueta,
    // não um parágrafo. Sem esta asserção a suíte fica cega para o defeito original
    // do hero — em 3 colunas fixas a caixa tinha ~53px em 320px e
    // "CHECK-INS DO MÊS · WELLHUB" se desdobrava em 5 linhas empilhadas contra o
    // número e a dica. Não estourava nada; só ficava ilegível.
    test('rótulo de KPI não vira parágrafo', async ({ page }) => {
      const linhas = await linhasDeTexto(
        page,
        '[data-rig="hero-header"] p.uppercase:not([data-rig-label])',
      )
      expect(linhas.length, 'nenhum rótulo encontrado no hero').toBeGreaterThan(0)
      linhas.forEach((n, i) => {
        expect(n, `rótulo #${i} do hero ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2)
      })
    })

    // Valor de KPI é um número, não um parágrafo. Um estouro não acusa isto: o
    // `break-words` que antes evitava o transbordo quebrava "R$ 12.345,67" DENTRO do
    // número, em "R$" / "12.345," / "67" — geometricamente correto e ilegível.
    test('valor de KPI não quebra em várias linhas', async ({ page }) => {
      const linhas = await linhasDeTexto(
        page,
        '[data-rig="stat-cards-moeda"] p.font-extrabold',
      )
      expect(linhas.length, 'nenhum valor encontrado nos stat cards').toBeGreaterThan(0)
      linhas.forEach((n, i) => {
        expect(n, `valor #${i} ocupa ${n} linhas em ${width}px`).toBe(1)
      })
    })

    // O nome do plano contra o chip de status: com o chip `shrink-0` e sem permissão
    // de quebrar a linha, o nome era comprimido a ~60px e virava uma coluna de 5
    // linhas de uma palavra cada. Nada estourava; ficava impossível de ler.
    test('título ao lado de chip não afina em coluna de palavras', async ({ page }) => {
      const linhas = await linhasDeTexto(page, '[data-rig="linha-rotulo-chip"] h3')
      expect(linhas.length, 'nenhum título encontrado').toBeGreaterThan(0)
      linhas.forEach((n) => {
        expect(n, `o título ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(3)
      })
    })

    // O defeito relatado: com a dupla numa linha só e `truncate`, o celular
    // cortava o parceiro ("Ícaro Silva / Danielle da…"). Nome cortado não estoura
    // nada — o `truncate` contém o texto —, então só olhando o nome se pega isto.
    test('confronto mostra cada nome da dupla inteiro', async ({ page }) => {
      // O nome, não o <li>: o item também leva o avatar, e um `truncate` no nome
      // cortaria o texto sem o <li> ficar mais largo.
      const nomes = await page.$$eval('[data-rig="confronto-dupla"] li > span:last-child', (els) =>
        els.map((el) => ({ texto: el.textContent ?? '', cortado: el.scrollWidth > el.clientWidth + 1 })),
      )
      // 2 confrontos × 2 lados × 2 jogadores: um nome por linha, nunca a dupla junta.
      expect(nomes.length).toBe(8)
      for (const n of nomes) {
        expect(n.cortado, `"${n.texto}" aparece cortado em ${width}px`).toBe(false)
      }
    })

    // O diálogo de balcão vai por portal para o <body>, fora do bloco da bancada, então a
    // asserção por bloco não o vê. Aqui: nada passa da borda da tela, a folha não rola de lado
    // e nenhum campo/texto passa da própria folha.
    test('diálogo de aluguel de balcão cabe na tela', async ({ page }) => {
      const dialogo = page.locator('[role="dialog"][aria-labelledby="new-rental-title"]')
      await expect(dialogo).toHaveCount(1)
      const culpados = await dialogo.evaluate((el, w) => {
        const folha = el.querySelector('h2')!.parentElement!
        const out: string[] = []
        if (folha.scrollWidth > folha.clientWidth + 1) out.push(`folha rola de lado: ${folha.scrollWidth}px em ${folha.clientWidth}px`)
        const caixa = folha.getBoundingClientRect()
        if (caixa.right > w + 1 || caixa.left < -1) out.push(`folha fora da tela: ${caixa.left}..${caixa.right}`)
        for (const f of Array.from(folha.querySelectorAll('*'))) {
          const r = f.getBoundingClientRect()
          if (r.width === 0) continue
          if (r.right > caixa.right + 1 || r.left < caixa.left - 1) {
            out.push(`<${f.tagName.toLowerCase()}> "${(f.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)} fora de ${Math.round(caixa.left)}..${Math.round(caixa.right)}`)
          }
        }
        return out
      }, width)
      expect(culpados, `diálogo @ ${width}px:\n${culpados.join('\n')}`).toEqual([])
    })

    // O ponto cego das asserções acima: a caixa do cartão é `overflow-hidden`, então conteúdo
    // que não cabe é CORTADO, e nada estoura nem encosta na borda da página. É assim que a
    // manchete e a última estatística dos cartões cheios sumiam da grade do dono.
    //
    // Grade do dono em largura de celular e, na coluna de 224px, na mais estreita que o
    // admin produz (768px, duas colunas ao lado da barra lateral). Só os cartões: a lista
    // "Mais assíduos" é `<section>` também, mas sem `aria-label`.
    test('cartões do dono não cortam o próprio conteúdo', async ({ page }) => {
      const { total, cortados } = await conteudoCortado(
        page,
        '[data-rig="retro-org"] section[aria-label]',
      )
      expect(total, 'cartões do dono encontrados na bancada').toBe(CARTOES_DO_DONO)
      expect(cortados, `cartão cortado @ ${width}px:\n${cortados.join('\n')}`).toEqual([])
    })

    // O deck do aluno é a tela inteira do celular, e as regras de "celular baixo" do cartão
    // (`max-height: 720px`) olham o viewport, que é também a altura da moldura (`100dvh`, como
    // no deck de verdade). Por isso o viewport é posto na altura de um aparelho: 568 (iPhone
    // SE), 701 (logo acima do corte antigo de 700) e 720 (o corte novo). Em 900px as regras de
    // tela alta valeriam numa moldura de 900, o caso que nenhum celular baixo produz.
    for (const altura of ALTURAS_DO_DECK) {
      test(`cartões do deck cabem em ${altura}px de altura`, async ({ page }) => {
        await page.setViewportSize({ width, height: altura })
        const seletor = '[data-rig="retro-card"] section[aria-label]'

        const { total, cortados } = await conteudoCortado(page, seletor)
        expect(total, 'cartões do deck encontrados na bancada').toBe(MOLDURAS_DO_DECK)
        expect(cortados, `cartão cortado @ ${width}x${altura}:\n${cortados.join('\n')}`).toEqual([])

        // O mesmo critério em número: o texto mais baixo fica acima da faixa do Compartilhar.
        const faixa = await invasaoDaFaixaReservada(page, seletor, FAIXA_DO_COMPARTILHAR_PX)
        expect(faixa.total, 'cartões do deck medidos na faixa').toBe(MOLDURAS_DO_DECK)
        expect(faixa.medidos, 'trechos de texto medidos').toBeGreaterThan(MOLDURAS_DO_DECK * 3)
        expect(
          faixa.invadidos,
          `texto sobre a faixa do Compartilhar @ ${width}x${altura}:\n${faixa.invadidos.join('\n')}`,
        ).toEqual([])
      })
    }

    test('screenshot da bancada', async ({ page }, testInfo) => {
      // Caminho fixo, não só `testInfo.attach`: com o reporter `list` (CI) os anexos
      // não chegam ao disco, e em tarefa de responsividade o screenshot É o
      // entregável — é olhando o 320px que se confere o resultado.
      const arquivo = `tests/.artifacts/bancada-${width}px.png`
      // Na altura do celular mais baixo, e não nos 900px da suíte: os cartões do deck mudam de
      // tamanho com a altura do viewport, e a 900px a foto mostraria o cartão de tela alta
      // espremido numa moldura de 568px (cortado), combinação que nenhum aparelho produz.
      await page.setViewportSize({ width, height: ALTURA_CELULAR_BAIXO })
      const png = await page.screenshot({ fullPage: true, path: arquivo })
      await testInfo.attach(`bancada-${width}px.png`, { body: png, contentType: 'image/png' })
    })
  })
}
