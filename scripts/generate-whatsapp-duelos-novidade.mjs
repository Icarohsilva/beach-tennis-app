// Imagem 1080x1350 (4:5) de lançamento dos Duelos para o WhatsApp: selo "Novidade", manchete,
// a tela REAL do convite (docs/marketing/duelos/tela-convite.png) e os três passos.
// Uso: node scripts/generate-whatsapp-duelos-novidade.mjs <tela-convite.png> <saida.png>
import sharp from 'sharp'

const [shot, out] = process.argv.slice(2)
if (!shot || !out) throw new Error('uso: <tela-convite.png> <saida.png>')
const W = 1080, H = 1350
const PAD = Math.round(16 * 2.4)
const raw = await sharp(shot).metadata()
const cw = raw.width - PAD * 2, ch = raw.height - PAD * 2
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><rect width="${cw}" height="${ch}" rx="34" fill="#fff"/></svg>`)
let screen = await sharp(shot).extract({ left: PAD, top: PAD, width: cw, height: ch }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
const scale = 0.84
const sw = Math.round(cw * scale), sh = Math.round(ch * scale)
screen = await sharp(screen).resize(sw, sh).png().toBuffer()
const left = Math.round((W - sw) / 2), top = 460
const glow = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><filter id="b"><feGaussianBlur stdDeviation="40"/></filter></defs><rect x="${left}" y="${top + 30}" width="${sw}" height="${sh}" rx="34" fill="#D9B98C" opacity="0.28" filter="url(#b)"/></svg>`)
const dome = await sharp('public/brand/arenaorbi-dome.png').resize({ width: 84 }).toBuffer()
const step = (x, n, t) => `<g><circle cx="${x}" cy="1160" r="30" fill="#D9B98C"/><text x="${x}" y="1172" text-anchor="middle" font-family="Inter" font-weight="800" font-size="34" fill="#0b1b33">${n}</text><text x="${x}" y="1230" text-anchor="middle" font-family="Inter" font-weight="600" font-size="32" fill="#F3EDE2">${t}</text></g>`
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><radialGradient id="g" cx="0.5" cy="0.3" r="0.9"><stop offset="0" stop-color="#1c3b6b"/><stop offset="1" stop-color="#0b1b33"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <rect x="${W / 2 - 270}" y="70" width="540" height="56" rx="28" fill="none" stroke="#D9B98C" stroke-width="3"/>
  <text x="${W / 2}" y="108" text-anchor="middle" font-family="Inter" font-weight="800" font-size="26" letter-spacing="5" fill="#D9B98C">NOVIDADE NO ARENAORBI</text>
  <text x="${W / 2}" y="270" text-anchor="middle" font-family="Inter" font-weight="800" font-size="150" fill="#F3EDE2">Duelos</text>
  <text x="${W / 2}" y="350" text-anchor="middle" font-family="Inter" font-weight="700" font-size="46" fill="#F3EDE2">Desafie qualquer jogador pra uma partida.</text>
  <text x="${W / 2}" y="410" text-anchor="middle" font-family="Inter" font-weight="500" font-size="38" fill="#D9B98C">Pelo link do WhatsApp. Não precisa ter arena.</text>
  ${step(220, 1, 'Crie a conta')}${step(540, 2, 'Entre nos Duelos')}${step(860, 3, 'Desafie e jogue')}
  <text x="${W / 2 + 40}" y="1315" text-anchor="middle" font-family="Inter" font-weight="800" font-size="52" fill="#F3EDE2">Arena<tspan fill="#D9B98C">Orbi</tspan></text>
</svg>`)
await sharp(bg).composite([
  { input: glow }, { input: screen, left, top }, { input: dome, left: 326, top: 1268 },
]).png({ compressionLevel: 9 }).toFile(out)
