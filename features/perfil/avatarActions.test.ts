import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = {
  user: { id: 'u1' } as { id: string } | null,
  avatar: null as string | null,
  uploaded: [] as string[],
  removed: [] as string[],
  uploadFails: false,
  updateFails: false,
}
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  getAuthUser: async () => state.user,
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { avatar_url: state.avatar } }) }) }),
      update: (v: { avatar_url: string | null }) => ({
        eq: async () => {
          if (state.updateFails) return { error: { message: 'x' } }
          state.avatar = v.avatar_url
          return { error: null }
        },
      }),
    }),
    storage: {
      from: () => ({
        upload: async (path: string) => {
          if (state.uploadFails) return { error: { message: 'x' } }
          state.uploaded.push(path)
          return { error: null }
        },
        remove: async (paths: string[]) => {
          state.removed.push(...paths)
          return { error: null }
        },
        getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/avatars/${p}` } }),
      }),
    },
  }),
}))

import { uploadMyAvatar, removeMyAvatar } from './avatarActions'
import { sniffAvatarType, ownAvatarPath } from '@/lib/perfil/avatarRules'

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])
const fd = (bytes: Uint8Array, name = 'a.jpg') => {
  const f = new FormData()
  f.set('avatar', new File([bytes as BlobPart], name, { type: 'image/jpeg' }))
  return f
}

beforeEach(() => {
  Object.assign(state, { user: { id: 'u1' }, avatar: null, uploaded: [], removed: [], uploadFails: false, updateFails: false })
})

describe('sniffAvatarType', () => {
  it('reconhece JPEG, PNG e WebP pelos bytes e recusa o resto', () => {
    expect(sniffAvatarType(JPEG)?.ext).toBe('jpg')
    expect(sniffAvatarType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))?.ext).toBe('png')
    expect(sniffAvatarType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))?.ext).toBe('webp')
    expect(sniffAvatarType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull()
    expect(sniffAvatarType(new Uint8Array([]))).toBeNull()
  })
})

describe('ownAvatarPath', () => {
  it('só devolve caminho do próprio bucket e da própria pessoa', () => {
    const own = 'https://x.supabase.co/storage/v1/object/public/avatars/u1/abc.jpg?v=1'
    expect(ownAvatarPath(own, 'u1')).toBe('u1/abc.jpg')
    expect(ownAvatarPath(own, 'u2')).toBeNull()
    expect(ownAvatarPath('https://x.supabase.co/storage/v1/object/public/org-logos/u1/a.png', 'u1')).toBeNull()
    expect(ownAvatarPath('https://evil.com/u1/a.jpg', 'u1')).toBeNull()
    expect(ownAvatarPath(null, 'u1')).toBeNull()
  })
})

describe('uploadMyAvatar', () => {
  it('sem sessão não grava nada', async () => {
    state.user = null
    expect((await uploadMyAvatar(fd(JPEG))).error).toMatch(/login/)
    expect(state.uploaded).toEqual([])
  })

  it('grava com nome aleatório na pasta da pessoa e salva a URL', async () => {
    const r = await uploadMyAvatar(fd(JPEG))
    expect(r.error).toBeUndefined()
    expect(state.uploaded).toHaveLength(1)
    expect(state.uploaded[0]).toMatch(/^u1\/[0-9a-f-]{36}\.jpg$/)
    expect(state.avatar).toBe(r.url)
  })

  it('troca apaga a foto antiga, mas nunca a de outro dono', async () => {
    state.avatar = 'https://x.supabase.co/storage/v1/object/public/avatars/u1/old.jpg'
    await uploadMyAvatar(fd(JPEG))
    expect(state.removed).toEqual(['u1/old.jpg'])
    state.removed = []
    state.avatar = 'https://x.supabase.co/storage/v1/object/public/avatars/u9/old.jpg'
    await uploadMyAvatar(fd(JPEG))
    expect(state.removed).toEqual([])
  })

  it('recusa arquivo grande, vazio e o que não é imagem (mesmo com nome .jpg)', async () => {
    expect((await uploadMyAvatar(fd(new Uint8Array(1024 * 1024 + 1)))).error).toMatch(/1 MB/)
    expect((await uploadMyAvatar(new FormData())).error).toMatch(/Escolha/)
    expect((await uploadMyAvatar(fd(new TextEncoder().encode('<svg/>'), 'a.jpg'))).error).toMatch(/JPEG/)
    expect(state.uploaded).toEqual([])
  })

  it('falha ao salvar a URL desfaz o arquivo enviado', async () => {
    state.updateFails = true
    const r = await uploadMyAvatar(fd(JPEG))
    expect(r.error).toBeDefined()
    expect(state.removed).toEqual(state.uploaded)
  })
})

describe('removeMyAvatar', () => {
  it('zera a coluna e apaga o arquivo próprio', async () => {
    state.avatar = 'https://x.supabase.co/storage/v1/object/public/avatars/u1/a.jpg'
    expect(await removeMyAvatar()).toEqual({})
    expect(state.avatar).toBeNull()
    expect(state.removed).toEqual(['u1/a.jpg'])
  })
})
