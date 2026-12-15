import { describe, it, expect } from 'vitest'
import { safeNext } from './safeNext'

describe('safeNext', () => {
  it('aceita caminho da própria origem, com query', () => {
    expect(safeNext('/reservar/x?data=2026-12-14', '/')).toBe('/reservar/x?data=2026-12-14')
  })
  it.each(['//evil.com', 'https://evil.com', '/\\evil.com', 'evil.com', '', null, undefined])(
    'recusa %s',
    (raw) => {
      expect(safeNext(raw as string | null | undefined, '/home')).toBe('/home')
    },
  )
})
