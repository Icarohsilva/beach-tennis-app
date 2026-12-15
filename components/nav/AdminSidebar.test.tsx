import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { AdminSidebar } from './AdminSidebar'
import { buildAdminNav } from '@/lib/nav/adminNav'

const nav = vi.hoisted(() => ({ pathname: '/admin/dashboard' }))

vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }))
vi.mock('@/components/ui/LogoutButton', () => ({
  LogoutButton: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <button className={className}>{children}</button>
  ),
}))
vi.mock('@/components/tour/HelpButton', () => ({
  HelpButton: ({ label }: { label?: string }) => <button>{label}</button>,
}))
vi.mock('@/features/ferramentas/ToolsLink', () => ({ ToolsLink: () => null }))
vi.mock('@/components/ui/Logo', () => ({ Logo: () => null }))
vi.mock('@/components/ui/PoweredBy', () => ({ PoweredBy: () => null }))

const ownerNav = buildAdminNav({ isOwner: true, allowed: true })
const teacherNav = buildAdminNav({ isOwner: false, allowed: true })

function renderSidebar(overrides: Partial<React.ComponentProps<typeof AdminSidebar>> = {}) {
  return render(
    <AdminSidebar
      nav={ownerNav}
      orgName="Arena Sol"
      orgSlug="arena-sol"
      logoUrl={null}
      personName="Ícaro Silva"
      roleLabel="Dono"
      {...overrides}
    />,
  )
}

beforeEach(() => {
  nav.pathname = '/admin/dashboard'
})

describe('AdminSidebar', () => {
  it('dono: 4 títulos de grupo e 14 links de item', () => {
    renderSidebar()
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4)
    expect(within(screen.getByRole('navigation')).getAllByRole('link')).toHaveLength(14)
  })

  it('professor: nenhum link de Financeiro, Retrospectiva, Configurações ou Equipe', () => {
    renderSidebar({ nav: teacherNav, roleLabel: 'Professor' })
    for (const name of ['Financeiro', 'Retrospectiva', 'Configurações', 'Equipe']) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }
    expect(within(screen.getByRole('navigation')).getAllByRole('link')).toHaveLength(10)
  })

  it('item da rota atual tem aria-current="page"', () => {
    nav.pathname = '/admin/alunos/abc'
    renderSidebar()
    expect(screen.getByRole('link', { name: 'Alunos' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Grade de aulas' })).not.toHaveAttribute('aria-current')
  })

  it('Financeiro mostra as 5 abas só dentro de /admin/financeiro, com a aba da rota marcada', () => {
    nav.pathname = '/admin/financeiro/cobranca'
    const { unmount } = renderSidebar()
    expect(screen.getByRole('link', { name: 'Cobrança' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Visão geral' })).not.toHaveAttribute('aria-current')
    for (const name of ['Visão geral', 'Cobrança', 'Day use', 'Planos e preços', 'Integrações']) {
      // "Integrações" também é item do menu (grupo Academia): nas abas ele aparece junto.
      expect(screen.getAllByRole('link', { name }).length).toBeGreaterThan(0)
    }
    unmount()

    nav.pathname = '/admin/alunos'
    renderSidebar()
    expect(screen.queryByRole('link', { name: 'Cobrança' })).toBeNull()
  })

  it('rodapé fixo: Sair e Ajuda ficam fora da região que rola', () => {
    const { container } = renderSidebar()
    const aside = container.querySelector('aside')!
    const navEl = screen.getByRole('navigation')
    const sair = screen.getByRole('button', { name: 'Sair' })
    const ajuda = screen.getByRole('button', { name: 'Ajuda' })

    expect(navEl.contains(sair)).toBe(false)
    expect(navEl.contains(ajuda)).toBe(false)
    for (const c of ['sticky', 'top-0', 'h-screen', 'w-64']) expect(aside.className).toContain(c)
    expect(navEl.className).toContain('overflow-y-auto')
    expect(sair.closest('[data-sidebar-footer]')!.className).toContain('shrink-0')
  })

  it('academia bloqueada: nenhum link dentro do nav, e o Sair continua', () => {
    renderSidebar({ nav: buildAdminNav({ isOwner: true, allowed: false }) })
    expect(within(screen.getByRole('navigation')).queryAllByRole('link')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument()
  })

  it('o link leva data-tour quando o modelo traz', () => {
    renderSidebar()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('data-tour', 'tour-admin-dashboard')
    expect(screen.getByRole('link', { name: 'Grade de aulas' })).not.toHaveAttribute('data-tour')
  })

  it('o aside não usa glass (backdrop-filter prende os modais fixed do Ajuda)', () => {
    const { container } = renderSidebar()
    expect(container.querySelector('aside')!.className).not.toContain('glass')
  })

  it('o rodapé mostra o nome da pessoa e o papel; sem nome, só o papel', () => {
    const { unmount } = renderSidebar()
    expect(screen.getByText('Ícaro Silva')).toBeInTheDocument()
    expect(screen.getByText('Dono')).toBeInTheDocument()
    unmount()

    renderSidebar({ personName: null, roleLabel: 'Professor' })
    expect(screen.queryByText('Ícaro Silva')).toBeNull()
    expect(screen.getByText('Professor')).toBeInTheDocument()
  })
})
