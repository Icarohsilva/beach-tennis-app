'use client'

// Lista das seções de Configurações. No celular é o índice (cada linha abre uma tela); no
// computador é o sub-menu à esquerda do bloco. Alvos de 44px+ e `min-w-0` no texto: com
// `truncate`/rótulo longo sem ele a linha empurra o chevron para fora aos 320px.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils/cn'
import { DEFAULT_SETTINGS_SLUG, SETTINGS_GROUPS, isSettingsSlug } from '@/lib/admin/settingsNav'

interface Props {
  /** No índice do computador o primeiro bloco aparece aberto, então a lista o destaca. */
  highlightDefault?: boolean
}

export function SettingsNavList({ highlightDefault = false }: Props) {
  const pathname = usePathname() ?? ''
  const last = pathname.split('/').filter(Boolean).pop() ?? ''
  const active = isSettingsSlug(last) ? last : highlightDefault ? DEFAULT_SETTINGS_SLUG : null

  return (
    <nav aria-label="Seções das configurações" className="space-y-5">
      {SETTINGS_GROUPS.map((group) => (
        <div key={group.title}>
          <h2 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {group.title}
          </h2>
          <ul className="space-y-2">
            {group.items.map((item) => {
              const isActive = item.slug === active
              return (
                <li key={item.slug}>
                  <Link
                    href={`/admin/configuracoes/${item.slug}`}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex min-h-[56px] items-center gap-3 rounded-xl border px-3 py-2 transition-colors',
                      isActive
                        ? 'border-brand-500/60 bg-brand-500/10 text-white'
                        : 'border-surface-border bg-surface-card text-slate-200 hover:bg-surface-border',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-tight">{item.label}</span>
                      <span className="block text-xs leading-tight text-slate-400">{item.hint}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
