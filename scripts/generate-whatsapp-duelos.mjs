// Gera a imagem 1080x1350 (4:5) de divulgação dos Duelos: minimalista, com a tela REAL do convite.
// Uso: node scripts/generate-whatsapp-duelos.mjs <captura-da-tela.png> <saida.png>
// A captura é a tela de convite (componentes reais, tema do app) fotografada a 390px de largura
// e escala 2,4 com o Playwright, a partir de uma página temporária em app/dev/.
import sharp from 'sharp'

const [shot, out] = process.argv.slice(2)
if (!shot || !out) throw new Error('uso: <captura.png> <saida.png>')
const W = 1080, H = 1350
// Corta só o cartão (a captura traz 16px de fundo ao redor, a 2,4x) e arredonda os cantos.
const PAD = Math.round(16 * 2.4)
const raw = await sharp(shot).metadata()
const cardW = raw.width - PAD * 2, cardH = raw.height - PAD * 2
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}"><rect width="${cardW}" height="${cardH}" rx="34" fill="#fff"/></svg>`)
const screen = await sharp(shot).extract({ left: PAD, top: PAD, width: cardW, height: cardH }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
const meta = await sharp(screen).metadata()
const dome = await sharp('public/brand/arenaorbi-dome.png').resize({ width: 96 }).toBuffer()
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><radialGradient id="g" cx="0.5" cy="0.35" r="0.8"><stop offset="0" stop-color="#16305a"/><stop offset="1" stop-color="#0b1b33"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <text x="${W / 2}" y="230" text-anchor="middle" font-family="Inter" font-weight="800" font-size="170" fill="#F3EDE2">Duelos</text>
  <text x="${W / 2}" y="310" text-anchor="middle" font-family="Inter" font-weight="500" font-size="46" fill="#D9B98C">Chame quem quiser. Com ou sem arena.</text>
  <text x="${W / 2}" y="1170" text-anchor="middle" font-family="Inter" font-weight="600" font-size="42" fill="#F3EDE2">Aceite pelo link e marque o jogo.</text>
  <text x="${W / 2 + 40}" y="1290" text-anchor="middle" font-family="Inter" font-weight="800" font-size="60" fill="#F3EDE2">Arena<tspan fill="#D9B98C">Orbi</tspan></text>
</svg>`)
await sharp(bg).composite([
  { input: screen, left: Math.round((W - cardW) / 2), top: 410 },
  { input: dome, left: 330, top: 1233 },
]).png({ compressionLevel: 9 }).toFile(out)
