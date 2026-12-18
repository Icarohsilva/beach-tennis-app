'use client'

// components/nav/StudentBottomNav.tsx
// Barra de baixo do aplicativo do aluno: pílula flutuante com Home, Agenda, Arena, Duelos e
// "Mais" (que abre uma folha com o resto). Quem não é aluno vê só 3 itens, no mesmo visual.
//
// Mesmo cuidado do `AdminBottomNav`: a folha NÃO pode prender elementos `fixed`, porque o
// `HelpButton` do rodapé dela abre modais `fixed inset-0`, e `glass`, `transform`, `filter` ou
// `contain` na folha ou num ancestral os prenderiam à caixa dela. Por isso a folha é IRMÃ da
// pílula (que tem `glass`), e a animação de entrada termina em `transform: none`.
// No layout este componente fica DEPOIS do <main> (fora do `PullToRefresh`, cujo `div` com
// `transform` também prenderia o `fixed`); por isso dispensa portal.
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRight, Ellipsis } from 'lucide-react'
import { LogoutButton } from '@/components/ui/LogoutButton'
import { LegalFooterLinks } from '@/components/ui/LegalFooterLinks'
import { buttonClasses } from '@/components/ui/Button'
import { HelpButton } from '@/components/tour/HelpButton'
import { cn } from '@/lib/utils/cn'
import { PROFILE_HREF, activeStudentIndex, type StudentNav } from '@/lib/nav/studentNav'
import { STUDENT_NAV_ICONS } from './studentNavIcons'

interface Props {
  nav: StudentNav
  userName: string
  orgName: string | null
  /** Só para a bancada e os testes: nasce com a folha aberta. */
  initialOpen?: boolean
}

const SHEET_ID = 'aluno-mais-sheet'
// Folha e scrim terminam ACIMA da pílula (4rem + 0,5rem de margem + respiro).
const ABOVE_PILL = 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'

const ITEM_BASE =
  'relative z-10 flex h-full min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-medium transition-colors'

export function StudentBottomNav({ nav, userName, orgName, initialOpen = false }: Props) {
  const pathname = usePathname() ?? ''
  const [open, setOpen] = useState(initialOpen && nav.hasMore)

  // Fecha ao mudar de rota (e não na montagem: `initialOpen` precisa sobreviver ao 1º efeito).
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current !== pathname) {
      lastPath.current = pathname
      setOpen(false)
    }
  }, [pathname])

  // O Ajuda mora na folha e reabre o tutorial: a folha tem de sair da frente dos alvos.
  useEffect(() => {
    const fechar = () => flushSync(() => setOpen(false))
    window.addEventListener('tour:replay', fechar)
    return () => window.removeEventListener('tour:replay', fechar)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const columns = nav.bar.length + (nav.hasMore ? 1 : 0)
  const rawIndex = activeStudentIndex(nav, pathname)
  const activeIndex = open && nav.hasMore ? nav.bar.length : rawIndex
  const close = () => setOpen(false)

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-3 pb-safe">
      {open && nav.hasMore && (
        <>
          <div data-scrim aria-hidden onClick={close} className={cn('fixed inset-x-0 top-0 z-[55] bg-black/50', ABOVE_PILL)} />
          <div
            id={SHEET_ID}
            role="dialog"
            aria-label="Menu completo"
            className={cn(
              'fixed inset-x-2 z-[60] mx-auto flex max-h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] max-w-md flex-col rounded-3xl border border-surface-border bg-surface-card shadow-2xl animate-sheet-up motion-reduce:animate-none',
              ABOVE_PILL,
            )}
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-surface-border px-3 py-3">
              <Link
                href={PROFILE_HREF}
                onClick={close}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-surface-border bg-surface/60 px-3 py-2 transition-colors hover:bg-surface-border"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-white">{userName || 'Minha conta'}</span>
                  {orgName && <span className="block truncate text-xs text-slate-400">{orgName}</span>}
                  <span className="block truncate text-xs text-brand-400">Ver meu perfil</span>
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-slate-500" />
              </Link>
              <LogoutButton className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'shrink-0 text-red-300' })}>
                Sair
              </LogoutButton>
            </div>

            <div data-sheet-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
              <ul className="grid grid-cols-3 gap-2">
                {nav.more.map((item) => {
                  const Icon = STUDENT_NAV_ICONS[item.icon]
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
            </div>

            <div className="shrink-0 border-t border-surface-border px-3 py-3">
              <div className="flex items-center gap-2">
                <HelpButton variant="aluno" inline label="Ajuda" />
              </div>
              <LegalFooterLinks className="mt-3" />
            </div>
          </div>
        </>
      )}

      <nav
        aria-label="Menu do aplicativo"
        className={cn(
          'glass relative mx-auto mb-2 grid h-16 max-w-md rounded-full border border-white/[0.07] shadow-lg shadow-black/40',
          columns === 5 ? 'grid-cols-5' : columns === 4 ? 'grid-cols-4' : 'grid-cols-3',
        )}
      >
        {/* A pílula que desliza. O `p-1` mora nela (e não no nav) para a fração bater com as colunas. */}
        <span
          data-capsule
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-y-0 left-0 p-1 transition-transform duration-300 motion-reduce:transition-none',
            activeIndex === -1 && 'opacity-0',
          )}
          style={{ width: `${100 / columns}%`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)` }}
        >
          <span className="block h-full w-full rounded-full bg-brand-500/20 ring-1 ring-brand-500/30" />
        </span>

        {nav.bar.map((item, index) => {
          const Icon = STUDENT_NAV_ICONS[item.icon]
          const active = index === activeIndex
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={item.tour}
              data-active={active}
              aria-current={active ? 'page' : undefined}
              className={cn(ITEM_BASE, active ? 'text-brand-400' : 'text-slate-400 hover:text-white')}
            >
              <Icon aria-hidden className="h-5 w-5 shrink-0" />
              <span>{item.label}</span>
            </Link>
          )
        })}

        {nav.hasMore && (
          <button
            type="button"
            data-tour="tour-aluno-mais"
            data-active={activeIndex === nav.bar.length}
            aria-expanded={open}
            aria-controls={SHEET_ID}
            aria-haspopup="dialog"
            onClick={() => setOpen((v) => !v)}
            className={cn(ITEM_BASE, activeIndex === nav.bar.length ? 'text-brand-400' : 'text-slate-400 hover:text-white')}
          >
            <Ellipsis aria-hidden className="h-5 w-5 shrink-0" />
            <span>Mais</span>
          </button>
        )}
      </nav>
    </div>
  )
}
