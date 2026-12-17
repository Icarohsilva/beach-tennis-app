import { describe, it, expect } from 'vitest'
import { buildStudentNav, activeStudentIndex, PROFILE_HREF } from './studentNav'

const aluno = buildStudentNav({ isStudent: true, isStaff: false, isPlatformAdmin: false })
const visitante = buildStudentNav({ isStudent: false, isStaff: true, isPlatformAdmin: true })

describe('buildStudentNav', () => {
  it('aluno: barra Home, Agenda, Arena, Duelos e Mais', () => {
    expect(aluno.bar.map((i) => [i.label, i.href])).toEqual([
      ['Home', '/home'],
      ['Agenda', '/agenda'],
      ['Arena', '/torneios'],
      ['Duelos', '/liga/duelos'],
    ])
    expect(aluno.bar[1].tour).toBe('tour-aluno-agenda')
    expect(aluno.bar[2].tour).toBe('tour-aluno-arena')
    expect(aluno.bar.some((i) => i.label === 'Liga')).toBe(false)
    expect(aluno.hasMore).toBe(true)
    expect(PROFILE_HREF).toBe('/perfil')
  })

  it('aluno comum: atalhos do Mais sem Perfil', () => {
    expect(aluno.more.map((i) => [i.label, i.href])).toEqual([
      ['Explorar', '/explorar'],
      ['Liga', '/liga'],
      ['Financeiro', '/financeiro'],
      ['Retrospectiva', '/retrospectiva'],
      ['Ferramentas', '/ferramentas'],
    ])
  })

  it('staff e plataforma acrescentam atalhos, nessa ordem, no fim', () => {
    const staff = buildStudentNav({ isStudent: true, isStaff: true, isPlatformAdmin: false })
    expect(staff.more.at(-1)).toMatchObject({ label: 'Painel da academia', href: '/admin/dashboard' })
    const plat = buildStudentNav({ isStudent: true, isStaff: false, isPlatformAdmin: true })
    expect(plat.more.at(-1)).toMatchObject({ label: 'Plataforma', href: '/super-admin' })
    const ambos = buildStudentNav({ isStudent: true, isStaff: true, isPlatformAdmin: true })
    expect(ambos.more.slice(-2).map((i) => i.label)).toEqual(['Painel da academia', 'Plataforma'])
  })

  it('visitante: 4 itens (com Duelos), sem Mais, ignora staff e plataforma', () => {
    expect(visitante.bar.map((i) => [i.label, i.href])).toEqual([
      ['Explorar', '/explorar'],
      ['Arena', '/torneios'],
      ['Duelos', '/liga/duelos'],
      ['Perfil', '/perfil'],
    ])
    expect(visitante.hasMore).toBe(false)
    expect(visitante.more).toEqual([])
  })
})

describe('activeStudentIndex', () => {
  it.each([
    ['/home', 0],
    ['/agenda', 1],
    ['/torneios', 2],
    ['/torneios/abc', 2],
    ['/agendar/dayuse', 2],
    ['/liga', 4],
    ['/liga/ranking', 4],
    ['/liga/duelos', 3],
    ['/liga/duelos/abc', 3],
    ['/perfil', 4],
    ['/explorar', 4],
    ['/financeiro', 4],
    ['/retrospectiva', 4],
    ['/ferramentas/placar', 4],
    ['/retorno-pagamento', 4],
    ['/agenda2', 4],
    ['/homework', 4],
  ])('aluno em %s -> %i', (path, idx) => {
    expect(activeStudentIndex(aluno, path)).toBe(idx)
  })

  it.each([
    ['/explorar', 0],
    ['/torneios', 1],
    ['/liga/duelos', 2],
    ['/perfil', 3],
    ['/liga', -1],
  ])('visitante em %s -> %i', (path, idx) => {
    expect(activeStudentIndex(visitante, path)).toBe(idx)
  })
})
