'use client'

// components/nav/AdminSidebar.tsx
// Menu lateral do painel admin no computador (md+). Três regiões: cabeçalho e rodapé FIXOS e
// só o meio rola. O "Sair" morava no fim de uma coluna longa e exigia rolar a página inteira
// para sair; aqui ele fica sempre à vista, por isso o aside é `sticky` com a altura da janela.
//
// Sem `glass`: `backdrop-filter` vira bloco de contenção de `position: fixed`, e o `HelpButton`
// do rodapé abre modais `fixed` aqui dentro, que ficariam presos à caixa do menu.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Logo } from '@/components/ui/Logo'
import { PoweredBy } from '@/components/ui/PoweredBy'
import { LegalFooterLinks } from '@/components/ui/LegalFooterLinks'
import { LogoutButton } from '@/components/ui/LogoutButton'
import { buttonClasses } from '@/components/ui/Button'
import { HelpButton } from '@/components/tour/HelpButton'
import { ToolsLink } from '@/features/ferramentas/ToolsLink'
import { cn } from '@/lib/utils/cn'
import { isFinanceiroTabActive, isNavActive, type AdminNav } from '@/lib/nav/adminNav'
import { ADMIN_NAV_ICONS } from './adminNavIcons'

interface Props {
  nav: AdminNav
  orgName: string
  orgSlug: string
  logoUrl: string | null
  /** Nome de quem está logado (`profiles.full_name`); nulo mostra só o papel. */
  personName: string | null
  /** "Dono" ou "Professor". */
  roleLabel: string
}

export function AdminSidebar({ nav, orgName, orgSlug, logoUrl, personName, roleLabel }: Props) {
  const pathname = usePathname() ?? ''

  return (
    <aside
      aria-label="Menu do painel"
      className="hidden md:flex w-64 shrink-0 self-start sticky top-0 z-30 h-screen flex-col border-r border-white/[0.07] bg-surface-card/70"
    >
      <div className="shrink-0 bg-gradient-to-br from-brand-600 to-brand-800 px-4 py-5">
        <Logo variant="icon" size="sm" logoUrl={logoUrl} orgName={orgName} />
        <span className="mt-1 block truncate text-sm font-bold text-white">{orgName}</span>
        <span className="block text-xs text-white/70">Painel Admin</span>
      </div>

      <nav aria-label="Seções do painel" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
        {nav.groups.map((group) => (
          <div key={group.id}>
            <h3 className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </h3>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = ADMIN_NAV_ICONS[item.icon]
                const active = isNavActive(item.href, pathname)
                // Com as abas abertas, a aba da rota é "a página"; o item pai só marca o trecho.
                const showTabs = active && !!item.children
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      data-tour={item.tour}
                      aria-current={active ? (showTabs ? 'true' : 'page') : undefined}
                      className={cn(
                        'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                        active
                          ? 'bg-brand-500/15 text-brand-400'
                          : 'text-slate-400 hover:bg-surface-border hover:text-white',
                      )}
                    >
                      <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
                      <span className="min-w-0 truncate">{item.label}</span>
                    </Link>
                    {showTabs && (
                      <ul className="ml-[1.35rem] mt-1 flex flex-col gap-0.5 border-l border-surface-border pl-3">
                        {item.children!.map((tab) => {
                          const tabActive = isFinanceiroTabActive(tab.href, pathname)
                          return (
                            <li key={tab.href}>
                              <Link
                                href={tab.href}
                                aria-current={tabActive ? 'page' : undefined}
                                className={cn(
                                  'flex h-8 items-center rounded-md px-2 text-[13px] transition-colors',
                                  tabActive
                                    ? 'font-semibold text-brand-400'
                                    : 'text-slate-400 hover:text-white',
                                )}
                              >
                                <span className="min-w-0 truncate">{tab.label}</span>
                              </Link>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div data-sidebar-footer className="shrink-0 border-t border-white/[0.07] px-3 py-3">
        <div className="flex items-center gap-2 px-1">
          <div className="min-w-0 flex-1">
            {personName && <p className="truncate text-sm font-semibold text-white">{personName}</p>}
            <p className="truncate text-xs text-slate-400">{roleLabel}</p>
          </div>
          <ToolsLink area="admin" />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <HelpButton variant="admin" inline label="Ajuda" orgName={orgName} orgSlug={orgSlug} />
          <LogoutButton className={buttonClasses({ variant: 'ghost', className: 'flex-1 text-red-300' })}>
            Sair
          </LogoutButton>
        </div>
        <div className="mt-3 flex flex-col items-center gap-2">
          <PoweredBy />
          <LegalFooterLinks />
        </div>
      </div>
    </aside>
  )
}
