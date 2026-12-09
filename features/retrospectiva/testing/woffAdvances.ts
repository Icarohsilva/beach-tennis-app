// Só para teste: lê do arquivo WOFF da fonte o avanço horizontal de cada caractere,
// sem dependência. É a "verdade" contra a qual se confere a tabela de `ellipsize.ts`:
// medir a tabela contra ela mesma não provaria nada.
//
// WOFF 1.0: cabeçalho de 44 bytes, depois um diretório de 20 bytes por tabela
// (tag, offset, tamanho comprimido, tamanho original, checksum). Cada tabela vem em
// zlib quando o tamanho comprimido é menor que o original.
import { readFileSync } from 'fs'
import { inflateSync } from 'zlib'
import path from 'path'

export interface FontAdvances {
  unitsPerEm: number
  /** Código Unicode → avanço, em unidades da fonte. */
  advanceByCodePoint: Map<number, number>
}

function readTables(buf: Buffer): Map<string, Buffer> {
  if (buf.toString('ascii', 0, 4) !== 'wOFF') throw new Error('não é um WOFF')
  const tables = new Map<string, Buffer>()
  const count = buf.readUInt16BE(12)
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20
    const tag = buf.toString('ascii', at, at + 4)
    const offset = buf.readUInt32BE(at + 4)
    const compLength = buf.readUInt32BE(at + 8)
    const origLength = buf.readUInt32BE(at + 12)
    const raw = buf.subarray(offset, offset + compLength)
    tables.set(tag, compLength < origLength ? inflateSync(raw) : Buffer.from(raw))
  }
  return tables
}

/** Mapa caractere → glifo do `cmap`, subtabela formato 4 (a única que a Sora latina usa). */
function readCmapFormat4(cmap: Buffer): Map<number, number> {
  const map = new Map<number, number>()
  const subtables = cmap.readUInt16BE(2)
  for (let i = 0; i < subtables; i++) {
    const offset = cmap.readUInt32BE(4 + i * 8 + 4)
    if (cmap.readUInt16BE(offset) !== 4) continue
    const segCount = cmap.readUInt16BE(offset + 6) / 2
    const endAt = offset + 14
    const startAt = endAt + segCount * 2 + 2
    const deltaAt = startAt + segCount * 2
    const rangeAt = deltaAt + segCount * 2
    for (let s = 0; s < segCount; s++) {
      const end = cmap.readUInt16BE(endAt + s * 2)
      const start = cmap.readUInt16BE(startAt + s * 2)
      const delta = cmap.readInt16BE(deltaAt + s * 2)
      const rangeOffset = cmap.readUInt16BE(rangeAt + s * 2)
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let glyph: number
        if (rangeOffset === 0) {
          glyph = (c + delta) & 0xffff
        } else {
          const at = rangeAt + s * 2 + rangeOffset + (c - start) * 2
          glyph = cmap.readUInt16BE(at)
          if (glyph !== 0) glyph = (glyph + delta) & 0xffff
        }
        if (glyph !== 0 && !map.has(c)) map.set(c, glyph)
      }
    }
  }
  return map
}

export function readFontAdvances(relativePath: string): FontAdvances {
  const tables = readTables(readFileSync(path.join(process.cwd(), relativePath)))
  const need = (tag: string): Buffer => {
    const table = tables.get(tag)
    if (!table) throw new Error(`tabela ${tag} ausente`)
    return table
  }
  const unitsPerEm = need('head').readUInt16BE(18)
  const hmtx = need('hmtx')
  const metrics = need('hhea').readUInt16BE(34)
  const advanceByCodePoint = new Map<number, number>()
  readCmapFormat4(need('cmap')).forEach((glyph, codePoint) => {
    // Glifos além de numberOfHMetrics repetem o último avanço.
    const index = Math.min(glyph, metrics - 1)
    advanceByCodePoint.set(codePoint, hmtx.readUInt16BE(index * 4))
  })
  return { unitsPerEm, advanceByCodePoint }
}

/** Largura, em px, de um texto em Sora 600 no corpo `size`, pelos avanços do arquivo da fonte. */
export function measureWithFont(font: FontAdvances, text: string, size: number): number {
  let units = 0
  for (const ch of Array.from(text)) units += font.advanceByCodePoint.get(ch.codePointAt(0) ?? 0) ?? 0
  return (units * size) / font.unitsPerEm
}
