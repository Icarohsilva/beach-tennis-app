// Modelo "Abre a Cortina" (30 s, 9:16). Motion graphics: o caos do WhatsApp
// e a virada com a agenda do ArenaHub. Os textos são os de um roteiro; para um
// vídeo novo, troque as listas abaixo.
import type { ReactNode } from 'react'
import {
  AbsoluteFill,
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion'
import { C, FONT } from './theme'

const HOOK = ['Sua academia ainda', 'vive no ', 'caderninho', '?']
const CHAOS = [
  'Tem vaga hoje 19h?',
  'Cancela minha aula 😩',
  'Quem já pagou o mês?',
  'Vai ter aula no feriado?',
  'Posso levar minha amiga?',
  'Cheguei e a turma lotou!',
]
const CLASSES = [
  { time: '18:00', name: 'Beach Tennis Iniciante', spots: 3 },
  { time: '19:00', name: 'Pilates', spots: 0 },
  { time: '20:00', name: 'Funcional', spots: 1 },
]
const BENEFITS = ['Grade da semana pronta', 'Aluno agenda sozinho', 'Fila preenche a vaga']

const pop = (frame: number, fps: number, delay = 0) =>
  spring({ frame: frame - delay, fps, config: { damping: 12, mass: 0.6 } })

export const AbreACortina = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg, fontFamily: FONT, color: C.white }}>
    <Glow />
    <Sequence durationInFrames={95}>
      <Hook />
    </Sequence>
    <Sequence from={95} durationInFrames={210}>
      <Chaos />
    </Sequence>
    <Sequence from={305} durationInFrames={360}>
      <AgendaScene />
    </Sequence>
    <Sequence from={665} durationInFrames={145}>
      <Benefits />
    </Sequence>
    <Sequence from={810}>
      <Closing />
    </Sequence>
  </AbsoluteFill>
)

/** Brilho laranja de fundo, sempre presente. */
const Glow = () => {
  const frame = useCurrentFrame()
  const y = interpolate(Math.sin(frame / 40), [-1, 1], [35, 45])
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% ${y}%, rgba(234,88,12,0.28), transparent 55%)`,
      }}
    />
  )
}

/** O "A" do logo, que é o mascote/apresentador. */
const Mascot = ({ size = 220 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <rect width="100" height="100" rx="26" fill={C.orange} />
    <path fill="#fff" d="M30 78 L45 26 L55 26 L70 78 L59 78 L56 68 L44 68 L41 78 Z M47 58 L53 58 L50 46 Z" />
  </svg>
)

/** Legenda grande, com a palavra-chave em laranja. */
const Caption = ({ children, delay = 0 }: { children: ReactNode; delay?: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const s = pop(frame, fps, delay)
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 230,
        left: 70,
        right: 70,
        textAlign: 'center',
        fontSize: 68,
        fontWeight: 800,
        lineHeight: 1.15,
        transform: `scale(${0.8 + s * 0.2})`,
        opacity: s,
        textShadow: '0 6px 24px rgba(0,0,0,0.6)',
      }}
    >
      {children}
    </div>
  )
}
const Hl = ({ children }: { children: ReactNode }) => <span style={{ color: C.orangeLight }}>{children}</span>

/** 0-3 s: a cortina abre e o apresentador faz a pergunta. */
const Hook = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const open = interpolate(frame, [8, 40], [0, 1], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) })
  const m = pop(frame, fps, 20)
  const curtain = (side: 'left' | 'right') => (
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: '52%',
        [side]: 0,
        background: 'repeating-linear-gradient(90deg, #9a3412 0 60px, #c2410c 60px 120px)',
        boxShadow: 'inset 0 0 120px rgba(0,0,0,0.55)',
        transform: `translateX(${(side === 'left' ? -1 : 1) * open * 100}%)`,
      }}
    />
  )
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ transform: `translateY(-200px) scale(${m})` }}>
        <Mascot />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 1000,
          left: 60,
          right: 60,
          textAlign: 'center',
          fontSize: 84,
          fontWeight: 800,
          lineHeight: 1.1,
          opacity: interpolate(frame, [30, 45], [0, 1], { extrapolateRight: 'clamp' }),
        }}
      >
        {HOOK[0]}
        <br />
        {HOOK[1]}
        <Hl>{HOOK[2]}</Hl>
        {HOOK[3]}
      </div>
      {curtain('left')}
      {curtain('right')}
    </AbsoluteFill>
  )
}

/** Celular estilizado. */
const Phone = ({ children, tilt = 0 }: { children: ReactNode; tilt?: number }) => (
  <div
    style={{
      position: 'absolute',
      top: 260,
      left: '50%',
      width: 700,
      height: 1180,
      marginLeft: -350,
      borderRadius: 70,
      background: '#05080f',
      border: '14px solid #1f2937',
      boxShadow: '0 40px 120px rgba(0,0,0,0.6)',
      overflow: 'hidden',
      transform: `rotate(${tilt}deg)`,
    }}
  >
    {children}
  </div>
)

/** 3-10 s: as mensagens do grupo chegando sem parar. */
const Chaos = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const shake = frame > 120 ? Math.sin(frame * 1.7) * 1.5 : 0
  const count = Math.min(47, Math.floor(interpolate(frame, [0, 150], [1, 47], { extrapolateRight: 'clamp' })))
  return (
    <AbsoluteFill>
      <Phone tilt={shake}>
        <div style={{ padding: '60px 36px', display: 'flex', flexDirection: 'column', gap: 26 }}>
          <div style={{ fontSize: 34, color: C.muted, fontWeight: 600 }}>Grupo da academia · {count} novas</div>
          {CHAOS.map((msg, i) => {
            const s = pop(frame, fps, 8 + i * 18)
            return (
              <div
                key={msg}
                style={{
                  alignSelf: i % 2 ? 'flex-end' : 'flex-start',
                  background: i % 2 ? '#14532d' : '#1f2937',
                  padding: '22px 30px',
                  borderRadius: 30,
                  fontSize: 40,
                  maxWidth: '85%',
                  transform: `scale(${s})`,
                  opacity: s,
                }}
              >
                {msg}
              </div>
            )
          })}
        </div>
      </Phone>
      <Caption delay={20}>
        Todo dia o mesmo <Hl>caos</Hl> no WhatsApp
      </Caption>
    </AbsoluteFill>
  )
}

/** 10-22 s: a mesma academia no ArenaHub. */
const AgendaScene = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const enter = pop(frame, fps, 0)
  const booked = frame > 150
  const caption =
    frame < 130 ? (
      <>
        O aluno <Hl>agenda sozinho</Hl>
      </>
    ) : frame < 250 ? (
      <>
        Lotou? A <Hl>fila de espera</Hl> preenche a vaga
      </>
    ) : (
      <>
        Tudo na <Hl>agenda</Hl> do app
      </>
    )
  const days = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
  return (
    <AbsoluteFill style={{ transform: `translateY(${(1 - enter) * 400}px)`, opacity: enter }}>
      <Phone>
        <div style={{ padding: '56px 34px', background: C.bg, height: '100%' }}>
          <div style={{ fontSize: 44, fontWeight: 800 }}>Agenda da academia</div>
          <div style={{ display: 'flex', gap: 12, marginTop: 28 }}>
            {days.map((d, i) => (
              <div
                key={d}
                style={{
                  flex: 1,
                  padding: '18px 0',
                  borderRadius: 24,
                  textAlign: 'center',
                  fontSize: 26,
                  fontWeight: 800,
                  background: i === 1 ? `linear-gradient(${C.orangeLight}, #c2410c)` : C.card,
                  color: i === 1 ? '#fff' : C.muted,
                }}
              >
                {d.toUpperCase()}
                <div style={{ fontSize: 36, color: '#fff', marginTop: 4 }}>{8 + i}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginTop: 40 }}>
            {CLASSES.map((c, i) => {
              const s = pop(frame, fps, 20 + i * 14)
              const mine = booked && i === 2
              const full = c.spots === 0
              const spots = mine ? c.spots - 1 : c.spots
              return (
                <div
                  key={c.name}
                  style={{
                    background: C.card,
                    border: `3px solid ${mine ? C.orangeLight : C.border}`,
                    borderRadius: 32,
                    padding: '28px 30px',
                    transform: `translateX(${(1 - s) * 300}px)`,
                    opacity: s,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                    <div>
                      <div style={{ fontSize: 42, fontWeight: 800 }}>{c.time}</div>
                      <div style={{ fontSize: 30, color: C.muted, marginTop: 4 }}>{c.name}</div>
                    </div>
                    <div
                      style={{
                        fontSize: 28,
                        fontWeight: 800,
                        padding: '10px 20px',
                        borderRadius: 999,
                        background: full || spots === 0 ? 'rgba(239,68,68,0.18)' : 'rgba(34,197,94,0.18)',
                        color: full || spots === 0 ? '#fca5a5' : '#86efac',
                      }}
                    >
                      {full || spots === 0 ? 'Lotado' : `${spots} ${spots === 1 ? 'vaga' : 'vagas'}`}
                    </div>
                  </div>
                  {full && frame > 130 && (
                    <div style={{ marginTop: 18, fontSize: 28, color: C.yellow, fontWeight: 600 }}>
                      Fila de espera: abriu vaga, o 1º entra sozinho
                    </div>
                  )}
                  {mine && (
                    <div style={{ marginTop: 18, fontSize: 30, color: C.orangeLight, fontWeight: 800 }}>
                      ✓ Você está na aula
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </Phone>
      {/* O dedo tocando a aula das 20h. */}
      {frame > 110 && frame < 175 && (
        <div
          style={{
            position: 'absolute',
            left: 660,
            top: 1020,
            width: 90,
            height: 90,
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.35)',
            border: '4px solid #fff',
            transform: `scale(${interpolate(frame, [140, 150, 160], [1, 0.75, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })})`,
          }}
        />
      )}
      <Caption delay={frame < 130 ? 10 : 0}>{caption}</Caption>
    </AbsoluteFill>
  )
}

/** 22-27 s: os três ganhos, um por vez. */
const Benefits = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: '0 90px', gap: 50 }}>
      {BENEFITS.map((b, i) => {
        const s = pop(frame, fps, i * 22)
        return (
          <div
            key={b}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 34,
              fontSize: 62,
              fontWeight: 800,
              transform: `translateX(${(1 - s) * -200}px)`,
              opacity: s,
            }}
          >
            <span
              style={{
                width: 96,
                height: 96,
                borderRadius: 28,
                background: C.orange,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              ✓
            </span>
            {b}
          </div>
        )
      })}
    </AbsoluteFill>
  )
}

/** 27-30 s: logo, oferta e endereço. */
const Closing = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const s = pop(frame, fps, 0)
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', gap: 40 }}>
      <div style={{ transform: `scale(${s})` }}>
        <Mascot size={260} />
      </div>
      <div style={{ fontSize: 110, fontWeight: 800, opacity: s }}>
        Arena<span style={{ color: C.orangeLight }}>Hub</span>
      </div>
      <div style={{ fontSize: 50, fontWeight: 600, opacity: pop(frame, fps, 12) }}>1º mês grátis, sem cartão</div>
      <div
        style={{
          marginTop: 20,
          padding: '26px 60px',
          borderRadius: 999,
          background: `linear-gradient(90deg, ${C.orangeLight}, #c2410c)`,
          fontSize: 54,
          fontWeight: 800,
          opacity: pop(frame, fps, 22),
        }}
      >
        arenahub.website
      </div>
    </AbsoluteFill>
  )
}
