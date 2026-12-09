import Image from 'next/image'
import { BRAND } from '@/lib/brand'

interface Props {
  size?: 'sm' | 'md' | 'lg'
  variant?: 'full' | 'icon'
  /** Logo da academia (Supabase Storage). Quando presente, sobrescreve o logo da plataforma. */
  logoUrl?: string | null
  /** Nome da academia — usado como alt da logo. */
  orgName?: string
}

const textSizes = {
  sm: 'text-base',
  md: 'text-xl',
  lg: 'text-2xl',
}

// Tamanho do símbolo (px) por escala — casa com a altura da wordmark.
const symbolPx = {
  sm: 22,
  md: 30,
  lg: 40,
}

const SYMBOL = '/brand/arenahub-symbol-transparent.png'
// A cúpula é larga (512x214): a caixa segue a proporção, senão o object-contain a
// encolheria a um terço da altura da wordmark.
const SYMBOL_RATIO = 512 / 214

export function Logo({ size = 'md', variant = 'full', logoUrl, orgName }: Props) {
  const px = symbolPx[size]
  const symbolW = Math.round(px * 1.6)
  const symbolH = Math.round(symbolW / SYMBOL_RATIO)

  // Override por academia: renderiza a logo enviada, sem a wordmark da plataforma.
  if (logoUrl) {
    return (
      <Image
        src={logoUrl}
        alt={orgName ?? 'Logo'}
        width={px}
        height={px}
        priority
        unoptimized
        className="object-contain"
      />
    )
  }

  if (variant === 'icon') {
    return (
      <Image src={SYMBOL} alt={BRAND.name} width={symbolW} height={symbolH} priority className="object-contain" />
    )
  }

  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${textSizes[size]}`}>
      <Image src={SYMBOL} alt="" aria-hidden width={symbolW} height={symbolH} priority className="object-contain" />
      <span aria-label={BRAND.name}>
        <span className="text-white">{BRAND.wordmark.light}</span>
        <span className="text-brand-400">{BRAND.wordmark.gold}</span>
      </span>
    </span>
  )
}
