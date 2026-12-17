import { describe, expect, it } from 'vitest'
import {
  FINANCEIRO_TABS,
  activeBarHref,
  buildAdminNav,
  isFinanceiroTabActive,
  isNavActive,
  type AdminNav,
} from './adminNav'

// Os 14 destinos do painel, na ordem do desenho (Operação, Negócio, Comunidade, Academia).
const TODOS = [
  '/admin/dashboard',
  '/admin/alunos',
  '/admin/grade',
  '/admin/agenda',
  '/admin/financeiro',
  '/admin/relatorios',
  '/admin/wellhub',
  '/admin/torneios',
  '/admin/liga',
  '/admin/retrospectiva',
  '/admin/notificacoes',
  '/admin/integracoes',
  '/admin/configuracoes',
  '/admin/equipe',
]
const SO_DONO = ['/admin/financeiro', '/admin/retrospectiva', '/admin/configuracoes', '/admin/equipe']

const flat = (n: AdminNav) => n.groups.flatMap((g) => g.items)

describe('buildAdminNav', () => {
  it('dono: 4 grupos na ordem do desenho e os 14 itens', () => {
    const n = buildAdminNav({ isOwner: true, allowed: true })

    expect(n.groups.map((g) => g.label)).toEqual(['Operação', 'Negócio', 'Comunidade', 'Academia'])
    expect(flat(n).map((i) => i.href)).toEqual(TODOS)
    expect(flat(n).map((i) => i.label)).toEqual([
      'Dashboard',
      'Alunos',
      'Grade de aulas',
      'Agenda de quadras',
      'Financeiro',
      'Relatórios',
      'Controle Wellhub',
      'Torneios',
      'Liga',
      'Retrospectiva',
      'Notificações',
      'Integrações',
      'Configurações',
      'Equipe',
    ])
  })

  it('professor vê exatamente o que via antes: os 14 menos financeiro, retrospectiva, configuracoes e equipe', () => {
    const hrefs = flat(buildAdminNav({ isOwner: false, allowed: true })).map((i) => i.href)

    expect(hrefs).toEqual(TODOS.filter((h) => !SO_DONO.includes(h)))
    expect(hrefs).toHaveLength(10)
  })

  it('academia bloqueada: sem grupos e sem barra, para dono e professor', () => {
    for (const isOwner of [true, false]) {
      expect(buildAdminNav({ isOwner, allowed: false })).toEqual({ groups: [], bar: [] })
    }
  })

  it('a barra é Início, Alunos, Grade e Quadras, igual para dono e professor, com rótulo de até 7 letras', () => {
    for (const isOwner of [true, false]) {
      const { bar } = buildAdminNav({ isOwner, allowed: true })

      expect(bar.map((i) => [i.barLabel, i.href])).toEqual([
        ['Início', '/admin/dashboard'],
        ['Alunos', '/admin/alunos'],
        ['Grade', '/admin/grade'],
        ['Quadras', '/admin/agenda'],
      ])
      bar.forEach((i) => expect(i.barLabel!.length).toBeLessThanOrEqual(7))
    }
  })

  it('as 5 chaves do tour de hoje seguem nos mesmos itens', () => {
    const porHref = Object.fromEntries(
      flat(buildAdminNav({ isOwner: true, allowed: true }))
        .filter((i) => i.tour)
        .map((i) => [i.href, i.tour]),
    )

    expect(porHref).toEqual({
      '/admin/dashboard': 'tour-admin-dashboard',
      '/admin/alunos': 'tour-admin-cadastro',
      '/admin/torneios': 'tour-admin-torneios',
      '/admin/financeiro': 'tour-admin-financeiro',
      '/admin/configuracoes': 'tour-admin-config',
    })
  })

  it('só o Financeiro carrega abas, as 5 que já existem', () => {
    const comAbas = flat(buildAdminNav({ isOwner: true, allowed: true })).filter((i) => i.children)

    expect(comAbas.map((i) => i.href)).toEqual(['/admin/financeiro'])
    expect(comAbas[0].children).toBe(FINANCEIRO_TABS)
    expect(FINANCEIRO_TABS.map((t) => t.href)).toEqual([
      '/admin/financeiro',
      '/admin/financeiro/cobranca',
      '/admin/financeiro/day-use',
      '/admin/financeiro/planos',
      '/admin/financeiro/integracoes',
    ])
  })
})

describe('isNavActive', () => {
  it('respeita a fronteira de segmento (rota aninhada sim, prefixo parecido não)', () => {
    expect(isNavActive('/admin/alunos', '/admin/alunos')).toBe(true)
    expect(isNavActive('/admin/alunos', '/admin/alunos/abc')).toBe(true)
    expect(isNavActive('/admin/liga', '/admin/liga2')).toBe(false)
    expect(isNavActive('/admin/integracoes', '/admin/financeiro/integracoes')).toBe(false)
  })
})

describe('isFinanceiroTabActive', () => {
  it('a visão geral só casa na raiz; as outras casam por segmento', () => {
    expect(isFinanceiroTabActive('/admin/financeiro', '/admin/financeiro')).toBe(true)
    expect(isFinanceiroTabActive('/admin/financeiro', '/admin/financeiro/cobranca')).toBe(false)
    expect(isFinanceiroTabActive('/admin/financeiro/cobranca', '/admin/financeiro/cobranca/x')).toBe(true)
    expect(isFinanceiroTabActive('/admin/financeiro/cobranca', '/admin/financeiro/day-use')).toBe(false)
  })
})

describe('activeBarHref', () => {
  it('rota da barra devolve o item; rota fora da barra devolve null (o Mais assume)', () => {
    const { bar } = buildAdminNav({ isOwner: true, allowed: true })

    expect(activeBarHref(bar, '/admin/alunos/9')).toBe('/admin/alunos')
    expect(activeBarHref(bar, '/admin/agenda')).toBe('/admin/agenda')
    expect(activeBarHref(bar, '/admin/torneios')).toBeNull()
  })
})

describe('buildAdminNav: adicional de quadras', () => {
  const hrefs = (n: ReturnType<typeof buildAdminNav>) => n.groups.flatMap((g) => g.items.map((i) => i.href))

  it('o aluguel só aparece para o dono de academia com o adicional', () => {
    expect(hrefs(buildAdminNav({ isOwner: true, allowed: true }))).not.toContain('/admin/aluguel')
    expect(hrefs(buildAdminNav({ isOwner: true, allowed: true, hasCourts: true }))).toContain('/admin/aluguel')
  })

  it('professor nunca vê o aluguel, mesmo com o adicional', () => {
    expect(hrefs(buildAdminNav({ isOwner: false, allowed: true, hasCourts: true }))).not.toContain('/admin/aluguel')
  })
})
