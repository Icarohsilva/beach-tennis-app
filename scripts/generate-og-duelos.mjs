// Gera public/og-duelos.jpg (1200x630): a prévia do link de convite de duelo (/duelo/[token]).
// Uso: node scripts/generate-og-duelos.mjs <quadro-da-quadra.png>
// O quadro é um still 1080x1920 do vídeo docs/marketing/reels/duelos-video (t=0.3, sem texto).
// Sobe o `v` do og-duelos em app/(public)/duelo/[token]/page.tsx ao regerar: as redes guardam
// a prévia pelo endereço da imagem.
import sharp from 'sharp'

const src = process.argv[2]
if (!src) throw new Error('passe o quadro da quadra como argumento')
const W = 1200, H = 630
const court = await sharp(src).resize({ width: W }).extract({ left: 0, top: 1000, width: W, height: H }).toBuffer()
const dome = await sharp('public/brand/arenaorbi-dome.png').resize({ width: 84 }).toBuffer()
const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#0b1b33" stop-opacity="0.96"/><stop offset="0.55" stop-color="#0b1b33" stop-opacity="0.82"/><stop offset="1" stop-color="#0b1b33" stop-opacity="0.15"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <text x="70" y="250" font-family="Inter" font-weight="800" font-size="124" fill="#F3EDE2">Duelos</text>
  <text x="74" y="325" font-family="Inter" font-weight="600" font-size="44" fill="#D9B98C">Você foi desafiado.</text>
  <text x="74" y="385" font-family="Inter" font-weight="500" font-size="34" fill="#F3EDE2" fill-opacity="0.85">Aceite pelo link e marque o jogo.</text>
  <text x="170" y="565" font-family="Inter" font-weight="800" font-size="44" fill="#F3EDE2">Arena<tspan fill="#D9B98C">Orbi</tspan></text>
</svg>`)
await sharp(court).composite([{ input: overlay }, { input: dome, left: 70, top: 520 }]).jpeg({ quality: 82 }).toFile('public/og-duelos.jpg')
