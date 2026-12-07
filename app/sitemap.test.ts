// @vitest-environment node
import { describe, it, expect } from 'vitest'
import sitemap from './sitemap'
import robots from './robots'
import { LEGAL_DOCUMENTS } from '@/lib/legal/documents'

describe('sitemap.xml', () => {
  const urls = sitemap().map((e) => e.url)

  it('lista a landing, a vitrine de arenas e a criação de conta', () => {
    for (const path of ['/', '/arenas', '/criar-academia']) {
      expect(urls.some((u) => new URL(u).pathname === path), path).toBe(true)
    }
  })

  it('lista cada documento legal que existe', () => {
    for (const slug of Object.keys(LEGAL_DOCUMENTS)) {
      expect(urls.some((u) => u.endsWith(`/legal/${slug}`)), slug).toBe(true)
    }
  })

  it('não expõe área logada nem link de pagamento', () => {
    for (const u of urls) {
      expect(new URL(u).pathname).not.toMatch(/^\/(admin|super-admin|home|perfil|p\/|api)/)
    }
  })
})

describe('robots.txt', () => {
  const r = robots()
  const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules
  const disallow = ([] as string[]).concat(rule.disallow ?? [])

  it('aponta para o sitemap', () => {
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/)
  })

  it('barra o que é privado ou carrega credencial na URL', () => {
    // /p/<token> é link de pagamento de portador: indexar vazaria a cobrança.
    for (const path of ['/api/', '/admin', '/super-admin', '/home', '/p/']) {
      expect(disallow, path).toContain(path)
    }
  })

  it('não barra o site inteiro', () => {
    expect(disallow).not.toContain('/')
  })
})
