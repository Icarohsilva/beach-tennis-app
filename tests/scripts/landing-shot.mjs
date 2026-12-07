// tests/scripts/landing-shot.mjs
//
// Bancada de medida da landing. Mede estouro horizontal e tira os screenshots
// de 320/375/414/1440.
//
// Por que medir e não olhar: `html` e `body` têm `overflow-x: clip`
// (app/globals.css, defeito 4 do CLAUDE.md), então um elemento mais largo que a
// tela NÃO produz barra de rolagem — ele some pela direita em silêncio, e o
// screenshot fica bonito. Foi assim que a fileira de "Ações" do CoverImageCard
// vazou inteira para fora da viewport sem ninguém ver. A medida é
// `getBoundingClientRect().right > innerWidth`, que enxerga o que o clip esconde.
//
// Uso:
//   node tests/scripts/landing-shot.mjs                 # http://localhost:3000
//   node tests/scripts/landing-shot.mjs --url=<url>
//   node tests/scripts/landing-shot.mjs --tag=antes     # prefixo do arquivo
//
// Sai com código 1 e lista os culpados se algo estourar.
import { chromium } from 'playwright'
import { mkdirSync, existsSync, readdirSync } from 'node:fs'

/**
 * Chromium pré-instalado na imagem, mesmo problema e mesma saída de
 * `chromiumLocal()` em playwright.config.ts: o número do build está atrelado à
 * versão do Playwright, então quando o pacote sobe ele procura um build que não
 * está lá e manda rodar `playwright install`, que neste ambiente não é o
 * caminho. Apontar direto para o binário existente desacopla os dois.
 *
 * Esta cópia procura `chrome-linux64` ALÉM de `chrome-linux`: a imagem atual usa
 * o primeiro nome, e o resolvedor do playwright.config.ts só conhece o segundo —
 * por isso ele não acha nada aqui. Onde não houver nenhum, cai no resolvedor
 * normal do Playwright (dev local, CI com browsers próprios).
 */
function chromiumLocal() {
  const raiz = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers'
  if (!existsSync(raiz)) return undefined
  return readdirSync(raiz)
    .filter((d) => d.startsWith('chromium-'))
    .sort((a, b) => Number(b.split('-')[1] ?? 0) - Number(a.split('-')[1] ?? 0))
    .flatMap((d) => [`${raiz}/${d}/chrome-linux64/chrome`, `${raiz}/${d}/chrome-linux/chrome`])
    .find((p) => existsSync(p))
}

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : fallback
}

const URL = arg('url', 'http://localhost:3000')
const TAG = arg('tag', 'landing')
const OUT = 'tests/.artifacts'
const WIDTHS = [320, 375, 414, 1440]

// Tolerância de 1px: zoom fracionário do próprio Chromium produz .5px de sobra
// em borda, o que não é defeito de layout.
const SLACK = 1

mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({
  args: ['--no-sandbox'],
  executablePath: chromiumLocal(),
})
let falhou = false

for (const width of WIDTHS) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
  })
  await page.goto(URL, { waitUntil: 'networkidle' })

  // Rola a página inteira: tudo que está dentro de um Reveal só entra no layout
  // depois de o IntersectionObserver disparar, e medir antes disso mediria uma
  // página que ninguém vê.
  await page.evaluate(async () => {
    const passo = window.innerHeight * 0.8
    for (let y = 0; y < document.body.scrollHeight; y += passo) {
      window.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 60))
    }
    window.scrollTo(0, 0)
    await new Promise((r) => setTimeout(r, 300))
  })

  const culpados = await page.evaluate((slack) => {
    const achados = []
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const estouro = r.right - window.innerWidth
      if (estouro <= slack) continue
      // Um filho que estoura dentro de um pai que rola de propósito
      // (carrossel, tabela com overflow-x) não é defeito.
      let pai = el.parentElement
      let contido = false
      while (pai && pai !== document.body) {
        const ov = getComputedStyle(pai).overflowX
        if (ov === 'auto' || ov === 'scroll') { contido = true; break }
        pai = pai.parentElement
      }
      if (contido) continue
      achados.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className?.baseVal ?? el.className ?? '').toString().slice(0, 70),
        estouro: Math.round(estouro),
        texto: (el.textContent || '').trim().slice(0, 40),
      })
    }
    return achados
  }, SLACK)

  await page.screenshot({ path: `${OUT}/${TAG}-${width}px.png`, fullPage: true })

  if (culpados.length) {
    falhou = true
    console.log(`\n✗ ${width}px — ${culpados.length} elemento(s) estourando:`)
    for (const c of culpados.slice(0, 12)) {
      console.log(`   +${c.estouro}px  <${c.tag} class="${c.cls}">  ${JSON.stringify(c.texto)}`)
    }
    if (culpados.length > 12) console.log(`   … e mais ${culpados.length - 12}`)
  } else {
    console.log(`✓ ${width}px — nada estoura`)
  }
  await page.close()
}

await browser.close()
console.log(`\nscreenshots: ${OUT}/${TAG}-<largura>px.png`)
process.exit(falhou ? 1 : 0)
