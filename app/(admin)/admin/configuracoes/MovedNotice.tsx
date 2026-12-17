// Aviso temporário no fim da lista: cinco blocos saíram daqui para a tela a que pertencem, e
// quem sabia o caminho antigo ficaria procurando. REMOVER quando a base já conhecer os novos
// caminhos (alguns meses); `MOVED_SETTINGS` continua servindo aos redirects de link salvo.
import Link from 'next/link'
import { MOVED_SETTINGS } from '@/lib/admin/settingsNav'
import { buttonClasses } from '@/components/ui/Button'

export function MovedNotice() {
  return (
    <section className="rounded-xl border border-surface-border bg-surface-card/60 p-3">
      <h2 className="text-sm font-semibold text-white">Mudou de lugar</h2>
      <p className="mt-1 text-xs text-slate-400">
        Estes ajustes agora ficam na tela a que pertencem:
      </p>
      <ul className="mt-3 space-y-2">
        {MOVED_SETTINGS.map((m) => (
          <li key={m.slug}>
            <Link href={m.href} className={buttonClasses({ variant: 'ghost', className: 'min-h-[44px] w-full justify-start text-left' })}>
              <span className="min-w-0 flex-1 break-words">{m.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
