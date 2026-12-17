import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { isSettingsSlug, movedDestination } from '@/lib/admin/settingsNav'
import { requirePlatformAccess } from '@/lib/billing/guard'
import { renderSection } from '../sections'

export default async function ConfiguracoesSecao({ params }: { params: { secao: string } }) {
  await requirePlatformAccess() // gate de cobranca; ver lib/billing/guard.ts
  // Bloco que mudou de casa: link salvo ou PWA antigo segue para o lugar novo.
  const moved = movedDestination(params.secao)
  if (moved) redirect(moved)
  if (!isSettingsSlug(params.secao)) notFound()

  return (
    <>
      <Link href="/admin/configuracoes" className="mb-4 inline-flex min-h-[44px] items-center gap-1 text-sm text-slate-300 md:hidden">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Configurações
      </Link>
      {await renderSection(params.secao)}
    </>
  )
}
