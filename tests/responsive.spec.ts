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
  'admin-barra',
  'admin-mais',
  'aluno-barra',
  'aluno-barra-visitante',
  'aluno-mais',
  'config-lista',
  'duelos-home',
  'duelos-novo',
  'duelos-detalhe',
  'duelos-dupla',
  'duelos-confrontos',
  'perfil-lista',
  'torneio-abas',
  'agendar-hub',
  'agenda-abas',
  'parceiros-abas',
  'agenda-passados',
  'liga-medalhas',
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

/** Atalhos da folha "Mais" do dono: Negócio (3) + Comunidade (4) + Academia (3). */
const ATALHOS_DA_FOLHA = 10

/** Atalhos da folha "Mais" do aluno no pior caso (staff e plataforma ligados): 5 + 2. */
const ATALHOS_DA_FOLHA_ALUNO = 7

/** Tempo da animação de entrada da folha (220 ms) com folga: medir no meio dela erra até 16px. */
const ESPERA_DA_ANIMACAO_MS = 400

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


    // ---- Menu do admin no celular (barra de baixo + folha "Mais") ----

    // A pílula é o alvo de toque mais usado do painel: 44px é o mínimo confortável para o dedo, e
    // o rótulo de uma linha é o que mantém as cinco colunas iguais (com quebra, "Quadras" desceria
    // e a coluna ficaria mais alta que as vizinhas).
    test('barra do admin: cinco alvos de pelo menos 44px e rótulo em uma linha', async ({ page }) => {
      const alvos = page.locator('[data-rig="admin-barra"] nav :is(a, button)')
      await expect(alvos).toHaveCount(5)
      const caixas = await alvos.evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { texto: el.textContent ?? '', largura: r.width, altura: r.height }
        }),
      )
      for (const c of caixas) {
        expect(c.largura, `"${c.texto}" tem ${c.largura}px de largura em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(c.altura, `"${c.texto}" tem ${c.altura}px de altura em ${width}px`).toBeGreaterThanOrEqual(44)
      }
      const linhas = await linhasDeTexto(page, '[data-rig="admin-barra"] nav :is(a, button) > span')
      expect(linhas, 'rótulos da barra encontrados').toHaveLength(5)
      linhas.forEach((n, i) => expect(n, `rótulo #${i} da barra ocupa ${n} linhas em ${width}px`).toBe(1))
    })

    // O ponto cego: atalho de grade com palavra comprida NÃO quebra no meio (sem `break-words`),
    // ele passa da caixa do atalho. `scrollWidth` do atalho (e não do rótulo, que cresce junto
    // com o texto) é o que acusa isso, e é por isso que o defeito aparece aqui e não em produção.
    test('Mais do admin: rótulo de atalho nunca é cortado nem quebra a palavra', async ({ page }) => {
      const atalhos = await page.$$eval('[data-rig="admin-mais"] [data-sheet-scroll] a', (els) =>
        els.map((el) => ({ texto: el.textContent ?? '', cortado: el.scrollWidth > el.clientWidth + 1 })),
      )
      expect(atalhos, 'atalhos da folha encontrados').toHaveLength(ATALHOS_DA_FOLHA)
      for (const a of atalhos) expect(a.cortado, `"${a.texto}" passa da caixa do atalho em ${width}px`).toBe(false)

      const linhas = await linhasDeTexto(page, '[data-rig="admin-mais"] [data-sheet-scroll] a > span')
      expect(linhas, 'rótulos de atalho medidos').toHaveLength(ATALHOS_DA_FOLHA)
      linhas.forEach((n, i) => expect(n, `atalho #${i} ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2))
    })

    // O defeito que motivou tudo: o Sair no fim de uma lista longa. Aqui ele mora no cabeçalho da
    // folha, e só a grade rola. O viewport é posto na altura do quadro (568, iPhone SE) porque a
    // folha limita a própria altura em `100dvh`; em 900px de viewport a folha caberia inteira e
    // a "grade que rola" não rolaria nada.
    test('Mais do admin: Sair visível, folha acima da pílula e só a grade rola', async ({ page }) => {
      await page.setViewportSize({ width, height: ALTURA_CELULAR_BAIXO })
      await page.waitForTimeout(ESPERA_DA_ANIMACAO_MS)
      const m = await page.evaluate(() => {
        const bloco = document.querySelector('[data-rig="admin-mais"]')!
        const tela = bloco.querySelector('[data-rig-tela]')!.getBoundingClientRect()
        const folha = bloco.querySelector<HTMLElement>('[role="dialog"]')!
        const caixaFolha = folha.getBoundingClientRect()
        const pilula = bloco.querySelector('nav')!.getBoundingClientRect()
        const sair = Array.from(folha.querySelectorAll('button'))
          .find((b) => b.textContent?.trim() === 'Sair')!
          .getBoundingClientRect()
        const grade = folha.querySelector<HTMLElement>('[data-sheet-scroll]')!
        return {
          larguraDaTela: window.innerWidth,
          tela: { topo: tela.top, base: tela.bottom },
          folha: { topo: caixaFolha.top, base: caixaFolha.bottom },
          pilulaTopo: pilula.top,
          sair: { esq: sair.left, dir: sair.right, topo: sair.top, base: sair.bottom },
          grade: { conteudo: grade.scrollHeight, caixa: grade.clientHeight },
          folhaRola: folha.scrollHeight - folha.clientHeight,
        }
      })
      const onde = `@ ${width}x${ALTURA_CELULAR_BAIXO}: ${JSON.stringify(m)}`
      expect(m.sair.esq, `Sair sai pela esquerda ${onde}`).toBeGreaterThanOrEqual(0)
      expect(m.sair.dir, `Sair sai pela direita ${onde}`).toBeLessThanOrEqual(m.larguraDaTela)
      expect(m.sair.topo, `Sair acima do quadro ${onde}`).toBeGreaterThanOrEqual(m.tela.topo)
      expect(m.sair.base, `Sair abaixo do pé do quadro ${onde}`).toBeLessThanOrEqual(m.tela.base)
      expect(m.folha.topo, `folha sai pelo topo do quadro ${onde}`).toBeGreaterThanOrEqual(m.tela.topo)
      expect(m.folha.base, `folha cobre a pílula ${onde}`).toBeLessThanOrEqual(m.pilulaTopo + 1)
      expect(m.grade.conteudo, `a grade deveria ter mais conteúdo que caixa ${onde}`).toBeGreaterThan(m.grade.caixa)
      expect(m.folhaRola, `a folha inteira rola (cabeçalho e rodapé deviam ficar parados) ${onde}`).toBeLessThanOrEqual(1)
    })

    // O `HelpButton` abre modais `fixed inset-0` de dentro da folha. `transform`, `filter`,
    // `backdrop-filter`, `contain` (e `will-change` deles) em QUALQUER ancestral viram o bloco
    // de contenção desses modais, e o modal abriria do tamanho da folha, preso. Os testes
    // unitários leem classes; este lê o estilo calculado, que é o que o navegador de fato aplica.
    test('Mais do admin: nenhum ancestral do Ajuda prende elementos fixos', async ({ page }) => {
      await page.waitForTimeout(ESPERA_DA_ANIMACAO_MS)
      const r = await page.evaluate(() => {
        const bloco = document.querySelector('[data-rig="admin-mais"]')!
        const tela = bloco.querySelector('[data-rig-tela]')!
        const ajuda = Array.from(bloco.querySelectorAll('[role="dialog"] button')).find(
          (b) => b.textContent?.trim() === 'Ajuda',
        )
        if (!ajuda) return { achouAjuda: false, chegouNoQuadro: false, presos: [] as string[], niveis: 0 }
        const presos: string[] = []
        let niveis = 0
        let el: Element | null = ajuda.parentElement
        for (; el && el !== tela; el = el.parentElement) {
          niveis += 1
          const e = getComputedStyle(el)
          const nome = `<${el.tagName.toLowerCase()} ${(el.getAttribute('class') ?? '').split(/\s+/).slice(0, 3).join('.')}>`
          if (e.transform !== 'none') presos.push(`${nome} transform: ${e.transform}`)
          if (e.filter !== 'none') presos.push(`${nome} filter: ${e.filter}`)
          if (e.backdropFilter && e.backdropFilter !== 'none') presos.push(`${nome} backdrop-filter: ${e.backdropFilter}`)
          if (/paint|layout|strict|content/.test(e.contain)) presos.push(`${nome} contain: ${e.contain}`)
          if (/transform|filter|perspective/.test(e.willChange)) presos.push(`${nome} will-change: ${e.willChange}`)
        }
        return { achouAjuda: true, chegouNoQuadro: el === tela, presos, niveis }
      })
      // Sem estes dois, a asserção passaria sobre uma subida que nunca começou ou não terminou.
      expect(r.achouAjuda, 'botão Ajuda na folha da bancada').toBe(true)
      expect(r.chegouNoQuadro, 'a subida chegou ao quadro da bancada').toBe(true)
      expect(r.niveis, 'ancestrais medidos').toBeGreaterThanOrEqual(2)
      expect(r.presos, `ancestral do Ajuda prende elementos fixos @ ${width}px:\n${r.presos.join('\n')}`).toEqual([])
    })

    // ---- Barra do aluno (pílula) e folha "Mais" ----

    for (const [bloco, total] of [['aluno-barra', 5], ['aluno-barra-visitante', 4]] as const) {
      test(`${bloco}: ${total} alvos de pelo menos 44px e rótulo em uma linha`, async ({ page }) => {
        const alvos = page.locator(`[data-rig="${bloco}"] nav :is(a, button)`)
        await expect(alvos).toHaveCount(total)
        const caixas = await alvos.evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect()
            return { texto: el.textContent ?? '', largura: r.width, altura: r.height }
          }),
        )
        for (const c of caixas) {
          expect(c.largura, `"${c.texto}" tem ${c.largura}px de largura em ${width}px`).toBeGreaterThanOrEqual(44)
          expect(c.altura, `"${c.texto}" tem ${c.altura}px de altura em ${width}px`).toBeGreaterThanOrEqual(44)
        }
        const linhas = await linhasDeTexto(page, `[data-rig="${bloco}"] nav :is(a, button) > span`)
        expect(linhas, 'rótulos da barra encontrados').toHaveLength(total)
        linhas.forEach((n, i) => expect(n, `rótulo #${i} ocupa ${n} linhas em ${width}px`).toBe(1))
      })
    }

    test('Mais do aluno: atalhos sem corte, em até 2 linhas', async ({ page }) => {
      const atalhos = await page.$$eval('[data-rig="aluno-mais"] [data-sheet-scroll] a', (els) =>
        els.map((el) => ({ texto: el.textContent ?? '', cortado: el.scrollWidth > el.clientWidth + 1 })),
      )
      expect(atalhos, 'atalhos da folha encontrados').toHaveLength(ATALHOS_DA_FOLHA_ALUNO)
      for (const a of atalhos) expect(a.cortado, `"${a.texto}" passa da caixa do atalho em ${width}px`).toBe(false)
      const linhas = await linhasDeTexto(page, '[data-rig="aluno-mais"] [data-sheet-scroll] a > span')
      expect(linhas).toHaveLength(ATALHOS_DA_FOLHA_ALUNO)
      linhas.forEach((n, i) => expect(n, `atalho #${i} ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2))
    })

    test('Mais do aluno: Sair e Ver meu perfil visíveis, folha acima da pílula, folha não rola', async ({ page }) => {
      await page.setViewportSize({ width, height: ALTURA_CELULAR_BAIXO })
      await page.waitForTimeout(ESPERA_DA_ANIMACAO_MS)
      const m = await page.evaluate(() => {
        const bloco = document.querySelector('[data-rig="aluno-mais"]')!
        const tela = bloco.querySelector('[data-rig-tela]')!.getBoundingClientRect()
        const folha = bloco.querySelector<HTMLElement>('[role="dialog"]')!
        const caixaFolha = folha.getBoundingClientRect()
        const pilula = bloco.querySelector('nav')!.getBoundingClientRect()
        const box = (el: Element) => {
          const r = el.getBoundingClientRect()
          return { esq: r.left, dir: r.right, topo: r.top, base: r.bottom }
        }
        const sair = Array.from(folha.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Sair')!
        const perfil = Array.from(folha.querySelectorAll('a')).find((a) => a.textContent?.includes('Ver meu perfil'))!
        const grade = folha.querySelector<HTMLElement>('[data-sheet-scroll]')!
        return {
          larguraDaTela: window.innerWidth,
          tela: { topo: tela.top, base: tela.bottom },
          folha: { topo: caixaFolha.top, base: caixaFolha.bottom },
          pilulaTopo: pilula.top,
          sair: box(sair),
          perfil: box(perfil),
          grade: { conteudo: grade.scrollHeight, caixa: grade.clientHeight },
          folhaRola: folha.scrollHeight - folha.clientHeight,
        }
      })
      const onde = `@ ${width}x${ALTURA_CELULAR_BAIXO}: ${JSON.stringify(m)}`
      for (const k of ['sair', 'perfil'] as const) {
        expect(m[k].esq, `${k} sai pela esquerda ${onde}`).toBeGreaterThanOrEqual(0)
        expect(m[k].dir, `${k} sai pela direita ${onde}`).toBeLessThanOrEqual(m.larguraDaTela)
        expect(m[k].topo, `${k} acima do quadro ${onde}`).toBeGreaterThanOrEqual(m.tela.topo)
        expect(m[k].base, `${k} abaixo do quadro ${onde}`).toBeLessThanOrEqual(m.tela.base)
      }
      expect(m.sair.esq, `Sair encosta no perfil ${onde}`).toBeGreaterThanOrEqual(m.perfil.dir)
      expect(m.folha.topo, `folha sai pelo topo ${onde}`).toBeGreaterThanOrEqual(m.tela.topo)
      expect(m.folha.base, `folha cobre a pílula ${onde}`).toBeLessThanOrEqual(m.pilulaTopo + 1)
      // Seis atalhos cabem inteiros em 568px (ao contrário dos 10 do admin): a grade não precisa rolar,
      // mas, se rolar, é ela, nunca a folha inteira (o cabeçalho com o Sair não pode sair da tela).
      expect(m.grade.conteudo, `a grade perdeu conteúdo ${onde}`).toBeGreaterThanOrEqual(m.grade.caixa)
      expect(m.folhaRola, `a folha inteira rola ${onde}`).toBeLessThanOrEqual(1)
    })

    test('Mais do aluno: nenhum ancestral do Ajuda prende elementos fixos', async ({ page }) => {
      await page.waitForTimeout(ESPERA_DA_ANIMACAO_MS)
      const r = await page.evaluate(() => {
        const bloco = document.querySelector('[data-rig="aluno-mais"]')!
        const tela = bloco.querySelector('[data-rig-tela]')!
        const ajuda = Array.from(bloco.querySelectorAll('[role="dialog"] button')).find(
          (b) => b.textContent?.trim() === 'Ajuda',
        )
        if (!ajuda) return { achouAjuda: false, chegouNoQuadro: false, presos: [] as string[], niveis: 0 }
        const presos: string[] = []
        let niveis = 0
        let el: Element | null = ajuda.parentElement
        for (; el && el !== tela; el = el.parentElement) {
          niveis += 1
          const e = getComputedStyle(el)
          const nome = `<${el.tagName.toLowerCase()} ${(el.getAttribute('class') ?? '').split(/\s+/).slice(0, 3).join('.')}>`
          if (e.transform !== 'none') presos.push(`${nome} transform: ${e.transform}`)
          if (e.filter !== 'none') presos.push(`${nome} filter: ${e.filter}`)
          if (e.backdropFilter && e.backdropFilter !== 'none') presos.push(`${nome} backdrop-filter: ${e.backdropFilter}`)
          if (/paint|layout|strict|content/.test(e.contain)) presos.push(`${nome} contain: ${e.contain}`)
          if (/transform|filter|perspective/.test(e.willChange)) presos.push(`${nome} will-change: ${e.willChange}`)
        }
        return { achouAjuda: true, chegouNoQuadro: el === tela, presos, niveis }
      })
      expect(r.achouAjuda, 'botão Ajuda na folha da bancada').toBe(true)
      expect(r.chegouNoQuadro, 'a subida chegou ao quadro da bancada').toBe(true)
      expect(r.niveis, 'ancestrais medidos').toBeGreaterThanOrEqual(2)
      expect(r.presos, `ancestral do Ajuda prende elementos fixos @ ${width}px:\n${r.presos.join('\n')}`).toEqual([])
    })

    test('config-lista: linhas de 44px+, rótulo e dica em até 2 linhas, nada cortado', async ({ page }) => {
      const alvos = await page.$$eval('[data-rig="config-lista"] a', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { texto: (el.textContent ?? '').slice(0, 30), altura: r.height, cortado: el.scrollWidth > el.clientWidth + 1 }
        }),
      )
      expect(alvos.length, 'linhas encontradas (6 seções + 5 avisos)').toBe(11)
      for (const a of alvos) {
        expect(a.altura, `"${a.texto}" tem ${a.altura}px de altura em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(a.cortado, `"${a.texto}" passa da caixa em ${width}px`).toBe(false)
      }
      const linhas = await linhasDeTexto(page, '[data-rig="config-lista"] a span span')
      expect(linhas.length).toBeGreaterThan(0)
      linhas.forEach((n, i) => expect(n, `texto #${i} ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2))
    })

    test('perfil-lista: linhas de 44px+, texto em até 2 linhas, valor à direita não corta nem empilha', async ({ page }) => {
      const alvos = await page.$$eval('[data-rig="perfil-lista"] a', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          const valor = el.querySelector('[data-valor]') as HTMLElement | null
          return {
            texto: (el.textContent ?? '').slice(0, 30),
            altura: r.height,
            cortado: el.scrollWidth > el.clientWidth + 1,
            valorAltura: valor ? valor.getBoundingClientRect().height : 0,
          }
        }),
      )
      expect(alvos.length, 'linhas encontradas (todas as seções)').toBe(15)
      for (const a of alvos) {
        expect(a.altura, `"${a.texto}" tem ${a.altura}px de altura em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(a.cortado, `"${a.texto}" passa da caixa em ${width}px`).toBe(false)
        // valor de ~12px de fonte: mais de 2 linhas (~32px) é a palavra-por-linha
        expect(a.valorAltura, `valor de "${a.texto}" empilhou em ${width}px`).toBeLessThanOrEqual(34)
      }
      const linhas = await linhasDeTexto(page, '[data-rig="perfil-lista"] a span span')
      expect(linhas.length).toBeGreaterThan(0)
      linhas.forEach((n, i) => expect(n, `texto #${i} ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2))
    })

    test('torneio-abas: três abas de 44px+, rótulo em uma linha, nada cortado', async ({ page }) => {
      const alvos = await page.$$eval('[data-rig="torneio-abas"] nav a', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { texto: el.textContent ?? '', altura: r.height, cortado: el.scrollWidth > el.clientWidth + 1 }
        }),
      )
      expect(alvos.length, 'abas encontradas').toBe(3)
      for (const a of alvos) {
        expect(a.altura, `"${a.texto}" tem ${a.altura}px em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(a.cortado, `"${a.texto}" passa da caixa em ${width}px`).toBe(false)
      }
      // Linhas do TEXTO (Range), não da caixa: o `min-h-[44px]` da aba faz height/line-height dar 2.
      const linhas = await page.$$eval('[data-rig="torneio-abas"] nav a', (els) =>
        els.map((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size
        }),
      )
      linhas.forEach((n, i) => expect(n, `aba #${i} ocupa ${n} linhas em ${width}px`).toBe(1))
    })

    test('agendar-hub: linhas de 44px+, texto em até 2 linhas, nada cortado', async ({ page }) => {
      const alvos = await page.$$eval('[data-rig="agendar-hub"] section a, [data-rig="agendar-hub"] section button', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { texto: (el.textContent ?? '').slice(0, 30), altura: r.height, cortado: el.scrollWidth > el.clientWidth + 1 }
        }),
      )
      expect(alvos.length, 'linhas do painel (Aula, Day use, Torneio)').toBe(3)
      for (const a of alvos) {
        expect(a.altura, `"${a.texto}" tem ${a.altura}px em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(a.cortado, `"${a.texto}" passa da caixa em ${width}px`).toBe(false)
      }
      const linhas = await linhasDeTexto(page, '[data-rig="agendar-hub"] section a span span, [data-rig="agendar-hub"] section button span span')
      expect(linhas.length).toBeGreaterThan(0)
      linhas.forEach((n, i) => expect(n, `texto #${i} ocupa ${n} linhas em ${width}px`).toBeLessThanOrEqual(2))
    })

    test('agenda-abas: três vistas lado a lado, uma linha cada, nada cortado', async ({ page }) => {
      const abas = await page.$$eval('[data-rig="agenda-abas"] [role="tab"]', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(el)
          const tops = new Set(Array.from(range.getClientRects()).map((c) => Math.round(c.top)))
          return { texto: el.textContent ?? '', direita: r.right, linhas: tops.size, cortado: el.scrollWidth > el.clientWidth + 1 }
        }),
      )
      expect(abas.length).toBe(3)
      for (const a of abas) {
        expect(a.linhas, `"${a.texto}" quebrou em ${width}px`).toBe(1)
        expect(a.cortado, `"${a.texto}" cortada em ${width}px`).toBe(false)
        expect(a.direita, `"${a.texto}" passa da tela em ${width}px`).toBeLessThanOrEqual(width)
      }
    })

    test('parceiros-abas: abas de 44px em uma linha e check-ins sem aluno sem corte', async ({ page }) => {
      const abas = await page.$$eval('[data-rig="parceiros-abas"] nav a', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(el)
          const tops = new Set(Array.from(range.getClientRects()).map((c) => Math.round(c.top)))
          return { texto: el.textContent ?? '', altura: r.height, direita: r.right, linhas: tops.size }
        }),
      )
      expect(abas.length).toBe(2)
      for (const a of abas) {
        expect(a.altura, `"${a.texto}" menor que 44px em ${width}px`).toBeGreaterThanOrEqual(44)
        expect(a.linhas, `"${a.texto}" quebrou em ${width}px`).toBe(1)
        expect(a.direita, `"${a.texto}" passa da tela em ${width}px`).toBeLessThanOrEqual(width)
      }
      const cartoes = await page.$$eval('[data-rig="parceiros-abas"] .border.rounded-lg', (els) =>
        els.map((el) => ({ direita: el.getBoundingClientRect().right, cortado: el.scrollWidth > el.clientWidth + 1 })),
      )
      expect(cartoes.length).toBe(2)
      for (const c of cartoes) {
        expect(c.direita, `cartão passa da tela em ${width}px`).toBeLessThanOrEqual(width)
        expect(c.cortado, `cartão cortado em ${width}px`).toBe(false)
      }
    })

    test('agenda-passados: linhas de 56px+, nada cortado, desfecho visível', async ({ page }) => {
      const linhas = await page.$$eval('[data-rig="agenda-passados"] li > div, [data-rig="agenda-passados"] li > a > div', (els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { altura: r.height, direita: r.right, cortado: el.scrollWidth > el.clientWidth + 1 }
        }),
      )
      expect(linhas.length).toBe(3)
      for (const l of linhas) {
        expect(l.altura).toBeGreaterThanOrEqual(56)
        expect(l.cortado, `linha cortada em ${width}px`).toBe(false)
        expect(l.direita).toBeLessThanOrEqual(width)
      }
    })

    test('liga-medalhas: medalhas tocáveis (44px+), barras de progresso e nada cortado', async ({ page }) => {
      const botoes = await page.$$eval('[data-rig="liga-medalhas"] ul button', (els) =>
        els.map((el) => ({ nome: el.getAttribute('aria-label') ?? '', altura: el.getBoundingClientRect().height })),
      )
      // Famílias no maior nível (Presença 3/4, Sequência 2/4, Casa 2/3) + Campeão e Madrugador.
      expect(botoes.length).toBe(5)
      for (const b of botoes) expect(b.altura, `"${b.nome}" tem ${b.altura}px em ${width}px`).toBeGreaterThanOrEqual(44)
      const barras = await page.$$('[data-rig="liga-medalhas"] [role="progressbar"]')
      expect(barras.length).toBe(3)
    })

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

// O menu lateral só existe de `md` para cima, então não entra no laço de larguras de celular.
// 1280x720 é o notebook comum: alto o bastante para o menu do dono (14 itens) NÃO caber, o que
// força a lista do meio a rolar e põe o rodapé (Sair) à prova.
test.describe('admin no computador (1280x720)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('arenahub_cookie_notice_dismissed_v1', '1'))
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(BANCADA)
    await page.waitForLoadState('networkidle')
  })

  const sair = (page: import('@playwright/test').Page) =>
    page.locator('[data-rig="admin-menu-lateral"] aside').getByRole('button', { name: 'Sair' })

  test('o menu lateral existe e o Sair aparece sem rolar a página', async ({ page }) => {
    await expect(page.locator('[data-rig="admin-menu-lateral"] aside')).toHaveCount(1)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    const caixa = (await sair(page).boundingBox())!
    expect(caixa, 'botão Sair do menu lateral').not.toBeNull()
    expect(caixa.y, 'Sair acima da tela').toBeGreaterThanOrEqual(0)
    expect(caixa.y + caixa.height, 'Sair abaixo da tela').toBeLessThanOrEqual(720)
  })

  // A prova do `sticky top-0 h-screen`: a página rola 1500px DENTRO do bloco do menu e o rodapé
  // continua no lugar. Sem o `sticky` o menu subiria junto e o Sair ficaria 1500px acima.
  test('depois de rolar a página o Sair continua à vista e o menu fica preso ao topo', async ({ page }) => {
    const topoDoBloco = await page.evaluate(
      () => document.querySelector('[data-rig="admin-menu-lateral"]')!.getBoundingClientRect().top + window.scrollY,
    )
    await page.evaluate((y) => window.scrollTo(0, y), topoDoBloco + 1500)
    expect(await page.evaluate(() => window.scrollY), 'a página rolou de verdade').toBeGreaterThan(1400)

    const menu = (await page.locator('[data-rig="admin-menu-lateral"] aside').boundingBox())!
    expect(Math.abs(menu.y), `o menu devia estar colado no topo (y=${menu.y})`).toBeLessThanOrEqual(1)
    const caixa = (await sair(page).boundingBox())!
    expect(caixa.y, 'Sair acima da tela').toBeGreaterThanOrEqual(0)
    expect(caixa.y + caixa.height, 'Sair abaixo da tela').toBeLessThanOrEqual(720)
  })

  test('a lista do meio rola quando não cabe', async ({ page }) => {
    const nav = await page.locator('[data-rig="admin-menu-lateral"] aside nav').evaluate((el) => ({
      conteudo: el.scrollHeight,
      caixa: el.clientHeight,
      overflowY: getComputedStyle(el).overflowY,
    }))
    expect(nav.conteudo, `a lista (${nav.conteudo}px) devia passar da caixa (${nav.caixa}px) a 720px de altura`).toBeGreaterThan(nav.caixa)
    expect(nav.overflowY).toBe('auto')
  })
})

// O app do aluno não tem layout `md`: em tela larga a pílula não pode esticar pela janela inteira.
test.describe('aluno no computador (1280x720)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto(BANCADA)
  })

  test('a pílula do aluno não passa de 448px e fica centrada', async ({ page }) => {
    const m = await page.evaluate(() => {
      const tela = document.querySelector('[data-rig="aluno-barra"] [data-rig-tela]')!.getBoundingClientRect()
      const nav = document.querySelector('[data-rig="aluno-barra"] nav')!.getBoundingClientRect()
      return { largura: nav.width, esq: nav.left - tela.left, dir: tela.right - nav.right }
    })
    expect(m.largura, JSON.stringify(m)).toBeLessThanOrEqual(448)
    expect(Math.abs(m.esq - m.dir), JSON.stringify(m)).toBeLessThanOrEqual(1)
  })
})
