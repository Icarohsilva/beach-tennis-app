// features/retrospectiva/cardImage.tsx
// Desenha um `RetroCard` como PNG 1080x1920 (proporção do Stories do Instagram).
//
// É a MESMA lista de `RetroCard` que a tela mostra, então o número do cartão e o da
// imagem nunca divergem. Este módulo não recebe id nem nome de aluno: o que entra é o
// cartão (já sem identidade) e a marca da arena. `ArenaBrand` vem só como tipo, para a
// renderização não puxar o cliente do Supabase.
//
// O Satori (por baixo do next/og) entende só um subconjunto de CSS: estilo em linha,
// flexbox, e todo elemento com mais de um filho precisa de `display: 'flex'`. Daí os
// estilos repetidos abaixo — não há Tailwind nem classe aqui dentro.
import { ImageResponse } from 'next/og'
import { BRAND } from '@/lib/brand'
import type { RetroCard, RetroStat } from '@/lib/retrospectiva/cards'
import { SYMBOL_DATA_URI, SYMBOL_HEIGHT, SYMBOL_WIDTH } from './brandMark'
import { ellipsize } from './ellipsize'
import { loadSoraFonts, type SoraFont } from './fonts'
import { loadLogoDataUri } from './logo'
import type { ArenaBrand } from './loaders'

export const WIDTH = 1080
export const HEIGHT = 1920
/**
 * Zona segura do Stories: a barra de perfil em cima e o campo de resposta embaixo
 * cobrem cerca de 250 px de cada lado. Tudo que importa fica entre eles.
 */
export const SAFE_Y = 250
export const PAD_X = 90
/** Largura útil do cartão (entre as margens). Exportada para o teste do corte. */
export const CONTENT_WIDTH = WIDTH - PAD_X * 2

// Paleta fixa da identidade da PLATAFORMA (azul-marinho e areia da logo). O cartão é da
// ArenaOrbi: a cor de marca da arena cliente (`organizations.brand_color`) NÃO entra aqui,
// só o nome e a logo dela. Trocar a cor da arena nas configurações não muda a imagem.
export const NAVY = '#0b1b33'
/** Fim do degradê e brilho do canto: o fundo fica no azul, nunca dourado nem cinza. */
export const NAVY_DEEP = '#16305a'
export const NAVY_GLOW = '#3466aa'
export const SAND_LIGHT = '#F3EDE2'
export const SAND_GOLD = '#D9B98C'

/** Altura do cabeçalho SEM logo: só o nome da arena, numa linha. */
const LOGO_HEIGHT = 120
/**
 * Com logo, o cabeçalho é a logo EM CIMA e o nome da arena embaixo dela. Os três números abaixo
 * foram medidos no pior caso do cartão (o `resumo` com nome de 60 letras): o cabeçalho cresceu
 * ~16 px sobre o de só nome, e ainda sobram ~26 px entre a última linha e o rodapé, contra ~29
 * sem logo (o teste "não encosta no rodapé" mede isso nos pixels, com e sem logo). Aumentar qualquer um pede
 * medir de novo: o cartão cheio perderia a última linha SEM erro nenhum.
 */
const MARK_LOGO_HEIGHT = 88
const MARK_NAME_GAP = 10

/** Altura do símbolo da plataforma no rodapé; a largura sai da proporção do arquivo. */
const FOOTER_SYMBOL_HEIGHT = 64
const FOOTER_SYMBOL_WIDTH = Math.round((FOOTER_SYMBOL_HEIGHT * SYMBOL_WIDTH) / SYMBOL_HEIGHT)

/** Hex "#rrggbb" + opacidade → "rgba(r, g, b, a)" (o Satori não lê hex com alfa). */
export function withAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Tamanho da manchete conforme o comprimento: "Meu 2026 na <arena>" pode passar de 70 letras. */
function headlineSize(text: string): number {
  if (text.length <= 26) return 104
  if (text.length <= 46) return 84
  return 68
}

/**
 * A zona segura tem 1.420 px de altura, e quatro estatísticas empilhadas, a manchete
 * e a nota têm de caber nela. Por isso o aperto cresce com a quantidade: cada degrau
 * diz o tamanho do número, do rótulo, o respiro entre estatísticas e o teto da manchete.
 * Foi medido renderizando o pior caso de cada degrau (manchete de 4 linhas com o nome
 * de arena de 60 letras, ou o nome de uma turma quebrando em duas linhas).
 */
const DENSITY = {
  1: { value: 230, label: 46, gap: 0, headlineCap: 104 },
  2: { value: 168, label: 44, gap: 40, headlineCap: 96 },
  3: { value: 112, label: 38, gap: 28, headlineCap: 76 },
  4: { value: 92, label: 34, gap: 22, headlineCap: 72 },
} as const
type DensityStep = keyof typeof DENSITY

function densityFor(count: number): (typeof DENSITY)[DensityStep] {
  return DENSITY[Math.min(Math.max(count, 1), 4) as DensityStep]
}

/**
 * Tamanho do número em destaque: o teto do degrau, reduzido quando o valor é comprido.
 * A Sora 800 é larga (~0,66 em por letra), e "quarta-feira" ou o nome de uma turma não
 * podem passar da largura útil. Abaixo do piso o valor quebra em mais de uma linha.
 */
const STAT_MIN_SIZE = 56
function statValueSize(base: number, value: string): number {
  const fit = Math.floor(CONTENT_WIDTH / (Math.max(value.length, 1) * 0.66))
  return Math.max(STAT_MIN_SIZE, Math.min(base, fit))
}

/** Corpo do nome da arena no cabeçalho (sem logo). Exportado para o teste do corte. */
export const ARENA_NAME_SIZE = 42
/** Corpo do nome da arena quando ele vem embaixo da logo. Exportado para o teste do corte. */
export const ARENA_NAME_SIZE_WITH_LOGO = 32

function StatBlock({
  stat,
  count,
  first,
  accent,
}: {
  stat: RetroStat
  count: number
  first: boolean
  accent: string
}) {
  const d = densityFor(count)
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        marginTop: first ? 0 : d.gap,
        paddingTop: first ? 0 : d.gap,
        borderTop: first ? '0px solid transparent' : `2px solid ${withAlpha(SAND_LIGHT, 0.14)}`,
      }}
    >
      <div
        style={{
          display: 'flex',
          fontFamily: 'Sora',
          fontWeight: 800,
          fontSize: statValueSize(d.value, stat.value),
          lineHeight: 1.05,
          color: accent,
          wordBreak: 'break-word',
        }}
      >
        {stat.value}
      </div>
      <div
        style={{
          display: 'flex',
          fontFamily: 'Sora',
          fontWeight: 600,
          fontSize: d.label,
          lineHeight: 1.2,
          marginTop: 8,
          color: withAlpha(SAND_LIGHT, 0.82),
        }}
      >
        {stat.label}
      </div>
    </div>
  )
}

/**
 * Nome da arena numa linha só, cortado pela largura REAL da fonte. Nome de 60 letras não cabe em
 * 900 px: uma linha só, cortada, em vez de quebrar e empurrar o conteúdo para fora da zona
 * segura. Quem corta de verdade é `ellipsize` (largura real da fonte + folga): o `textOverflow`
 * do Satori deixa as reticências fora da caixa. As três linhas de `overflow` são só a rede.
 */
function ArenaName({ name, size, style }: { name: string; size: number; style?: Record<string, string | number> }) {
  return (
    <div
      style={{
        display: 'flex',
        width: CONTENT_WIDTH,
        fontFamily: 'Sora',
        fontWeight: 600,
        fontSize: size,
        color: SAND_LIGHT,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        ...style,
      }}
    >
      {ellipsize(name, size, CONTENT_WIDTH)}
    </div>
  )
}

/**
 * Cabeçalho do cartão. Com logo: a logo da arena em cima e o nome dela embaixo. Sem logo (a
 * arena não cadastrou, ou a logo falhou): só o nome, como antes.
 */
function ArenaMark({ arena, logo }: { arena: ArenaBrand; logo: string | null }) {
  if (logo) {
    // Só a altura é fixa: o Satori deriva a largura da proporção da imagem, e a logo
    // fica alinhada à esquerda como o resto. `maxWidth` + `contain` encolhem a muito
    // larga em vez de deixá-la vazar da zona segura. (Com largura E altura fixas o
    // Satori centraliza a logo: ele ignora `objectPosition`.)
    return (
      <div style={{ display: 'flex', flexDirection: 'column', width: CONTENT_WIDTH }}>
        <div style={{ display: 'flex', width: CONTENT_WIDTH, height: MARK_LOGO_HEIGHT }}>
          {/* Satori desenha <img> com data URI; next/image não existe aqui. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logo}
            alt={arena.name}
            height={MARK_LOGO_HEIGHT}
            style={{ height: MARK_LOGO_HEIGHT, maxWidth: CONTENT_WIDTH, objectFit: 'contain' }}
          />
        </div>
        <ArenaName
          name={arena.name}
          size={ARENA_NAME_SIZE_WITH_LOGO}
          style={{ marginTop: MARK_NAME_GAP, lineHeight: 1.2 }}
        />
      </div>
    )
  }
  return <ArenaName name={arena.name} size={ARENA_NAME_SIZE} style={{ height: LOGO_HEIGHT, alignItems: 'center' }} />
}

/**
 * Assinatura da plataforma no rodapé: símbolo, nome e slogan. A imagem circula no Stories
 * e no WhatsApp sem a tela do app em volta, então é ela que diz de onde o cartão veio.
 */
export function BrandFooter() {
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {/* Satori desenha <img> com data URI; next/image não existe aqui. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SYMBOL_DATA_URI}
        alt=""
        width={FOOTER_SYMBOL_WIDTH}
        height={FOOTER_SYMBOL_HEIGHT}
        style={{ width: FOOTER_SYMBOL_WIDTH, height: FOOTER_SYMBOL_HEIGHT }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 24 }}>
        <div style={{ display: 'flex' }}>
          <div style={{ display: 'flex', fontFamily: 'Sora', fontWeight: 800, fontSize: 46, lineHeight: 1.1, color: SAND_LIGHT }}>
            {BRAND.wordmark.light}
          </div>
          <div style={{ display: 'flex', fontFamily: 'Sora', fontWeight: 800, fontSize: 46, lineHeight: 1.1, color: SAND_GOLD }}>
            {BRAND.wordmark.gold}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 4,
            fontFamily: 'Sora',
            fontWeight: 600,
            fontSize: 25,
            lineHeight: 1.2,
            color: withAlpha(SAND_LIGHT, 0.72),
          }}
        >
          {BRAND.slogan}
        </div>
      </div>
    </div>
  )
}

function cardTree(card: RetroCard, arena: ArenaBrand, logo: string | null) {
  const accent = SAND_GOLD
  const count = card.stats.length

  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        width: WIDTH,
        height: HEIGHT,
        paddingTop: SAFE_Y,
        paddingBottom: SAFE_Y,
        paddingLeft: PAD_X,
        paddingRight: PAD_X,
        overflow: 'hidden',
        backgroundColor: NAVY,
        // Duas camadas: um brilho azul no canto de cima e o degradê do azul-marinho
        // para um azul mais claro embaixo. (Brilho de areia sobre o marinho sai cinza.)
        backgroundImage: `radial-gradient(circle at 100% 0%, ${withAlpha(NAVY_GLOW, 0.4)} 0%, ${withAlpha(NAVY_GLOW, 0)} 60%), linear-gradient(170deg, ${NAVY} 0%, ${NAVY} 42%, ${NAVY_DEEP} 100%)`,
        fontFamily: 'Sora',
      }}
    >
      <ArenaMark arena={arena} logo={logo} />

      {/* `minHeight: 0` + `overflow: hidden`: se um dia o conteúdo passar da zona segura,
          ele é cortado aqui em vez de atropelar a logo e o rodapé. */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          flexShrink: 1,
          minHeight: 0,
          overflow: 'hidden',
          justifyContent: 'center',
          paddingTop: 24,
          paddingBottom: 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            fontFamily: 'Sora',
            fontWeight: 600,
            fontSize: 38,
            letterSpacing: 6,
            textTransform: 'uppercase',
            color: accent,
          }}
        >
          {card.eyebrow}
        </div>
        <div
          style={{
            display: 'flex',
            width: 112,
            height: 8,
            borderRadius: 4,
            marginTop: 24,
            marginBottom: 32,
            backgroundColor: accent,
          }}
        />
        <div
          style={{
            display: 'flex',
            fontFamily: 'Sora',
            fontWeight: 800,
            fontSize: Math.min(headlineSize(card.headline), densityFor(count).headlineCap),
            lineHeight: 1.12,
            color: SAND_LIGHT,
            wordBreak: 'break-word',
          }}
        >
          {card.headline}
        </div>

        {count > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 56 }}>
            {card.stats.map((stat, i) => (
              <StatBlock key={`${stat.label}-${i}`} stat={stat} count={count} first={i === 0} accent={accent} />
            ))}
          </div>
        ) : null}

        {card.note ? (
          <div
            style={{
              display: 'flex',
              marginTop: 48,
              fontFamily: 'Sora',
              fontWeight: 600,
              fontSize: 36,
              lineHeight: 1.35,
              color: withAlpha(SAND_LIGHT, 0.7),
            }}
          >
            {card.note}
          </div>
        ) : null}
      </div>

      <BrandFooter />
    </div>
  )
}

export interface RenderCardOptions {
  /**
   * Só para teste: troca as fontes (a rota nunca passa). Padrão: a Sora memoizada.
   * Lista vazia = nenhuma fonte própria, e o next/og usa a que vem embutida nele.
   */
  fonts?: SoraFont[]
}

/**
 * Renderiza o cartão como `ImageResponse` 1080x1920.
 *
 * O `ImageResponse` é PREGUIÇOSO: o desenho só acontece quando o corpo é lido, então
 * um erro do Satori aparece em `arrayBuffer()`, não aqui. Quem responde ao cliente
 * (a rota) lê o corpo dentro do `try` e reembala com os próprios cabeçalhos.
 */
export async function renderCardImage(
  card: RetroCard,
  arena: ArenaBrand,
  options: RenderCardOptions = {},
): Promise<ImageResponse> {
  const [fonts, logo] = await Promise.all([
    options.fonts ?? loadSoraFonts(),
    // Logo que falha vira `null` e o nome em texto (logo.ts nunca lança).
    loadLogoDataUri(arena.logoUrl),
  ])
  return new ImageResponse(cardTree(card, arena, logo), {
    width: WIDTH,
    height: HEIGHT,
    // `fonts: []` faz o Satori recusar ("No fonts are loaded"); sem a chave, o next/og
    // cai na fonte embutida. Só o teste chega aqui com a lista vazia.
    ...(fonts.length > 0 ? { fonts } : {}),
  })
}
