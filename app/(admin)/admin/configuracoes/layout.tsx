import { requireOwner } from '@/lib/supabase/server'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { SettingsNavList } from './SettingsNavList'
import { MovedNotice } from './MovedNotice'

// Computador: sub-menu à esquerda e o bloco à direita. Celular: só o bloco (a lista é o índice,
// `page.tsx`), então o sub-menu fica `hidden md:block`.
export default async function ConfiguracoesLayout({ children }: { children: React.ReactNode }) {
  await requirePlatformAccess()
  await requireOwner()
  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold text-white">Configurações</h1>
      <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-[16rem,minmax(0,1fr)]">
        <aside className="hidden space-y-6 md:block">
          <SettingsNavList highlightDefault />
          <MovedNotice />
        </aside>
        <div className="min-w-0 max-w-lg">{children}</div>
      </div>
    </div>
  )
}
