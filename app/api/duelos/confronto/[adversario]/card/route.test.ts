// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = { user: { id: 'me' } as { id: string } | null, h2h: null as unknown }
vi.mock('@/lib/supabase/server', () => ({
  getAuthUser: async () => state.user,
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Eu', avatar_url: null } }) }) }) }),
  }),
}))
vi.mock('@/features/duelos/rankingQueries', () => ({ getHeadToHead: async () => state.h2h }))

import { GET } from './route'

const ID = '11111111-1111-4111-8111-111111111111'
const call = (id: string) => GET(new Request('http://x/api'), { params: { adversario: id } })

beforeEach(() => {
  state.user = { id: 'me' }
  state.h2h = { opponent: { id: ID, name: 'Rafa', avatarUrl: null }, wins: 3, losses: 1, games: [] }
})

describe('GET /api/duelos/confronto/[adversario]/card', () => {
  it('401 sem sessão', async () => {
    state.user = null
    expect((await call(ID)).status).toBe(401)
  })
  it('404 para id que não é uuid e para confronto inexistente', async () => {
    expect((await call('abc')).status).toBe(404)
    state.h2h = null
    expect((await call(ID)).status).toBe(404)
  })
  it('200 com PNG privado e Vary: Cookie', async () => {
    const res = await call(ID)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('image/png')
    expect(res.headers.get('Cache-Control')).toBe('private, max-age=60')
    expect(res.headers.get('Vary')).toBe('Cookie')
  }, 30_000)
})
