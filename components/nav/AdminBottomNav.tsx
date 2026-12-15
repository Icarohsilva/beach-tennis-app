'use client'

// components/nav/AdminBottomNav.tsx
// Barra de baixo do painel admin no celular (md:hidden): pílula flutuante com 4 atalhos
// (Início, Alunos, Grade, Quadras) + "Mais", que abre uma folha com o resto do menu. Troca o
// hambúrguer que despejava 14 itens numa lista só.
//
// A folha NÃO pode prender elementos `fixed`: o `HelpButton` do rodapé dela abre modais
// `fixed inset-0`, e `glass` (backdrop-filter), `transform`, `filter` ou `contain` na folha ou
// em qualquer ancestral a tornariam o bloco de contenção deles (o modal abriria do tamanho da
// folha). Por isso a folha é IRMÃ da pílula (que tem `glass`), nunca filha, e a animação de
// entrada termina em `transform: none`.
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Ellipsis, Wrench } from 'lucide-react'
import { LogoutButton } from '@/components/ui/LogoutButton'
import { LegalFooterLinks } from '@/components/ui/LegalFooterLinks'
import { buttonClasses } from '@/components/ui/Button'
import { HelpButton } from '@/components/tour/HelpButton'
import { toolsBase } from '@/features/ferramentas/tools'
import { cn } from '@/lib/utils/cn'
import { activeBarHref, type AdminNav } from '@/lib/nav/adminNav'
import { ADMIN_NAV_ICONS } from './adminNavIcons'

interface Props {
  nav: AdminNav
  orgName: string
  orgSlug: string
  /** "Dono" ou "Professor". */
  roleLabel: string
  /** Só para a bancada e os testes: nasce com a folha aberta. */
  initialOpen?: boolean
}

const SHEET_ID = 'admin-mais-sheet'
// Folha e scrim terminam ACIMA da pílula (4rem de altura + 0,5rem de margem + respiro), então
// a pílula segue clicável com a folha aberta: tocar no "Mais" de novo fecha.
const ABOVE_PILL = 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'

const ITEM_BASE =
  'relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-medium transition-colors'

export function AdminBottomNav({ nav, orgName, orgSlug, roleLabel, initialOpen = false }: Props) {
  const pathname = usePathname() ?? ''
  const [open, setOpen] = useState(initialOpen)

  // Fecha ao mudar de rota (e não na montagem: `initialOpen` precisa sobreviver ao 1º efeito).
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      setOpen(false)
    }
  }, [pathname])

  // O tour abre e fecha a folha para destacar os itens que moram nela. `flushSync` porque o
  // tour mede o alvo logo depois do `dispatchEvent`: sem commit síncrono ele mediria um
  // elemento que ainda não existe.
  useEffect(() => {
    const abrir = () => flushSync(() => setOpen(true))
    const fechar = () => flushSync(() => setOpen(false))
    window.addEventListener('tour:admin-menu-open', abrir)
    window.addEventListener('tour:admin-menu-close', fechar)
    return () => {
      window.removeEventListener('tour:admin-menu-open', abrir)
      window.removeEventListener('tour:admin-menu-close', fechar)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Academia bloqueada: o menu some (sem barra, sem Mais), mas o Sair não pode sumir junto.
  if (nav.bar.length === 0) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-50 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
        <LogoutButton className={buttonClasses({ variant: 'ghost', className: 'w-full text-red-300' })}>
          Sair
        </LogoutButton>
      </div>
    )
  }

  const activeHref = activeBarHref(nav.bar, pathname)
  // A pílula vai para o Mais quando a folha está aberta ou quando a rota mora fora da barra.
  const maisIndex = nav.bar.length
  const activeIndex = open || activeHref === null ? maisIndex : nav.bar.findIndex((i) => i.href === activeHref)

  // Só o que não está na barra: Operação inteira já está lá embaixo.
  const barHrefs = new Set(nav.bar.map((i) => i.href))
  const sheetGroups = nav.groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !barHrefs.has(i.href)) }))
    .filter((g) => g.items.length > 0)

  const close = () => setOpen(false)

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-safe md:hidden">
      {open && (
        <>
          <div data-scrim aria-hidden onClick={close} className={cn('fixed inset-x-0 top-0 z-[55] bg-black/50', ABOVE_PILL)} />
          <div
            id={SHEET_ID}
            role="dialog"
            aria-label="Menu completo"
            className={cn(
              'fixed inset-x-2 z-[60] flex max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] flex-col rounded-3xl border border-surface-border bg-surface-card shadow-2xl animate-sheet-up motion-reduce:animate-none',
              ABOVE_PILL,
            )}
          >
            <div className="flex shrink-0 items-center gap-3 border-b border-surface-border px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-white">{orgName}</p>
                <p className="truncate text-xs text-slate-400">Painel Admin · {roleLabel}</p>
              </div>
              <LogoutButton className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'shrink-0 text-red-300' })}>
                Sair
              </LogoutButton>
            </div>

            <div data-sheet-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
              {sheetGroups.map((group) => (
                <section key={group.id} className="mb-4 last:mb-0">
                  <h3 className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {group.label}
                  </h3>
                  <ul className="grid grid-cols-3 gap-2">
                    {group.items.map((item) => {
                      const Icon = ADMIN_NAV_ICONS[item.icon]
                      return (
                        <li key={item.href} className="min-w-0">
                          <Link
                            href={item.href}
                            data-tour={item.tour}
                            onClick={close}
                            className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-surface-border bg-surface/60 px-1 py-2 text-center text-xs font-medium leading-tight text-slate-200 transition-colors hover:bg-surface-border hover:text-white"
                          >
                            <Icon aria-hidden className="h-5 w-5 shrink-0 text-brand-400" />
                            <span>{item.label}</span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>

            <div className="shrink-0 border-t border-surface-border px-3 py-3">
              <div className="flex items-center gap-2">
                <HelpButton variant="admin" inline label="Ajuda" orgName={orgName} orgSlug={orgSlug} />
                <Link
                  href={toolsBase('admin')}
                  onClick={close}
                  className={buttonClasses({ variant: 'ghost', className: 'min-w-0 flex-1 gap-2' })}
                >
                  <Wrench aria-hidden className="h-5 w-5 shrink-0 text-brand-500" />
                  <span className="truncate">Ferramentas</span>
                </Link>
              </div>
              <LegalFooterLinks className="mt-3" />
            </div>
          </div>
        </>
      )}

      <nav
        aria-label="Menu do painel"
        className="glass relative mb-2 grid h-16 grid-cols-5 rounded-full border border-white/[0.07] shadow-lg shadow-black/40"
      >
        {/* A pílula que desliza. O `p-1` mora nela (e não no nav) para o 1/5 bater com as colunas. */}
        <span
          data-capsule
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/5 p-1 transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `translateX(${activeIndex * 100}%)` }}
        >
          <span className="block h-full w-full rounded-full bg-brand-500/20 ring-1 ring-brand-500/30" />
        </span>

        {nav.bar.map((item, index) => {
          const Icon = ADMIN_NAV_ICONS[item.icon]
          const active = index === activeIndex
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={item.tour}
              data-active={active}
              aria-current={item.href === activeHref ? 'page' : undefined}
              className={cn(ITEM_BASE, active ? 'text-brand-400' : 'text-slate-400 hover:text-white')}
            >
              <Icon aria-hidden className="h-5 w-5 shrink-0" />
              <span>{item.barLabel}</span>
            </Link>
          )
        })}

        <button
          type="button"
          data-active={activeIndex === maisIndex}
          aria-expanded={open}
          aria-controls={SHEET_ID}
          aria-haspopup="dialog"
          onClick={() => setOpen((v) => !v)}
          className={cn(ITEM_BASE, activeIndex === maisIndex ? 'text-brand-400' : 'text-slate-400 hover:text-white')}
        >
          <Ellipsis aria-hidden className="h-5 w-5 shrink-0" />
          <span>Mais</span>
        </button>
      </nav>
    </div>
  )
}
