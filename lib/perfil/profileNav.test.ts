import { describe, it, expect } from 'vitest'
import { buildProfileGroups, isProfileSlugAvailable, type ProfileFlags } from './profileNav'

const ALUNO: ProfileFlags = { hasMembership: true, isDependent: false, hasPartner: false }
const slugs = (f: ProfileFlags) => buildProfileGroups(f).flatMap((g) => g.items.map((i) => i.slug))

describe('buildProfileGroups', () => {
  it('aluno comum: 3 grupos e as 15 seções na ordem', () => {
    expect(buildProfileGroups(ALUNO).map((g) => g.title)).toEqual(['Minha conta', 'Treino e plano', 'Mais'])
    expect(slugs(ALUNO)).toEqual([
      'dados', 'seguranca', 'notificacoes', 'genero', 'saude',
      'plano', 'pagamentos', 'frequencia', 'avaliacao', 'esportes', 'liga', 'ferias', 'parceiro', 'dependentes',
      'agenda',
    ])
  })

  it('slugs únicos', () => {
    const s = slugs(ALUNO)
    expect(new Set(s).size).toBe(s.length)
  })

  it('parceiro mantém Plano mas perde Pagamentos', () => {
    const s = slugs({ ...ALUNO, hasPartner: true })
    expect(s).toContain('plano')
    expect(s).not.toContain('pagamentos')
  })

  it('dependente perde Acesso por parceiro, Dependentes e Minha avaliação (v1: sem login, sem leitura)', () => {
    const s = slugs({ ...ALUNO, isDependent: true })
    expect(s).not.toContain('avaliacao')
    expect(s).not.toContain('parceiro')
    expect(s).not.toContain('dependentes')
  })

  it('sem vínculo só tem o que não depende de academia', () => {
    expect(slugs({ hasMembership: false, isDependent: false, hasPartner: false })).toEqual([
      'dados', 'seguranca', 'notificacoes', 'genero', 'saude',
    ])
  })

  it('nenhum grupo vazio', () => {
    for (const f of [ALUNO, { ...ALUNO, isDependent: true }, { hasMembership: false, isDependent: false, hasPartner: false }]) {
      for (const g of buildProfileGroups(f)) expect(g.items.length).toBeGreaterThan(0)
    }
  })
})

describe('isProfileSlugAvailable', () => {
  it('recusa seção que não se aplica e lixo', () => {
    expect(isProfileSlugAvailable('dependentes', { ...ALUNO, isDependent: true })).toBe(false)
    expect(isProfileSlugAvailable('pagamentos', { ...ALUNO, hasPartner: true })).toBe(false)
    expect(isProfileSlugAvailable('xyz', ALUNO)).toBe(false)
  })
  it('aceita seção que se aplica', () => {
    expect(isProfileSlugAvailable('dependentes', ALUNO)).toBe(true)
  })
})
