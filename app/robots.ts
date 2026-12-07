// app/robots.ts
import type { MetadataRoute } from 'next'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://arenahub.website'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Área logada e API não têm o que indexar. /p/<token> é link de pagamento
      // de portador (quem tem o link paga a inscrição): indexar vazaria cobrança.
      disallow: ['/api/', '/admin', '/super-admin', '/home', '/perfil', '/p/', '/login', '/nova-senha'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
