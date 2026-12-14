// Gera pitch-deck-arenaorbi.pdf a partir de deck.html (1920x1080, uma página por slide).
// Uso: node docs/marketing/cob-startups/build-pdf.js [pasta-para-previews-png]
// Precisa do Playwright (já instalado nesta máquina de desenvolvimento).
const path = require('path')
const { chromium } = require('playwright')

;(async () => {
  const dir = __dirname
  const previews = process.argv[2]
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.goto('file://' + path.join(dir, 'deck.html'), { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  if (previews) {
    const slides = await page.$$('.slide')
    for (let i = 0; i < slides.length; i++) {
      await slides[i].screenshot({ path: path.join(previews, `slide-${String(i + 1).padStart(2, '0')}.png`) })
    }
    console.log('previews:', slides.length)
  }

  await page.pdf({
    path: path.join(dir, 'pitch-deck-arenaorbi.pdf'),
    width: '1920px',
    height: '1080px',
    printBackground: true,
    preferCSSPageSize: true,
  })
  await browser.close()
  console.log('pdf ok')
})()
