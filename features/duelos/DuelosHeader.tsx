// features/duelos/DuelosHeader.tsx
// Cabeçalho fixo das telas dos Duelos, no mesmo desenho do da Liga (`app/(dashboard)/liga/page.tsx`):
// só o título: Duelos é uma página própria (aba da barra), sem seletor com a Liga. As subtelas (novo,
// detalhe) trocam o título por um "voltar".
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { SectionHeader } from '@/components/ui/SectionHeader'

export function DuelosHeader({ back }: { back?: boolean }) {
  return (
    <div className="sticky top-0 z-10 border-b border-surface-border bg-surface px-4 py-3">
      {back ? (
        <Link href="/liga/duelos" className="inline-block">
          <Button tabIndex={-1} size="sm" variant="ghost">
            <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />
            Duelos
          </Button>
        </Link>
      ) : (
        <SectionHeader title="Duelos" />
      )}
    </div>
  )
}
