// Lista do Perfil: cada linha abre uma tela (`/perfil/<slug>`). Sem estado e sem hook, então roda
// no servidor. `min-w-0` no texto e `shrink-0` no valor/chevron: sem eles um rótulo longo
// empurra o chevron para fora da tela aos 320px.
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { ProfileGroup, ProfileSlug } from '@/lib/perfil/profileNav'

interface Props {
  groups: ProfileGroup[]
  /** Valor curto à direita da linha ("12 créditos"), só onde ajuda. */
  values?: Partial<Record<ProfileSlug, string>>
}

export function ProfileList({ groups, values = {} }: Props) {
  return (
    <div className="space-y-5">
      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</h2>
          <ul className="space-y-2">
            {group.items.map((item) => (
              <li key={item.slug}>
                <Link
                  href={`/perfil/${item.slug}`}
                  className="flex min-h-[56px] items-center gap-3 rounded-xl border border-surface-border bg-surface-card px-3 py-2 text-slate-200 transition-colors hover:bg-surface-border"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-tight">{item.label}</span>
                    <span className="block text-xs leading-tight text-slate-400">{item.hint}</span>
                  </span>
                  {values[item.slug] && (
                    <span data-valor className="max-w-[40%] shrink-0 text-right text-xs font-medium text-brand-400">{values[item.slug]}</span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
