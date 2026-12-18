// features/duelos/confrontoCardImage.tsx
// PNG 1080x1920 do CONFRONTO DIRETO entre duas pessoas, para postar no Stories/WhatsApp:
// as duas fotos, "VOCÊ x RAFA", o placar grande e quem lidera. Mesma moldura da Retrospectiva
// (azul-marinho + areia da plataforma, rodapé ArenaOrbi), e as mesmas travas: foto é ENFEITE,
// falhou vira iniciais; nome comprido é cortado com a tabela real da Sora.
// Perdedor não ganha rótulo humilhante: a imagem diz o placar e quem lidera, só.
import { ImageResponse } from 'next/og'
import { ellipsize } from '@/features/retrospectiva/ellipsize'
import { loadSoraFonts, type SoraFont } from '@/features/retrospectiva/fonts'
import { loadLogoDataUri } from '@/features/retrospectiva/logo'
import {
  BrandFooter,
  HEIGHT,
  NAVY,
  NAVY_DEEP,
  NAVY_GLOW,
  PAD_X,
  SAFE_Y,
  SAND_GOLD,
  SAND_LIGHT,
  WIDTH,
  withAlpha,
} from '@/features/retrospectiva/cardImage'
import { leaderLabel, scoreLine } from '@/lib/duelos/headToHead'

export interface ConfrontoCardData {
  me: { name: string; avatarUrl: string | null }
  opponent: { name: string; avatarUrl: string | null }
  wins: number
  losses: number
}

const AVATAR = 300
const NAME_SIZE = 44
const NAME_BOX = 420

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = Array.from(parts[0])[0] ?? '?'
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1])[0] ?? '') : ''
  return (first + last).toUpperCase()
}

function Player({ name, photo, label }: { name: string; photo: string | null; label?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: NAME_BOX }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: AVATAR,
          height: AVATAR,
          borderRadius: AVATAR / 2,
          overflow: 'hidden',
          border: `6px solid ${SAND_GOLD}`,
          backgroundColor: withAlpha(SAND_GOLD, 0.18),
        }}
      >
        {photo ? (
          // Satori desenha <img> com data URI; next/image não existe aqui.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" width={AVATAR} height={AVATAR} style={{ width: AVATAR, height: AVATAR, objectFit: 'cover' }} />
        ) : (
          <div style={{ display: 'flex', fontFamily: 'Sora', fontWeight: 800, fontSize: 110, color: SAND_GOLD }}>
            {initials(label ?? name)}
          </div>
        )}
      </div>
      <div
        style={{
          display: 'flex',
          marginTop: 28,
          fontFamily: 'Sora',
          fontWeight: 600,
          fontSize: NAME_SIZE,
          lineHeight: 1.2,
          color: SAND_LIGHT,
          textAlign: 'center',
        }}
      >
        {ellipsize(name, NAME_SIZE, NAME_BOX)}
      </div>
    </div>
  )
}

function tree(data: ConfrontoCardData, mine: string | null, theirs: string | null) {
  const lead = leaderLabel(data.wins, data.losses)
  const leadColor = lead.tone === 'ahead' ? '#6ee7b7' : lead.tone === 'behind' ? '#fda4af' : withAlpha(SAND_LIGHT, 0.8)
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
        backgroundImage: `radial-gradient(circle at 100% 0%, ${withAlpha(NAVY_GLOW, 0.4)} 0%, ${withAlpha(NAVY_GLOW, 0)} 60%), linear-gradient(170deg, ${NAVY} 0%, ${NAVY} 42%, ${NAVY_DEEP} 100%)`,
        fontFamily: 'Sora',
      }}
    >
      <div style={{ display: 'flex', fontFamily: 'Sora', fontWeight: 800, fontSize: 40, letterSpacing: 6, color: SAND_GOLD }}>
        CONFRONTO DIRETO
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          minHeight: 0,
          overflow: 'hidden',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', width: '100%' }}>
          <Player name="Você" label={data.me.name} photo={mine} />
          <Player name={data.opponent.name} photo={theirs} />
        </div>

        <div
          style={{
            display: 'flex',
            marginTop: 90,
            fontFamily: 'Sora',
            fontWeight: 800,
            fontSize: 260,
            lineHeight: 1,
            color: SAND_LIGHT,
          }}
        >
          {scoreLine(data.wins, data.losses)}
        </div>
        <div style={{ display: 'flex', marginTop: 36, fontFamily: 'Sora', fontWeight: 800, fontSize: 64, color: leadColor }}>
          {lead.text}
        </div>
        <div style={{ display: 'flex', marginTop: 20, fontFamily: 'Sora', fontWeight: 600, fontSize: 34, color: withAlpha(SAND_LIGHT, 0.7) }}>
          vitórias x derrotas nos Duelos
        </div>
      </div>

      <BrandFooter />
    </div>
  )
}

export interface RenderConfrontoOptions {
  fonts?: SoraFont[]
}

/** Foto que falhou vira iniciais: `loadLogoDataUri` nunca lança e só aceita o Storage do Supabase. */
export async function renderConfrontoImage(
  data: ConfrontoCardData,
  options: RenderConfrontoOptions & { withPhotos?: boolean } = {},
): Promise<ImageResponse> {
  const withPhotos = options.withPhotos ?? true
  const [fonts, mine, theirs] = await Promise.all([
    options.fonts ?? loadSoraFonts(),
    withPhotos ? loadLogoDataUri(data.me.avatarUrl) : null,
    withPhotos ? loadLogoDataUri(data.opponent.avatarUrl) : null,
  ])
  return new ImageResponse(tree(data, mine, theirs), {
    width: WIDTH,
    height: HEIGHT,
    ...(fonts.length > 0 ? { fonts } : {}),
  })
}
