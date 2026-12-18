// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { renderConfrontoImage } from './confrontoCardImage'
import { readPngSize } from '@/features/retrospectiva/testing/pngSize'

const data = {
  me: { name: 'Icaro Silva', avatarUrl: null },
  opponent: { name: 'Rafael com um nome absurdamente comprido para caber', avatarUrl: 'http://evil.example/x.png' },
  wins: 5,
  losses: 2,
}

describe('renderConfrontoImage', () => {
  it('gera um PNG 1080x1920, com foto inválida caindo nas iniciais', async () => {
    const res = await renderConfrontoImage(data)
    const ab = await res.arrayBuffer()
    const buf = new Uint8Array(ab)
    expect(Array.from(buf.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    expect(readPngSize(ab)).toEqual({ width: 1080, height: 1920 })
  }, 30_000)

  it('renderiza empate e placar zerado de um lado', async () => {
    const res = await renderConfrontoImage({ ...data, wins: 0, losses: 3 })
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000)
  }, 30_000)
})
