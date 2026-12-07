// app/sitemap.ts
import type { MetadataRoute } from 'next'
import { LEGAL_DOCUMENTS } from '@/lib/legal/documents'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://arenahub.website'

// Só o que é público e estável: a landing, a vitrine de arenas, a criação de
// conta e os documentos legais. Página de arena individual fica de fora de
// propósito: nasce e some com o cadastro de cada academia e exigiria consulta
// ao banco a cada rastreamento; entra aqui quando valer o custo.
export default function sitemap(): MetadataRoute.Sitemap {
  const fixas = [
    { path: '/', priority: 1, changeFrequency: 'weekly' as const },
    { path: '/arenas', priority: 0.8, changeFrequency: 'daily' as const },
    { path: '/criar-academia', priority: 0.9, changeFrequency: 'monthly' as const },
  ]
  const legais = Object.keys(LEGAL_DOCUMENTS).map((slug) => ({
    path: `/legal/${slug}`,
    priority: 0.3,
    changeFrequency: 'yearly' as const,
  }))
  return [...fixas, ...legais].map(({ path, priority, changeFrequency }) => ({
    url: `${SITE_URL}${path === '/' ? '' : path}`,
    changeFrequency,
    priority,
  }))
}
