// scripts/generate-icons.mjs
//
// ATENÇÃO: os ícones do MANIFEST (public/icons/icon-192x192.png e icon-512x512.png) agora
// vêm de scripts/generate-pwa-icons.mjs (fundo liso #0b1b33, cúpula da ArenaOrbi). Este
// script NÃO os reproduz mais: rodá-lo desfaz o fundo liso e traz o degradê de volta, que
// aparece como um quadrado mais claro na abertura do sistema do Android. Use-o só para os
// outros ícones (favicon, app/icon.png, apple-icon) e rode o gerador novo depois.
//
// Gera os ícones do app (favicon, PWA 192/512, Apple touch) a partir da arte de marca
// em public/brand/arenahub-symbol.png (o nome do arquivo é só caminho: é a cúpula, sem
// texto). Rode com:
//   node scripts/generate-icons.mjs
//
// NÃO gera a public/og.png. Este script já desenhou uma OG com "ArenaHub" em laranja,
// e rodá-lo desfaria a imagem do ArenaOrbi; a og.png é composta à parte (ver "Marca
// ArenaOrbi" no CLAUDE.md).
//
// A arte-fonte (arenahub-symbol.png) já vem com transparência real (canto
// alpha=0) e o próprio quadrado arredondado laranja preenchido — diferente da
// versão anterior (glow sobre fundo preto puro, que exigia extrair a silhueta
// via luminância). Por isso aqui só resize + composição direta.
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const BRAND_NAVY = '#0c1220'

const symbol = join(root, 'public/brand/arenahub-symbol.png')

// Gera um ícone quadrado: símbolo com folga (safe-zone para maskable icons),
// achatado sobre o navy da marca (#0c1220) para casar com bg-surface.
async function icon(size, out, { padRatio = 0.14 } = {}) {
  const inner = Math.round(size * (1 - padRatio * 2))
  const fg = await sharp(symbol)
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer()
  await sharp({
    create: { width: size, height: size, channels: 4, background: BRAND_NAVY },
  })
    .composite([{ input: fg, gravity: 'center' }])
    .png()
    .toFile(out)
  console.log('✓', out)
}

// Símbolo transparente para uso inline na UI (sidebar, login, landing, etc.).
// A arte-fonte já tem fundo transparente nativo — só normalizamos via sharp.
async function transparentSymbol(out) {
  await sharp(symbol).png().toFile(out)
  console.log('✓', out)
}

async function main() {
  await mkdir(join(root, 'public/icons'), { recursive: true })

  // PWA (manifest)
  await icon(192, join(root, 'public/icons/icon-192x192.png'))
  await icon(512, join(root, 'public/icons/icon-512x512.png'))

  // App Router file-based icons (Next gera os <link> automaticamente)
  await icon(512, join(root, 'app/icon.png'))
  await icon(180, join(root, 'app/apple-icon.png'), { padRatio: 0.1 })

  // Favicon PNG pequeno (símbolo mais cheio para legibilidade em 48px)
  await icon(48, join(root, 'public/favicon-48.png'), { padRatio: 0.06 })

  // Símbolo transparente para uso inline na UI (sidebar, login, etc.)
  await transparentSymbol(join(root, 'public/brand/arenahub-symbol-transparent.png'))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
