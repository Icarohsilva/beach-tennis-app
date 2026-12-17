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
import { AVATAR_BUCKET as BUCKET, MAX_AVATAR_BYTES, ownAvatarPath, sniffAvatarType } from '@/lib/perfil/avatarRules'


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
