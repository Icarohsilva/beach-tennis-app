'use server'
// features/perfil/avatarActions.ts
// Foto de perfil: `profiles.avatar_url`, a mesma que o ranking, a busca, o convite e os confrontos dos
// Duelos mostram ("Sua foto" já consta como dado público no aceite). A identidade vem de
// `getAuthUser()`, nunca de parâmetro. O arquivo sobe pelo servidor (service role) para o bucket
// público `avatars` num nome aleatório `<id>/<uuid>.jpg`: sem policy de escrita para o navegador, e
// a URL antiga deixa de existir na troca (a foto velha é apagada).
//
// O tipo é conferido pelos BYTES, não pelo `file.type` que o navegador declara, porque o Satori (o
// cartão de compartilhar) recusa o que não decodifica, e porque o bucket é público: não vai ser
// hospedagem de arquivo qualquer. O navegador reduz para 512 px antes (`compressImage`), então o
// teto de 1 MB só barra o que fugiu disso.
import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createAdminClient, getAuthUser } from '@/lib/supabase/server'

export const MAX_AVATAR_BYTES = 1024 * 1024
const BUCKET = 'avatars'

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

function refresh() {
  revalidatePath('/perfil', 'layout')
  revalidatePath('/liga/duelos', 'layout')
}

export async function uploadMyAvatar(formData: FormData): Promise<{ error?: string; url?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login de novo para trocar a foto.' }

  const file = formData.get('avatar')
  if (!(file instanceof File) || file.size === 0) return { error: 'Escolha uma foto.' }
  if (file.size > MAX_AVATAR_BYTES) return { error: 'A foto deve ter no máximo 1 MB.' }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = sniffAvatarType(bytes)
  if (!type) return { error: 'Use uma foto JPEG, PNG ou WebP.' }

  const admin = createAdminClient()
  const { data: current } = await admin.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle()

  const path = `${user.id}/${randomUUID()}.${type.ext}`
  const { error: upErr } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: type.mime, upsert: false })
  if (upErr) return { error: 'Não foi possível enviar a foto. Tente de novo.' }

  const url = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  const { error: dbErr } = await admin.from('profiles').update({ avatar_url: url }).eq('id', user.id)
  if (dbErr) {
    await admin.storage.from(BUCKET).remove([path]) // não deixa arquivo órfão
    return { error: 'Não foi possível salvar a foto. Tente de novo.' }
  }

  const old = ownAvatarPath((current as { avatar_url: string | null } | null)?.avatar_url, user.id)
  if (old && old !== path) await admin.storage.from(BUCKET).remove([old]) // a foto antiga sai do ar
  refresh()
  return { url }
}

export async function removeMyAvatar(): Promise<{ error?: string }> {
  const user = await getAuthUser()
  if (!user) return { error: 'Faça login de novo para remover a foto.' }
  const admin = createAdminClient()
  const { data: current } = await admin.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle()
  const { error } = await admin.from('profiles').update({ avatar_url: null }).eq('id', user.id)
  if (error) return { error: 'Não foi possível remover a foto.' }
  const old = ownAvatarPath((current as { avatar_url: string | null } | null)?.avatar_url, user.id)
  if (old) await admin.storage.from(BUCKET).remove([old])
  refresh()
  return {}
}
