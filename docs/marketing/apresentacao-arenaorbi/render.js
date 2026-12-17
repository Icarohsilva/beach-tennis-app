// Gera post-apresentacao-1080x1350.png a partir de imagem.html.
// Uso: CHROMIUM_PATH=/opt/pw-browsers/chromium node docs/marketing/apresentacao-arenaorbi/render.js
const path = require('path')
const { chromium } = require('playwright')

;(async () => {
  const dir = __dirname
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1200, height: 1450 }, deviceScaleFactor: 1 })
  await page.goto('file://' + path.join(dir, 'imagem.html'), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await (await page.$('#post')).screenshot({ path: path.join(dir, 'post-apresentacao-1080x1350.png') })
  await browser.close()
  console.log('ok')
})()
