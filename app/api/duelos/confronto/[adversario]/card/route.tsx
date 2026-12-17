// app/api/duelos/confronto/[adversario]/card/route.tsx
// PNG 1080x1920 do confronto direto do usuário LOGADO contra um adversário, para postar.
//
// `/api` está fora do matcher do middleware: a autenticação é a PRIMEIRA coisa aqui (401 antes
// de qualquer leitura). A identidade de "você" vem da sessão, nunca da URL; o id do adversário
// passa por `isUuid` e sem confronto confirmado (ou adversário que saiu dos Duelos) é 404, o
// mesmo critério da página, para a imagem não confirmar que a pessoa existe.
import { getAuthUser, createAdminClient } from '@/lib/supabase/server'
import { getHeadToHead } from '@/features/duelos/rankingQueries'
import { renderConfrontoImage, type ConfrontoCardData } from '@/features/duelos/confrontoCardImage'
import { isUuid } from '@/lib/duelos/ids'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 20

// Imagem pessoal: cache só do navegador e `Vary: Cookie` (a URL é a mesma para toda conta).
const PNG_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'private, max-age=60',
  Vary: 'Cookie',
} as const

function plain(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

/** O ImageResponse é preguiçoso: o erro do Satori só aparece ao ler o corpo. Foto recusada → de novo sem fotos. */
async function renderPng(data: ConfrontoCardData): Promise<ArrayBuffer> {
  try {
    return await (await renderConfrontoImage(data)).arrayBuffer()
  } catch (err) {
    console.error('[duelos] confronto: renderização falhou com as fotos; tentando sem elas', err)
    return (await renderConfrontoImage(data, { withPhotos: false })).arrayBuffer()
  }
}

export async function GET(_req: Request, ctx: { params: { adversario: string } }): Promise<Response> {
  try {
    const user = await getAuthUser()
    if (!user) return plain(401, 'Faça login para ver o seu confronto.')
    if (!isUuid(ctx.params.adversario)) return plain(404, 'Confronto não encontrado.')

    const h2h = await getHeadToHead(user.id, ctx.params.adversario)
    if (!h2h) return plain(404, 'Confronto não encontrado.')

    const { data: me } = await createAdminClient()
      .from('profiles')
      .select('full_name, avatar_url')
      .eq('id', user.id)
      .maybeSingle()

    const png = await renderPng({
      me: { name: me?.full_name?.trim() || 'Você', avatarUrl: me?.avatar_url ?? null },
      opponent: { name: h2h.opponent.name, avatarUrl: h2h.opponent.avatarUrl },
      wins: h2h.wins,
      losses: h2h.losses,
    })
    return new Response(png, { status: 200, headers: PNG_HEADERS })
  } catch (err) {
    console.error('[duelos] falha ao gerar a imagem do confronto', err)
    return plain(500, 'Não foi possível gerar a imagem agora. Tente de novo em instantes.')
  }
}
