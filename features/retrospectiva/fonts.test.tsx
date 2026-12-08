// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { ImageResponse } from 'next/og'
import { loadSoraFonts } from './fonts'
import { readPngSize } from './testing/pngSize'

describe('fontes da Retrospectiva', () => {
  it('carrega as duas pesos da Sora', async () => {
    const fonts = await loadSoraFonts()

    expect(fonts).toHaveLength(2)
    expect(fonts.map((f) => f.weight)).toEqual([600, 800])
    for (const font of fonts) {
      expect(font.name).toBe('Sora')
      expect(font.style).toBe('normal')
      expect(font.data.byteLength).toBeGreaterThan(1000)
    }
  })

  it('gera PNG 1080x1920 com acentos', async () => {
    const fonts = await loadSoraFonts()

    const response = new ImageResponse(
      <div style={{ display: 'flex', fontFamily: 'Sora', fontSize: 80 }}>
        Treinos açaí ção
      </div>,
      { width: 1080, height: 1920, fonts },
    )
    const buf = await response.arrayBuffer()

    // Assinatura PNG: 89 50 4E 47
    expect(Array.from(new Uint8Array(buf).slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(readPngSize(buf)).toEqual({ width: 1080, height: 1920 })
  })
})
