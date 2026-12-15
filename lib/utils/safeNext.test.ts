import { describe, it, expect } from 'vitest'
import { safeNext } from './safeNext'

describe('safeNext', () => {
  it('aceita caminho da própria origem, com query', () => {
    expect(safeNext('/reservar/x?data=2026-12-14', '/')).toBe('/reservar/x?data=2026-12-14')
  })
  it.each(['//evil.com', '//x', 'https://evil.com', 'https://x', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', '/%09/evil.com', '/%0a/evil.com', '/%0d/evil.com', '/%2F/evil.com', '/%5Cevil.com', '/%E0%A4%A', 'evil.com', '', null, undefined])(
    'recusa %s',
    (raw) => {
      expect(safeNext(raw as string | null | undefined, '/home')).toBe('/home')
    },
  )
})
