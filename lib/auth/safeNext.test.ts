import { describe, it, expect } from 'vitest'
import { safeNext, withNext } from './safeNext'

describe('safeNext', () => {
  it('aceita caminho relativo', () => expect(safeNext('/liga/duelos')).toBe('/liga/duelos'))
  it.each([null, undefined, '', 'https://x.com', '//x.com', '/\\x.com', 'liga'])('recusa %s', (v) => {
    expect(safeNext(v as string | null)).toBeNull()
  })
})

describe('withNext', () => {
  it('sem destino devolve o caminho', () => expect(withNext('/cadastro', null)).toBe('/cadastro'))
  it('com destino codifica', () => expect(withNext('/cadastro', '/liga/duelos')).toBe('/cadastro?next=%2Fliga%2Fduelos'))
  it('respeita query existente', () => expect(withNext('/login?convite=a', '/x')).toBe('/login?convite=a&next=%2Fx'))
})
