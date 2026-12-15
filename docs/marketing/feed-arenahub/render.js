// Gera as imagens da publicação a partir de imagem.html.
// Uso: CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/marketing/feed-arenahub/render.js
const path = require('path')
const { chromium } = require('playwright')

;(async () => {
  const dir = __dirname
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: 1 })
  await page.goto('file://' + path.join(dir, 'imagem.html'), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  for (const [id, file] of [['quadrado', 'post-quadrado-1080x1080.png'], ['horizontal', 'post-horizontal-1200x630.png']]) {
    await (await page.$('#' + id)).screenshot({ path: path.join(dir, file) })
    console.log('ok', file)
  }
  await browser.close()
})()
