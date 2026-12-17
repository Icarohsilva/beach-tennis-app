// lib/perfil/avatarRules.ts
// Regras puras da foto de perfil. Fora de `features/perfil/avatarActions.ts` porque arquivo
// 'use server' só pode exportar funções assíncronas.

export const MAX_AVATAR_BYTES = 1024 * 1024
export const AVATAR_BUCKET = 'avatars'
const BUCKET = AVATAR_BUCKET

type AvatarType = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' }

/** Tipo pela assinatura dos bytes; `null` se não for JPEG, PNG nem WebP. */
export function sniffAvatarType(b: Uint8Array): AvatarType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' }
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return { mime: 'image/webp', ext: 'webp' }
  }
  return null
}

/** Caminho do objeto a partir da URL pública, só se for do nosso bucket e da própria pessoa. */
export function ownAvatarPath(url: string | null | undefined, userId: string): string | null {
  if (!url) return null
  const marker = `/storage/v1/object/public/${BUCKET}/`
  const i = url.indexOf(marker)
  if (i < 0) return null
  const path = decodeURIComponent(url.slice(i + marker.length).split('?')[0])
  return path.startsWith(`${userId}/`) && !path.includes('..') ? path : null
}

