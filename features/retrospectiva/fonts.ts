import { readFile } from 'fs/promises'
import path from 'path'

export type SoraFont = {
  name: 'Sora'
  data: ArrayBuffer
  weight: 600 | 800
  style: 'normal'
}

// O Satori (por baixo do next/og) só aceita fonte ESTÁTICA em TTF/OTF/WOFF:
// variável e WOFF2 não funcionam. Por isso os dois pesos vêm do @fontsource/sora
// como arquivos soltos em lib/retrospectiva/fonts, e não como dependência.
const FONT_DIR = ['lib', 'retrospectiva', 'fonts']
const WEIGHTS = [600, 800] as const

// Memoizado no módulo: a leitura de disco acontece uma vez por instância quente.
// Guarda-se a Promise (e não o resultado) para duas chamadas concorrentes na
// partida a frio não lerem os arquivos duas vezes.
let cached: Promise<SoraFont[]> | null = null

async function readFont(weight: 600 | 800): Promise<SoraFont> {
  const file = path.join(process.cwd(), ...FONT_DIR, `sora-latin-${weight}-normal.woff`)
  const buf = await readFile(file)
  // Copia só a fatia do Buffer: o ArrayBuffer de um Buffer do Node pode ser um
  // pool compartilhado maior que o arquivo.
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
  return { name: 'Sora', data, weight, style: 'normal' }
}

export function loadSoraFonts(): Promise<SoraFont[]> {
  if (!cached) {
    cached = Promise.all(WEIGHTS.map(readFont)).catch((err) => {
      // Falha de leitura não pode ficar gravada: a próxima chamada tenta de novo.
      cached = null
      throw err
    })
  }
  return cached
}
