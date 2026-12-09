// app/layout.tsx
import type { Metadata, Viewport } from 'next'
import { Inter, Sora } from 'next/font/google'
import './globals.css'
import { CookieBanner } from '@/components/ui/CookieBanner'
import { Suspense } from 'react'
import { VersionGate } from '@/components/pwa/VersionGate'
import { BrandSplash } from '@/components/pwa/BrandSplash'
import { SPLASH_SCRIPT } from '@/lib/pwa/splash'
import { NavigationProgress } from '@/components/ui/NavigationProgress'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const sora = Sora({ subsets: ['latin'], weight: ['400', '600', '700', '800'], variable: '--font-sora' })

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://arenahub.website'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'ArenaOrbi | Gestão para arenas e academias de esporte',
  description:
    'Aulas, turmas, créditos, check-in e pagamentos para academias, escolas esportivas e estúdios. 1º mês grátis.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ArenaOrbi',
  },
  openGraph: {
    title: 'ArenaOrbi | Gestão para arenas e academias de esporte',
    description:
      'Aulas, turmas, créditos, check-in e pagamentos para academias, escolas esportivas e estúdios. 1º mês grátis.',
    url: SITE_URL,
    siteName: 'ArenaOrbi',
    images: ['/og.png?v=2'],
    locale: 'pt_BR',
    type: 'website',
  },
  // Card grande no X/Twitter — usado em campanhas e ao colar o link na rede.
  twitter: {
    card: 'summary_large_image',
    title: 'ArenaOrbi | Gestão para arenas e academias de esporte',
    description:
      'Aulas, turmas, créditos, check-in e pagamentos para academias, escolas esportivas e estúdios. 1º mês grátis.',
    images: ['/og.png?v=2'],
  },
}

export const viewport: Viewport = {
  themeColor: '#0b1b33',
  // viewport-fit=cover: sem ele env(safe-area-inset-*) resolve 0 e o `pb-safe` da
  // BottomNav e dos modais bottom-sheet não tem efeito nenhum. Com ele, o conteúdo
  // passa a poder ir até a borda, então quem é fixo no rodapé precisa do padding
  // seguro — é o par que faz o indicador de home do iPhone não cobrir a navegação.
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${inter.className} ${inter.variable} ${sora.variable}`}>
        {/* Decide, antes do primeiro desenho, se a abertura animada aparece (app instalado,
            uma vez por sessão). Põe `data-splash` no <html>, daí o suppressHydrationWarning. */}
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
        {/* beforeinstallprompt dispara antes de o React hidratar e, sem
            preventDefault, o navegador consome o evento. Este script roda na
            análise do HTML e guarda o evento para o InstallGate usar depois. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__arenahubInstallEvent=e;window.dispatchEvent(new Event('arenahub:installable'))});",
          }}
        />
        {/* useSearchParams exige Suspense; fallback null para não atrasar a página. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <BrandSplash />
        {children}
        <CookieBanner />
        {/* No layout raiz porque é o único ponto que cobre os quatro grupos de rota
            (aluno, admin, público e super-admin) de uma vez. */}
        <VersionGate />
      </body>
    </html>
  )
}
