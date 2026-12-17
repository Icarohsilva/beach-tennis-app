import { DEFAULT_SETTINGS_SLUG } from '@/lib/admin/settingsNav'
import { SettingsNavList } from './SettingsNavList'
import { MovedNotice } from './MovedNotice'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { renderSection } from './sections'

// Celular: o índice é a lista (cada linha abre uma tela). Computador: o sub-menu já está no
// layout, então o índice mostra o primeiro bloco. Um `redirect` não serviria: ele não enxerga
// o breakpoint, e o celular perderia a lista.
export default async function ConfiguracoesIndex() {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  return (
    <>
      <div className="md:hidden">
        <p className="mb-5 text-sm text-slate-400">Parâmetros da academia</p>
        <SettingsNavList />
        <div className="mt-6">
          <MovedNotice />
        </div>
      </div>
      <div className="hidden md:block">{await renderSection(DEFAULT_SETTINGS_SLUG)}</div>
    </>
  )
}
