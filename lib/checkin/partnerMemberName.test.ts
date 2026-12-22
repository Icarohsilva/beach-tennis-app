import { describe, it, expect } from 'vitest'
import { partnerMemberName } from './partnerMemberName'

describe('partnerMemberName', () => {
  it('TotalPass: lê user.name e tira os espaços das pontas', () => {
    expect(
      partnerMemberName({ user: { name: ' Cleveland Wolf ', code: 'EQ2B3FBK' } }, 'totalpass'),
    ).toBe('Cleveland Wolf')
  })

  it('TotalPass: sem nome, payload nulo ou texto solto vira null', () => {
    expect(partnerMemberName({ user: { code: 'X' } }, 'totalpass')).toBeNull()
    expect(partnerMemberName({ user: { name: '   ' } }, 'totalpass')).toBeNull()
    expect(partnerMemberName(null, 'totalpass')).toBeNull()
    expect(partnerMemberName('texto', 'totalpass')).toBeNull()
  })

  it('Wellhub: junta nome e sobrenome', () => {
    expect(
      partnerMemberName(
        { event_data: { user: { first_name: 'Ana', last_name: 'Lima' } } },
        'wellhub',
      ),
    ).toBe('Ana Lima')
  })
})
