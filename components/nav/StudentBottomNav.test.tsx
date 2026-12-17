import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { StudentBottomNav } from './StudentBottomNav'
import { buildStudentNav } from '@/lib/nav/studentNav'

const route = vi.hoisted(() => ({ pathname: '/home' }))

vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }))
vi.mock('@/components/ui/LogoutButton', () => ({
  LogoutButton: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <button className={className}>{children}</button>
  ),
}))
vi.mock('@/components/tour/HelpButton', () => ({
  HelpButton: ({ label }: { label?: string }) => <button>{label}</button>,
}))

const alunoNav = buildStudentNav({ isStudent: true, isStaff: false, isPlatformAdmin: false })
const visitanteNav = buildStudentNav({ isStudent: false, isStaff: false, isPlatformAdmin: false })

function renderBar(overrides: Partial<React.ComponentProps<typeof StudentBottomNav>> = {}) {
  return render(<StudentBottomNav nav={alunoNav} userName="Maria Souza" orgName="Arena Sol" {...overrides} />)
}

const pill = () => screen.getByRole('navigation', { name: 'Menu do aplicativo' })
const sheet = () => screen.getByRole('dialog')
const capsule = () => pill().querySelector<HTMLElement>('[data-capsule]')!
const mais = () => screen.getByRole('button', { name: 'Mais' })

beforeEach(() => {
  route.pathname = '/home'
})

describe('StudentBottomNav: a barra do aluno', () => {
  it('tem Home, Agenda, Arena, Duelos e Mais, com data-tour', () => {
    renderBar()
    const itens = Array.from(pill().querySelectorAll('a, button'))
    expect(itens.map((e) => e.textContent)).toEqual(['Home', 'Agenda', 'Arena', 'Duelos', 'Mais'])
    expect(itens.slice(0, 4).map((e) => e.getAttribute('href'))).toEqual(['/home', '/agenda', '/torneios', '/liga/duelos'])
    expect(itens[1]).toHaveAttribute('data-tour', 'tour-aluno-agenda')
    expect(itens[2]).toHaveAttribute('data-tour', 'tour-aluno-arena')
    expect(mais()).toHaveAttribute('data-tour', 'tour-aluno-mais')
    expect(pill().className).toContain('grid-cols-5')
  })

  it.each([
    ['/home', '0%'],
    ['/agenda', '100%'],
    ['/torneios/abc', '200%'],
    ['/liga/duelos', '300%'],
  ])('cápsula em %s -> %s', (path, x) => {
    route.pathname = path
    renderBar()
    expect(capsule().style.transform).toBe(`translateX(${x})`)
    expect(capsule().className).toContain('motion-reduce:transition-none')
  })

  it.each(['/liga', '/perfil', '/explorar', '/financeiro', '/retrospectiva', '/ferramentas/placar'])(
    '%s acende o Mais',
    (path) => {
      route.pathname = path
      renderBar()
      expect(capsule().style.transform).toBe('translateX(400%)')
      expect(mais()).toHaveAttribute('data-active', 'true')
    },
  )

  it('com a folha aberta a cápsula vai para o Mais', () => {
    renderBar()
    expect(capsule().style.transform).toBe('translateX(0%)')
    fireEvent.click(mais())
    expect(capsule().style.transform).toBe('translateX(400%)')
  })
})

describe('StudentBottomNav: visitante', () => {
  it('4 itens, sem Mais, cápsula de 1/4', () => {
    route.pathname = '/torneios'
    renderBar({ nav: visitanteNav })
    expect(Array.from(pill().querySelectorAll('a, button')).map((e) => e.textContent)).toEqual([
      'Explorar',
      'Arena',
      'Duelos',
      'Perfil',
    ])
    expect(screen.queryByRole('button', { name: 'Mais' })).toBeNull()
    expect(pill().className).toContain('grid-cols-4')
    expect(parseFloat(capsule().style.width)).toBeCloseTo(25, 2)
    expect(capsule().style.transform).toBe('translateX(100%)')
  })

  it('rota fora da barra deixa a cápsula escondida', () => {
    route.pathname = '/liga'
    renderBar({ nav: visitanteNav })
    expect(capsule().className).toContain('opacity-0')
  })
})

describe('StudentBottomNav: a folha Mais', () => {
  it('começa fechada; abre com nome, academia, Ver meu perfil, Sair, atalhos e Ajuda', () => {
    renderBar()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(mais())
    expect(mais()).toHaveAttribute('aria-expanded', 'true')
    const s = within(sheet())
    expect(s.getByText('Maria Souza')).toBeInTheDocument()
    expect(s.getByText('Arena Sol')).toBeInTheDocument()
    expect(s.getByRole('link', { name: /Ver meu perfil/ })).toHaveAttribute('href', '/perfil')
    const grade = sheet().querySelector('[data-sheet-scroll]')!
    const sair = s.getByRole('button', { name: 'Sair' })
    expect(grade.contains(sair)).toBe(false)
    for (const [name, href] of [
      ['Explorar', '/explorar'],
      ['Financeiro', '/financeiro'],
      ['Retrospectiva', '/retrospectiva'],
      ['Ferramentas', '/ferramentas'],
    ]) {
      expect(s.getByRole('link', { name })).toHaveAttribute('href', href)
    }
    expect(s.queryByRole('link', { name: 'Painel da academia' })).toBeNull()
    expect(s.queryByRole('link', { name: 'Plataforma' })).toBeNull()
    expect(s.getByRole('button', { name: 'Ajuda' })).toBeInTheDocument()
    expect(grade.contains(s.getByRole('button', { name: 'Ajuda' }))).toBe(false)
  })

  it('staff e plataforma ganham os atalhos', () => {
    renderBar({ nav: buildStudentNav({ isStudent: true, isStaff: true, isPlatformAdmin: true }), initialOpen: true })
    const s = within(sheet())
    expect(s.getByRole('link', { name: 'Painel da academia' })).toHaveAttribute('href', '/admin/dashboard')
    expect(s.getByRole('link', { name: 'Plataforma' })).toHaveAttribute('href', '/super-admin')
  })

  it('sem nome mostra "Minha conta"', () => {
    renderBar({ userName: '', initialOpen: true })
    expect(within(sheet()).getByText('Minha conta')).toBeInTheDocument()
  })

  it('Esc, scrim, segundo toque no Mais e o evento do tour fecham', () => {
    const { unmount } = renderBar({ initialOpen: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()

    const b = renderBar({ initialOpen: true })
    fireEvent.click(document.querySelector('[data-scrim]')!)
    expect(screen.queryByRole('dialog')).toBeNull()
    b.unmount()

    renderBar({ initialOpen: true })
    fireEvent.click(mais())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tour:replay fecha a folha', () => {
    renderBar({ initialOpen: true })
    window.dispatchEvent(new Event('tour:replay'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('mudar de rota fecha, mas abrir já na rota não fecha sozinho', () => {
    const { rerender } = renderBar({ initialOpen: true })
    expect(screen.queryByRole('dialog')).not.toBeNull()
    route.pathname = '/liga'
    rerender(<StudentBottomNav nav={alunoNav} userName="Maria Souza" orgName="Arena Sol" initialOpen />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a folha não prende elementos fixos nem é filha da pílula', () => {
    renderBar({ initialOpen: true })
    const proibido = /glass|backdrop|transform|translate|filter|contain-|will-change/
    let el: HTMLElement | null = sheet()
    while (el && el !== document.body) {
      expect(el.className.replace('animate-sheet-up', '')).not.toMatch(proibido)
      el = el.parentElement
    }
    expect(pill().contains(sheet())).toBe(false)
  })
})
