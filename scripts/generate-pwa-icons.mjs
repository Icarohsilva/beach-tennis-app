// scripts/generate-pwa-icons.mjs
// Gera os ícones do manifest (public/icons/icon-192x192.png e icon-512x512.png) com FUNDO LISO.
//
// Por que liso: no Android instalado o sistema pinta a "abertura do sistema" (o ícone sobre o
// background_color do manifest) antes do app desenhar qualquer coisa, e o app não consegue
// removê-la nem animá-la. O ícone antigo tinha um degradê radial (bordas ~#0c1c36, centro
// ~#152e55), então aparecia ali como um quadrado mais claro sobre o azul-marinho. Com o fundo
// igual ao background_color (#0b1b33), só a cúpula fica visível.
//
// A cúpula é a mesma arte da animação de abertura (public/brand/arenaorbi-dome.png, branca
// em cinza+alfa, 1200x500), pintada de areia clara (#F3EDE2, a cor do "Arena" do Logo) e
// posicionada onde estava no ícone anterior (caixa 317x132 em x=98, y=190 de um quadrado de
// 512): os cantos da cúpula ficam a ~170 px do centro, dentro da zona segura de ícone
// maskable (círculo de raio ~205 px), então o mesmo arquivo serve para "any" e "maskable".
//
// Rode com:  node scripts/generate-pwa-icons.mjs
//
// NÃO substitui scripts/generate-icons.mjs, que continua sendo o gerador dos outros ícones
// (favicon, app/icon.png, apple-icon) e está desatualizado em relação a estes dois.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const NAVY = '#0b1b33' // igual a background_color / theme_color do manifest
const SAND = '#F3EDE2'
const SIZE = 512
const DOME = { left: 98, top: 190, width: 317, height: 132 }

const mask = await sharp(join(root, 'public/brand/arenaorbi-dome.png'))
  .resize(DOME.width, DOME.height, { fit: 'fill', kernel: 'lanczos3' })
  .ensureAlpha()
  .toBuffer()

// retângulo de areia recortado pela cúpula (dest-in mantém a cor e usa o alfa da máscara)
const dome = await sharp({
  create: { width: DOME.width, height: DOME.height, channels: 4, background: SAND },
})
  .composite([{ input: mask, blend: 'dest-in' }])
  .png()
  .toBuffer()

const base = await sharp({
  create: { width: SIZE, height: SIZE, channels: 4, background: NAVY },
})
  .composite([{ input: dome, left: DOME.left, top: DOME.top }])
  .flatten({ background: NAVY }) // sem transparência: o fundo é o próprio background_color
  .png({ compressionLevel: 9 })
  .toBuffer()

await sharp(base).toFile(join(root, 'public/icons/icon-512x512.png'))
await sharp(base)
  .resize(192, 192, { kernel: 'lanczos3' })
  .png({ compressionLevel: 9 })
  .toFile(join(root, 'public/icons/icon-192x192.png'))

console.log('ok: public/icons/icon-512x512.png e icon-192x192.png')
