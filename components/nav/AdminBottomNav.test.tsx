import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import { AdminBottomNav } from './AdminBottomNav'
import { buildAdminNav } from '@/lib/nav/adminNav'

const route = vi.hoisted(() => ({ pathname: '/admin/dashboard' }))

vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }))
vi.mock('@/components/ui/LogoutButton', () => ({
  LogoutButton: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <button className={className}>{children}</button>
  ),
}))
vi.mock('@/components/tour/HelpButton', () => ({
  HelpButton: ({ label }: { label?: string }) => <button>{label}</button>,
}))

const ownerNav = buildAdminNav({ isOwner: true, allowed: true })
const teacherNav = buildAdminNav({ isOwner: false, allowed: true })

function renderBar(overrides: Partial<React.ComponentProps<typeof AdminBottomNav>> = {}) {
  return render(
    <AdminBottomNav nav={ownerNav} orgName="Arena Sol" orgSlug="arena-sol" roleLabel="Dono" {...overrides} />,
  )
}

const pill = () => screen.getByRole('navigation', { name: 'Menu do painel' })
const sheet = () => screen.getByRole('dialog')
const capsule = () => pill().querySelector<HTMLElement>('[data-capsule]')!
const mais = () => screen.getByRole('button', { name: 'Mais' })

beforeEach(() => {
  route.pathname = '/admin/dashboard'
})

describe('AdminBottomNav: a barra', () => {
  it('tem Início, Alunos, Grade, Quadras e Mais, nessa ordem', () => {
    renderBar()
    const itens = Array.from(pill().querySelectorAll('a, button'))
    expect(itens.map((e) => e.textContent)).toEqual(['Início', 'Alunos', 'Grade', 'Quadras', 'Mais'])
    expect(itens.slice(0, 4).map((e) => e.getAttribute('href'))).toEqual([
      '/admin/dashboard',
      '/admin/alunos',
      '/admin/grade',
      '/admin/agenda',
    ])
    expect(mais()).toHaveAttribute('aria-expanded', 'false')
    expect(mais()).toHaveAttribute('aria-controls')
  })

  it('o item da rota atual fica data-active e o Mais assume rota fora da barra', () => {
    route.pathname = '/admin/alunos/9'
    const { unmount } = renderBar()
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('data-active', 'false')
    expect(mais()).toHaveAttribute('data-active', 'false')
    unmount()

    route.pathname = '/admin/torneios'
    renderBar()
    expect(mais()).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('data-active', 'false')
  })

  it('a pílula acompanha o índice ativo', () => {
    route.pathname = '/admin/alunos'
    const { unmount } = renderBar()
    expect(capsule().style.transform).toBe('translateX(100%)')
    expect(capsule().className).toContain('motion-reduce:transition-none')
    unmount()

    route.pathname = '/admin/torneios'
    renderBar()
    expect(capsule().style.transform).toBe('translateX(400%)')
  })

  it('a barra leva data-tour', () => {
    renderBar()
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('data-tour', 'tour-admin-dashboard')
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('data-tour', 'tour-admin-cadastro')
  })

  it('geometria: barra escondida no desktop, 5 colunas, rótulo de uma linha', () => {
    const { container } = renderBar()
    const wrapper = container.firstElementChild!
    for (const c of ['md:hidden', 'fixed', 'inset-x-0', 'bottom-0', 'pb-safe', 'z-50']) {
      expect(wrapper.className).toContain(c)
    }
    expect(pill().className).toContain('grid-cols-5')
    for (const item of Array.from(pill().querySelectorAll('a, button'))) {
      expect(item.className).toContain('whitespace-nowrap')
      expect(item.className).toContain('text-[11px]')
    }
  })
})

describe('AdminBottomNav: a folha Mais', () => {
  it('começa fechada; Mais a abre; o Sair está no cabeçalho, fora da grade que rola', () => {
    renderBar()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(mais())
    expect(mais()).toHaveAttribute('aria-expanded', 'true')
    const sair = within(sheet()).getByRole('button', { name: 'Sair' })
    const rola = sheet().querySelector('[data-sheet-scroll]')!
    expect(rola.contains(sair)).toBe(false)
    expect(rola.className).toContain('overflow-y-auto')
    expect(within(sheet()).getByText('Arena Sol')).toBeInTheDocument()
    expect(within(sheet()).getByText(/Painel Admin · Dono/)).toBeInTheDocument()
  })

  it('lista Negócio, Comunidade e Academia (Operação não: está na barra)', () => {
    renderBar({ initialOpen: true })
    const titulos = within(sheet())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titulos).toEqual(['Negócio', 'Comunidade', 'Academia'])
    // Itens da barra não se repetem na grade.
    expect(within(sheet()).queryByRole('link', { name: 'Alunos' })).toBeNull()
  })

  it('dono vê Financeiro, Retrospectiva, Configurações e Equipe; professor não', () => {
    const { unmount } = renderBar({ initialOpen: true })
    for (const name of ['Financeiro', 'Retrospectiva', 'Configurações', 'Equipe']) {
      expect(within(sheet()).getByRole('link', { name })).toBeInTheDocument()
    }
    unmount()

    renderBar({ nav: teacherNav, roleLabel: 'Professor', initialOpen: true })
    for (const name of ['Financeiro', 'Retrospectiva', 'Configurações', 'Equipe']) {
      expect(within(sheet()).queryByRole('link', { name })).toBeNull()
    }
    expect(within(sheet()).getByRole('link', { name: 'Torneios' })).toBeInTheDocument()
  })

  it('Ajuda e Ferramentas são atalhos na folha, e os links legais também', () => {
    renderBar({ initialOpen: true })
    const grade = sheet().querySelector('[data-sheet-scroll]')!
    expect(within(sheet()).getByRole('button', { name: 'Ajuda' })).toBeInTheDocument()
    const ferramentas = within(sheet()).getByRole('link', { name: 'Ferramentas' })
    expect(ferramentas).toHaveAttribute('href', '/admin/ferramentas')
    expect(within(sheet()).getByRole('link', { name: 'Termos de Uso' })).toBeInTheDocument()
    // O rodapé fica fora da grade que rola.
    expect(grade.contains(ferramentas)).toBe(false)
    expect(grade.contains(within(sheet()).getByRole('button', { name: 'Ajuda' }))).toBe(false)
  })

  it('atalhos da folha levam data-tour', () => {
    renderBar({ initialOpen: true })
    expect(within(sheet()).getByRole('link', { name: 'Torneios' })).toHaveAttribute('data-tour', 'tour-admin-torneios')
    expect(within(sheet()).getByRole('link', { name: 'Financeiro' })).toHaveAttribute('data-tour', 'tour-admin-financeiro')
    expect(within(sheet()).getByRole('link', { name: 'Configurações' })).toHaveAttribute('data-tour', 'tour-admin-config')
  })

  it('tocar num atalho fecha a folha', () => {
    // Sem roteador o Link não cancela o clique e o jsdom tenta navegar de verdade.
    const semNavegar = (e: Event) => e.preventDefault()
    document.addEventListener('click', semNavegar)
    renderBar({ initialOpen: true })
    fireEvent.click(within(sheet()).getByRole('link', { name: 'Torneios' }))
    document.removeEventListener('click', semNavegar)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Esc fecha', () => {
    renderBar({ initialOpen: true })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('clicar em [data-scrim] fecha', () => {
    renderBar({ initialOpen: true })
    fireEvent.click(document.querySelector('[data-scrim]')!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('mudar de rota fecha, mas abrir já na rota não fecha sozinho', () => {
    const { rerender } = renderBar({ initialOpen: true })
    expect(screen.queryByRole('dialog')).not.toBeNull()

    route.pathname = '/admin/torneios'
    rerender(<AdminBottomNav nav={ownerNav} orgName="Arena Sol" orgSlug="arena-sol" roleLabel="Dono" initialOpen />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('com a folha aberta a pílula vai para o Mais', () => {
    route.pathname = '/admin/alunos'
    renderBar()
    expect(capsule().style.transform).toBe('translateX(100%)')
    fireEvent.click(mais())
    expect(capsule().style.transform).toBe('translateX(400%)')
  })

  it('os eventos do tour abrem e fecham, e abrir é síncrono', () => {
    renderBar()
    act(() => {
      window.dispatchEvent(new Event('tour:admin-menu-open'))
      // O tour mede o alvo logo depois do dispatchEvent: a folha tem de estar no DOM já.
      expect(screen.queryByRole('dialog')).not.toBeNull()
    })
    act(() => {
      window.dispatchEvent(new Event('tour:admin-menu-close'))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a folha não prende elementos fixos: sem glass, backdrop, transform nem filter nela e nos ancestrais', () => {
    renderBar({ initialOpen: true })
    const proibido = /glass|backdrop|transform|translate|filter/
    // A animação de entrada termina em `transform: none`; ela é permitida.
    let el: HTMLElement | null = sheet()
    while (el && el !== document.body) {
      expect(el.className.replace('animate-sheet-up', '')).not.toMatch(proibido)
      el = el.parentElement
    }
  })

  it('geometria: folha e scrim acima da pílula, nas camadas certas', () => {
    renderBar({ initialOpen: true })
    const scrim = document.querySelector('[data-scrim]')!
    const acima = 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'
    expect(scrim.className).toContain(acima)
    expect(scrim.className).toContain('z-[55]')
    expect(sheet().className).toContain(acima)
    expect(sheet().className).toContain('z-[60]')
    expect(sheet().className).toContain('max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))]')
    expect(sheet().className).toContain('motion-reduce:animate-none')
  })
})

describe('AdminBottomNav: academia bloqueada', () => {
  it('sem barra e sem Mais, mas o Sair continua', () => {
    const { container } = renderBar({ nav: buildAdminNav({ isOwner: true, allowed: false }) })
    expect(container.querySelectorAll('a[href^="/admin"]')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Mais' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
    expect(container.firstElementChild!.className).toContain('md:hidden')
  })
})
