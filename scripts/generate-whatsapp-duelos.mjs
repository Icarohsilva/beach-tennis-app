// Gera a imagem 1080x1350 (4:5) para divulgar os Duelos no WhatsApp/Instagram.
// Uso: node scripts/generate-whatsapp-duelos.mjs <quadro-da-quadra.png> <saida.png>
// O quadro é um still 1080x1920 do vídeo docs/marketing/reels/duelos-video (t=0.3, sem texto).
import sharp from 'sharp'

const [src, out] = process.argv.slice(2)
if (!src || !out) throw new Error('uso: <quadro.png> <saida.png>')
const W = 1080, H = 1350
// A quadra ocupa só a faixa de baixo; o texto vive no painel marinho de cima.
const COURT_H = 700
const court = await sharp({ create: { width: W, height: H, channels: 3, background: '#0b1b33' } })
  .composite([{ input: await sharp(src).extract({ left: 0, top: 790, width: W, height: COURT_H }).toBuffer(), left: 0, top: H - COURT_H }])
  .png().toBuffer()
const dome = await sharp('public/brand/arenaorbi-dome.png').resize({ width: 120 }).toBuffer()
const bullets = ['Simples, dupla ou mista', 'Chame por WhatsApp ou busque pelo nome', 'Sem arena? Crie sua conta e jogue', 'Ranking próprio e temporada a cada 3 meses']
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1b33" stop-opacity="0.96"/><stop offset="0.5" stop-color="#0b1b33" stop-opacity="0.9"/><stop offset="1" stop-color="#0b1b33" stop-opacity="0"/></linearGradient>
    <linearGradient id="b2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#0b1b33" stop-opacity="0"/><stop offset="1" stop-color="#0b1b33" stop-opacity="1"/></linearGradient>
    <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1b33" stop-opacity="0"/><stop offset="1" stop-color="#0b1b33" stop-opacity="0.95"/></linearGradient>
  </defs>
  <rect y="560" width="${W}" height="140" fill="url(#b2)"/>
  <rect y="1090" width="${W}" height="260" fill="url(#b)"/>
  <text x="72" y="190" font-family="Inter" font-weight="800" font-size="150" fill="#F3EDE2">Duelos</text>
  <text x="76" y="262" font-family="Inter" font-weight="700" font-size="56" fill="#D9B98C">Bora duelar?</text>
  ${bullets.map((b, i) => `<text x="108" y="${390 + i * 72}" font-family="Inter" font-weight="600" font-size="37" fill="#F3EDE2"><tspan fill="#D9B98C" x="72">●</tspan><tspan x="118">${b}</tspan></text>`).join('\n  ')}
  <text x="190" y="1272" font-family="Inter" font-weight="800" font-size="64" fill="#F3EDE2">Arena<tspan fill="#D9B98C">Orbi</tspan></text>
</svg>`)
await sharp(court).composite([{ input: svg }, { input: dome, left: 60, top: 1196 }]).png({ compressionLevel: 9 }).toFile(out)
