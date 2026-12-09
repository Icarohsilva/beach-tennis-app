// app/api/retrospectiva/card/[kind]/route.tsx
// PNG 1080x1920 de UM cartão da Retrospectiva, para o aluno (ou o dono) salvar e postar.
//
// `/api` está FORA do matcher do middleware (ver middleware.ts), então nada protege esta
// rota por fora: a autenticação é feita aqui, e é a PRIMEIRA coisa, antes de qualquer
// leitura. A URL nunca carrega id de aluno — o cartão é sempre o de quem está logado,
// vindo dos carregadores (que leem a identidade dos helpers memoizados de
// `lib/supabase/server.ts`). Mexer num parâmetro da URL não troca de quem é a imagem.
//
// Escopo: `?escopo=arena` pede o cartão da arena (só o dono); qualquer outro valor, ou
// nenhum, é o cartão do próprio aluno. Cada escopo só serve os `kind` do seu deck.
import { getAuthUser } from '@/lib/supabase/server'
import { renderCardImage } from '@/features/retrospectiva/cardImage'
import { loadMyRetro, loadOrgRetro, type ArenaBrand } from '@/features/retrospectiva/loaders'
import { logoBreaksSatori, rememberLogoBreaksSatori } from '@/features/retrospectiva/logo'
import type { RetroCard } from '@/lib/retrospectiva/cards'

// A fonte da Sora é lida do disco (fs): precisa de Node, não do Edge. E a resposta
// depende da sessão, então nunca é estática.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Mesmo teto da `/home` no caminho do OCR: a partida a frio do renderizador (Satori + o
// wasm do resvg) somada à leitura da arena inteira, no cartão do dono, passa do padrão.
export const maxDuration = 20

/**
 * Cabeçalhos da imagem, num lugar só para o cache não divergir entre os caminhos.
 * `private, max-age=60`: cache só do navegador de quem pediu, por um minuto, porque a
 * imagem é pessoal. E `Vary: Cookie`, porque a URL é a mesma para toda conta e toda
 * academia: a sessão e a academia ativa (ver `resolveActiveOrgForUser` em
 * `lib/supabase/server.ts`) moram em cookie. Sem o Vary, num celular compartilhado a conta
 * B recebia do cache o cartão da conta A, e quem troca de academia, o da anterior, por
 * até 60 s.
 */
const PNG_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'private, max-age=60',
  Vary: 'Cookie',
} as const

/**
 * Desenha o cartão e devolve os bytes do PNG.
 *
 * O ImageResponse é PREGUIÇOSO (desenha ao ler o corpo), então um erro do Satori só
 * aparece no `arrayBuffer()`, e por isso a leitura mora aqui dentro. A logo é enfeite,
 * mas é o único insumo que o Satori pode recusar por conteúdo: ele lança em SVG sem
 * `viewBox` nem largura e altura numéricas (`width="40px"` já não vale) e em PNG
 * corrompido, e `logo.ts` só confere o tipo e a assinatura. Falhou com logo → uma segunda
 * tentativa sem ela (nome da arena em texto); o cartão não pode sumir por causa da logo.
 *
 * Quando a segunda tentativa dá certo, ficou PROVADO que a logo era a causa, e ela é
 * lembrada por instância (`logo.ts`): os pedidos seguintes vão direto ao cartão sem logo,
 * em vez de desenhar duas vezes a cada cartão. Se as duas tentativas falham, a causa não
 * era a logo e nada é lembrado.
 */
async function renderPng(card: RetroCard, arena: ArenaBrand): Promise<ArrayBuffer> {
  const { logoUrl } = arena
  const semLogo = { ...arena, logoUrl: null }
  if (logoUrl && logoBreaksSatori(logoUrl)) {
    return (await renderCardImage(card, semLogo)).arrayBuffer()
  }
  try {
    return await (await renderCardImage(card, arena)).arrayBuffer()
  } catch (err) {
    if (!logoUrl) throw err
    console.error('[retrospectiva] renderização falhou com a logo; tentando sem ela', err)
    const png = await (await renderCardImage(card, semLogo)).arrayBuffer()
    rememberLogoBreaksSatori(logoUrl)
    return png
  }
}

function plain(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

export async function GET(req: Request, ctx: { params: { kind: string } }): Promise<Response> {
  try {
    // 1) Sem usuário não se lê nada: 401 antes de qualquer carregador. Dentro do try para
    // que um erro da leitura da sessão vire o nosso 500 (com `no-store`), não o do Next.
    const user = await getAuthUser()
    if (!user) return plain(401, 'Faça login para ver a sua retrospectiva.')

    // 2) Só o valor exato "arena" escolhe o escopo do dono.
    const ownerScope = new URL(req.url).searchParams.get('escopo') === 'arena'

    // 3) Cada escopo diz quem pode e o que existe.
    let deck: { cards: RetroCard[]; arena: ArenaBrand }
    if (ownerScope) {
      const retro = await loadOrgRetro()
      if (!retro) return plain(403, 'Só o dono da arena vê a retrospectiva da arena.')
      deck = { cards: retro.cards, arena: retro.arena }
    } else {
      const retro = await loadMyRetro()
      // Sem academia ativa, ou abaixo do mínimo de treinos: a imagem não existe.
      if (!retro || !retro.eligible) return plain(404, 'Retrospectiva não encontrada.')
      deck = { cards: retro.cards, arena: retro.arena }
    }

    // 4) O `kind` tem de estar no deck montado para ESTE escopo: cartão sem dado não
    // existe, e o do aluno não sai pelo escopo da arena (nem o contrário).
    const card = deck.cards.find((c) => c.kind === ctx.params.kind)
    if (!card) return plain(404, 'Cartão não encontrado.')

    // 5) Reembala com os NOSSOS cabeçalhos: o do ImageResponse é "public, immutable, 1 ano",
    // o oposto do que serve para uma imagem pessoal.
    const png = await renderPng(card, deck.arena)
    return new Response(png, { status: 200, headers: PNG_HEADERS })
  } catch (err) {
    // A causa vai para o log; o cliente recebe só uma frase genérica.
    console.error('[retrospectiva] falha ao gerar a imagem do cartão', err)
    return plain(500, 'Não foi possível gerar a imagem agora. Tente de novo em instantes.')
  }
}
