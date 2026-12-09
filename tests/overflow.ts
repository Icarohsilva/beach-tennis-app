// tests/overflow.ts
// A medição compartilhada pelas duas specs de responsividade.
//
// A asserção é sempre a mesma: nada pode ser mais largo que o espaço que tem.
// É ela que pega o sintoma relatado pela academia — "uma coisa em cima da outra,
// texto em cima do outro" é o que se vê quando um filho estoura o pai e o layout
// se reorganiza por cima de si mesmo.
import { expect, type Page } from '@playwright/test'

/** Larguras CSS reais: iPhone SE (320), iPhone 11 (375), iPhone 11 Pro Max (414). */
export const LARGURAS = [320, 375, 414] as const

/** Altura só para o viewport ter forma; nenhuma asserção depende dela. */
const ALTURA = 900

export async function emLargura(page: Page, width: number) {
  await page.setViewportSize({ width, height: ALTURA })
  // O layout pode mudar depois da hidratação (componentes 'use client').
  await page.waitForLoadState('networkidle')
}

/**
 * O conteúdo da página não passa da largura da tela.
 *
 * Medido no `body`, não no `documentElement`: `html` tem `overflow-x: clip`
 * (globals.css) como rede de segurança em produção, e isso zera o scrollWidth do
 * elemento raiz — medir lá daria um teste que nunca falha. O body não é cortado,
 * então continua acusando conteúdo largo demais.
 */
export async function esperarSemRolagemHorizontal(page: Page, width: number) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }))

  expect(
    scrollWidth,
    `o conteúdo passa ${scrollWidth - innerWidth}px da tela em ${width}px`,
  ).toBeLessThanOrEqual(innerWidth)
}

/**
 * Quantas linhas cada elemento casado por `seletor` ocupa.
 *
 * Complementa a medição de estouro, que sozinha tem um ponto cego importante: um
 * rótulo dentro de uma caixa estreita demais e com quebra permitida NÃO estoura —
 * ele viborneia em 4-5 linhas. Geometricamente está tudo certo; na tela é o
 * amontoado que a academia descreveu como "texto em cima do outro". Contar linhas
 * é o que transforma "apertado" em asserção.
 */
export async function linhasDeTexto(page: Page, seletor: string): Promise<number[]> {
  return page.evaluate((seletor) => {
    return Array.from(document.querySelectorAll(seletor)).map((el) => {
      const estilo = getComputedStyle(el)
      const lineHeight = Number.parseFloat(estilo.lineHeight)
      // `line-height: normal` não vira número: aproxima por 1.2× o font-size, que é
      // o padrão da maioria dos navegadores.
      const altura = Number.isNaN(lineHeight)
        ? Number.parseFloat(estilo.fontSize) * 1.2
        : lineHeight
      return Math.round((el as HTMLElement).getBoundingClientRect().height / altura)
    })
  }, seletor)
}

/**
 * Nenhum elemento estoura o pai SEM ser contido.
 *
 * O critério é `overflow-x: visible` + conteúdo mais largo que a caixa. Esse é o
 * caso que produz o sintoma relatado: o conteúdo é pintado FORA do elemento, por
 * cima do vizinho. Quem tem overflow-x diferente de `visible` está resolvido por
 * construção — o conteúdo é cortado ou rola, não invade ninguém.
 *
 * Sem esse recorte a medição vira ruído puro, por dois motivos:
 *
 * - `truncate` (do Tailwind) é `overflow:hidden` + `text-overflow:ellipsis`, e um
 *   elemento truncando SEMPRE tem scrollWidth > clientWidth. É o mecanismo das
 *   reticências funcionando, não um defeito.
 * - Faixas de rolagem horizontal (agenda da semana, bracket) são mais largas que a
 *   tela de propósito; a subárvore delas também não é medida, porque lá dentro
 *   passar da viewport é o comportamento desejado.
 *
 * `tolerancia` absorve o arredondamento sub-pixel do layout.
 */
export async function elementosQueEstouram(
  page: Page,
  raiz: string,
  tolerancia = 1,
): Promise<string[]> {
  return page.evaluate(
    ({ raiz, tolerancia }) => {
      const root = document.querySelector(raiz)
      if (!root) return [`seletor não encontrado: ${raiz}`]

      const culpados: string[] = []

      const descrever = (el: Element) => {
        const cls = (el.getAttribute('class') ?? '').split(/\s+/).slice(0, 4).join('.')
        const texto = (el.textContent ?? '').trim().slice(0, 40)
        return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}> "${texto}"`
      }

      const visitar = (el: Element) => {
        const estilo = getComputedStyle(el)
        if (estilo.display === 'none' || estilo.visibility === 'hidden') return

        const rola = estilo.overflowX === 'auto' || estilo.overflowX === 'scroll'
        const contido = estilo.overflowX !== 'visible'

        if (!contido && el.scrollWidth > el.clientWidth + tolerancia) {
          culpados.push(`${descrever(el)} — ${el.scrollWidth}px em ${el.clientWidth}px`)
        }

        if (rola) return
        for (const filho of Array.from(el.children)) visitar(filho)
      }

      visitar(root)
      return culpados
    },
    { raiz, tolerancia },
  )
}

/**
 * Elementos cujo conteúdo é MAIOR que a caixa e some dentro dela.
 *
 * É o ponto cego de `elementosQueEstouram`, que só olha quem tem `overflow-x: visible`:
 * uma caixa com `overflow-hidden` (o cartão da Retrospectiva, a moldura 9:16 do dono)
 * "resolve" o excesso cortando-o, e a medição de estouro passa em silêncio enquanto a
 * manchete ou a última estatística desaparece. Aqui o critério é o oposto: para cada
 * elemento casado por `seletor`, `scrollHeight`/`scrollWidth` não podem passar de
 * `clientHeight`/`clientWidth`.
 *
 * `scrollHeight` inclui o respiro interno do fim da caixa, então num cartão com
 * `padding-bottom` reservado (o deck guarda 6rem para o botão de compartilhar) a asserção
 * também falha quando o conteúdo invade essa faixa, que é o que o leitor perderia.
 *
 * Devolve `total` além dos culpados: um seletor que não casa nada passaria no teste sem
 * medir nada, então quem chama confere o total.
 */
export async function conteudoCortado(
  page: Page,
  seletor: string,
  tolerancia = 1,
): Promise<{ total: number; cortados: string[] }> {
  return page.evaluate(
    ({ seletor, tolerancia }) => {
      const elementos = Array.from(document.querySelectorAll(seletor))
      const cortados: string[] = []
      for (const el of elementos) {
        const sobraAltura = el.scrollHeight - el.clientHeight
        const sobraLargura = el.scrollWidth - el.clientWidth
        if (sobraAltura <= tolerancia && sobraLargura <= tolerancia) continue
        const rotulo = el.getAttribute('aria-label') ?? el.tagName.toLowerCase()
        cortados.push(
          `<${el.tagName.toLowerCase()} "${rotulo}"> — conteúdo ${el.scrollWidth}x${el.scrollHeight}px em caixa de ${el.clientWidth}x${el.clientHeight}px`,
        )
      }
      return { total: elementos.length, cortados }
    },
    { seletor, tolerancia },
  )
}

/**
 * O texto de um cartão não desce para dentro da faixa reservada no rodapé.
 *
 * `conteudoCortado` já pega isso por tabela (o `scrollHeight` inclui o `padding-bottom`
 * reservado), mas só diz "passou" ou "não passou". Esta mede o texto mais baixo de cada
 * caixa casada por `seletor` (o fim da última linha, por `Range`, e não a caixa do bloco, que
 * leva respiro) contra `fundo da caixa - reservaPx`. Assim a falha traz o número: quantos px
 * o texto invade a faixa do botão de Compartilhar, que é o que o leitor veria encostado.
 *
 * Devolve `total` (caixas) e `medidos` (trechos de texto vistos), porque um seletor que não casa
 * nada, ou uma caixa sem texto, passaria sem medir nada.
 */
export async function invasaoDaFaixaReservada(
  page: Page,
  seletor: string,
  reservaPx: number,
  tolerancia = 1,
): Promise<{ total: number; medidos: number; invadidos: string[] }> {
  return page.evaluate(
    ({ seletor, reservaPx, tolerancia }) => {
      const caixas = Array.from(document.querySelectorAll(seletor))
      const invadidos: string[] = []
      let medidos = 0
      for (const caixa of caixas) {
        const limite = caixa.getBoundingClientRect().bottom - reservaPx
        let maisBaixo = -Infinity
        const noTexto = document.createTreeWalker(caixa, NodeFilter.SHOW_TEXT)
        for (let no = noTexto.nextNode(); no; no = noTexto.nextNode()) {
          if (!no.textContent?.trim()) continue
          const faixa = document.createRange()
          faixa.selectNodeContents(no)
          const fim = faixa.getBoundingClientRect().bottom
          medidos += 1
          if (fim > maisBaixo) maisBaixo = fim
        }
        const invasao = maisBaixo - limite
        if (invasao <= tolerancia) continue
        const rotulo = caixa.getAttribute('aria-label') ?? caixa.tagName.toLowerCase()
        invadidos.push(
          `<${caixa.tagName.toLowerCase()} "${rotulo}"> — o texto desce até y=${Math.round(maisBaixo)}px e a faixa reservada começa em y=${Math.round(limite)}px (invade ${Math.round(invasao)}px)`,
        )
      }
      return { total: caixas.length, medidos, invadidos }
    },
    { seletor, reservaPx, tolerancia },
  )
}
