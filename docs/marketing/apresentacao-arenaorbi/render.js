// Gera as imagens do post (feed 4:5) e do Stories a partir de imagem.html.
// Uso: CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/marketing/apresentacao-arenaorbi/render.js
const path = require('path')
const { chromium } = require('playwright')

;(async () => {
  const dir = __dirname
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1200, height: 2000 }, deviceScaleFactor: 1 })
  await page.goto('file://' + path.join(dir, 'imagem.html'), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  for (const [id, file] of [['post', 'post-apresentacao-1080x1350.png'], ['stories', 'stories-apresentacao-1080x1920.png']]) {
    await (await page.$('#' + id)).screenshot({ path: path.join(dir, file) })
    console.log('ok', file)
  }
  await browser.close()
})()
