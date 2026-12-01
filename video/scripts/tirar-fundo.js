// Tira o fundo magenta das poses do Gemini e devolve PNG transparente, recortado
// com uma margem. Uso: node video/scripts/tirar-fundo.js <entrada> <saida.png>
//
// O Gemini não entrega #FF00FF puro: vem um magenta/roxo com degradê (R e B altos,
// G baixo). Por isso a chave é pela "magentice" (min(R,B) - G), não por cor exata,
// com borda suave e remoção do reflexo rosa nos contornos (despill).
const sharp = require('sharp')
const [, , src, out] = process.argv

;(async () => {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: w, height: h } = info
  for (let i = 0; i < w * h; i++) {
    const p = i * 4
    const r = data[p], g = data[p + 1], b = data[p + 2]
    const m = Math.min(r, b) - g // quanto mais alto, mais magenta
    // 50 = começa a sumir, 100 = fundo total (o fundo do Gemini varia de 115 a 160)
    const a = m <= 50 ? 1 : m >= 100 ? 0 : 1 - (m - 50) / 50
    // a*a puxa a borda para dentro: some o fio rosado que o fundo deixa na pele
    data[p + 3] = Math.round(a * a * 255)
    if (a > 0 && m > 20) {
      // despill: tira o excesso de magenta da borda, puxando R e B para perto de G
      const lim = g + 20
      data[p] = Math.min(r, Math.max(lim, Math.round(r - (m - 20) * 0.8)))
      data[p + 2] = Math.min(b, Math.max(lim, Math.round(b - (m - 20) * 0.8)))
    }
  }
  await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .trim({ threshold: 1 })
    .extend({ top: 20, bottom: 20, left: 20, right: 20, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(out)
  console.log('ok', out)
})()
