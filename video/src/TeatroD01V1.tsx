// D01-V1 "Tem vaga às 18h?": primeiro vídeo do Teatro ArenaOrbi, montado com as
// imagens do Gemini (video/public/teatro) e a narração em video/public/audio/d01v1.
// Tempo em segundos; as cenas seguem a ficha de montagem do roteiro (03-roteiros).
import type { ReactNode } from 'react'
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion'
import { C, FONT } from './theme'

export const FPS = 30
export const s = (sec: number) => Math.round(sec * FPS)
export const T = (name: string) => staticFile(`teatro/${name}.png`)
export const SC = (name: string) => staticFile(`teatro/cenarios/${name}.png`)

export const pop = (frame: number, fps: number, delay = 0) =>
  spring({ frame: frame - delay, fps, config: { damping: 13, mass: 0.6 } })

/** Falas: arquivo, segundo em que começa. */
const VOZ: [string, number][] = [
  ['v1_01', 0.3],
  ['v1_02', 2.9],
  ['v1_03', 5.1],
  ['v1_04', 7.3],
  ['v1_05', 10.6],
  ['v1_06', 13.6],
  ['v1_07', 17.0],
  ['v1_08', 17.9],
]

export const TeatroD01V1 = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg, fontFamily: FONT, color: C.white }}>
    {VOZ.map(([f, at]) => (
      <Sequence key={f} from={s(at)}>
        <Audio src={staticFile(`audio/d01v1/${f}.wav`)} />
      </Sequence>
    ))}
    <Sequence from={s(2.4)}><Audio src={staticFile('audio/whoosh.wav')} volume={0.5} /></Sequence>
    <Sequence durationInFrames={s(2.3)}>
      <Abertura />
    </Sequence>
    <Sequence from={s(2.3)} durationInFrames={s(4.7)}>
      <Quadra />
    </Sequence>
    <Sequence from={s(7)} durationInFrames={s(9.9)}>
      <TelaDoApp />
    </Sequence>
    <Sequence from={s(16.9)}>
      <Final />
    </Sequence>
  </AbsoluteFill>
)

// ---------- peças ----------

export const Bg = ({ src, zoom = 0.06, dim = 0 }: { src: string; zoom?: number; dim?: number }) => {
  const f = useCurrentFrame()
  const k = 1 + interpolate(f, [0, 300], [0, zoom], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${k})` }} />
      {dim > 0 && <AbsoluteFill style={{ background: `rgba(11,27,51,${dim})` }} />}
    </AbsoluteFill>
  )
}

/** Personagem de pé: entra pelo lado com mola e fica respirando. */
export const Pose = ({
  name, from = 'bottom', height, x = 540, bottom = 150, delay = 0, flip = false,
}: {
  name: string; from?: 'left' | 'right' | 'bottom'; height: number; x?: number; bottom?: number; delay?: number; flip?: boolean
}) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = pop(frame, fps, delay)
  const bob = Math.sin(frame / 9) * 6
  const dx = from === 'left' ? (1 - p) * -700 : from === 'right' ? (1 - p) * 700 : 0
  const dy = from === 'bottom' ? (1 - p) * 500 : 0
  return (
    <Img
      src={T(name)}
      style={{
        position: 'absolute',
        height,
        left: x,
        bottom: bottom - bob,
        transform: `translate(calc(-50% + ${dx}px), ${dy}px) scaleX(${flip ? -1 : 1})`,
        opacity: Math.min(1, p * 2),
        filter: 'drop-shadow(0 24px 30px rgba(0,0,0,0.45))',
      }}
    />
  )
}

export const Caption = ({ children, delay = 0 }: { children: ReactNode; delay?: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = pop(frame, fps, delay)
  return (
    <>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 620, background: 'linear-gradient(transparent, rgba(11,27,51,0.92))' }} />
      <div
        style={{
          position: 'absolute', left: 60, right: 60, bottom: 150, textAlign: 'center',
          fontSize: 72, fontWeight: 800, lineHeight: 1.15, opacity: p,
          transform: `scale(${0.85 + p * 0.15})`, textShadow: '0 6px 28px rgba(0,0,0,0.85)',
        }}
      >
        {children}
      </div>
    </>
  )
}
export const Hl = ({ children }: { children: ReactNode }) => <span style={{ color: C.sand }}>{children}</span>

export const Curtains = ({ open }: { open: number }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    {(['left', 'right'] as const).map((side) => (
      <div
        key={side}
        style={{
          position: 'absolute', top: 0, bottom: 0, width: '52%', [side]: 0,
          background: 'repeating-linear-gradient(90deg,#0b1b33 0 50px,#163260 50px 100px)',
          boxShadow: 'inset 0 0 140px rgba(0,0,0,0.6)',
          transform: `translateX(${(side === 'left' ? -1 : 1) * open * 100}%)`,
        }}
      />
    ))}
  </AbsoluteFill>
)

// ---------- cenas ----------

/** 0 a 3 s: holofote no Ari, na frente da cortina fechada. */
const Abertura = () => {
  const frame = useCurrentFrame()
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_palco-cortina-fechada')} />
      <AbsoluteFill style={{ background: `rgba(0,0,0,${interpolate(frame, [0, 20], [0.6, 0], { extrapolateRight: 'clamp' })})` }} />
      <Pose name="ari_microfone" height={780} bottom={170} delay={6} />
      <Caption delay={10}>Tem <Hl>vaga</Hl> às 18h?</Caption>
    </AbsoluteFill>
  )
}

/** 3 a 10 s: a cortina sobe, aparece a quadra; Bia pergunta no grupo e desiste. */
const Quadra = () => {
  const frame = useCurrentFrame()
  const open = interpolate(frame, [4, 34], [0, 1], { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const bia2 = frame >= s(2.7) // 5 s: Bia fala
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-areia_ato2')} zoom={0.08} />
      <Curtains open={open} />
      {!bia2 && (
        <>
          <Pose name="ari_apontando" from="left" height={560} x={290} bottom={190} delay={34} />
          <Pose name="bia_olhando-celular" from="right" height={1000} x={740} bottom={120} delay={40} />
          <Caption delay={36}>O aluno vê <Hl>sozinho</Hl></Caption>
        </>
      )}
      {bia2 && (
        <>
          <Pose name="bia_falando" height={1050} x={560} bottom={110} delay={0} />
          <Balao frame={frame - s(2.7)} />
          <Caption>Antes eu perguntava no <Hl>grupo</Hl></Caption>
        </>
      )}
    </AbsoluteFill>
  )
}

/** Balão do grupo: digita "Tem vaga hoje?" e apaga. */
const Balao = ({ frame }: { frame: number }) => {
  const full = 'Tem vaga hoje 18h?'
  const typed = Math.min(full.length, Math.floor(frame / 2))
  const erasing = frame > 38 ? Math.max(0, full.length - Math.floor(frame - 38)) : typed
  const text = full.slice(0, frame > 38 ? erasing : typed)
  const alpha = frame > 38 + full.length ? 0 : 1
  return (
    <div
      style={{
        position: 'absolute', left: 90, top: 330, padding: '26px 38px', borderRadius: 36,
        background: '#1f2c44', fontSize: 50, fontWeight: 600, opacity: alpha, minWidth: 360,
        boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
      }}
    >
      {text}
      <span style={{ opacity: frame % 16 < 8 ? 1 : 0 }}>|</span>
    </div>
  )
}

// ---------- o celular com a tela do app ----------

const TelaDoApp = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = pop(frame, fps, 0)
  const sec = frame / FPS // 0 = 10 s do vídeo
  const tela = sec < 3.4 ? 'home' : sec < 7.3 ? 'ficha' : 'lotada'
  const ari = sec < 7.3 ? 'ari_falando' : 'ari_apontando'
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-areia_ato2')} dim={0.72} zoom={0.02} />
      <div
        style={{
          position: 'absolute', left: '50%', top: 110, width: 760, height: 1290,
          transform: `translateX(-50%) scale(${0.6 + p * 0.4})`, opacity: p,
          borderRadius: 78, background: '#050b17', padding: 18, boxShadow: '0 40px 120px rgba(0,0,0,0.7)',
          border: '4px solid #24426b',
        }}
      >
        <div style={{ width: '100%', height: '100%', borderRadius: 62, overflow: 'hidden', background: C.bg, position: 'relative' }}>
          {tela === 'home' && <Home frame={frame} />}
          {tela === 'ficha' && <Ficha frame={frame - s(3.4)} />}
          {tela === 'lotada' && <Lotada frame={frame - s(7.3)} />}
        </div>
      </div>
      <Pose name={ari} from="right" height={420} x={900} bottom={400} delay={14} />
      <Caption key={tela}>
        {tela === 'home' && <>Faixa da <Hl>semana</Hl> e calendário do <Hl>mês</Hl></>}
        {tela === 'ficha' && <>Quantas <Hl>vagas</Hl> sobram e <Hl>quem</Hl> já vai</>}
        {tela === 'lotada' && <>Tem vaga: <Hl>entra</Hl>. Lotou: <Hl>fila</Hl></>}
      </Caption>
    </AbsoluteFill>
  )
}

export const Card = ({ children, style }: { children: ReactNode; style?: React.CSSProperties }) => (
  <div style={{ background: C.card, border: `2px solid ${C.border}`, borderRadius: 30, padding: 26, ...style }}>{children}</div>
)
export const Badge = ({ children, color, bg }: { children: ReactNode; color: string; bg: string }) => (
  <span style={{ background: bg, color, borderRadius: 999, padding: '6px 18px', fontSize: 26, fontWeight: 800 }}>{children}</span>
)

const DIAS = [['SEG', 30], ['TER', 1], ['QUA', 2], ['QUI', 3], ['SEX', 4], ['SÁB', 5], ['DOM', 6]] as const

const Home = ({ frame }: { frame: number }) => (
  <div style={{ padding: '56px 34px', fontSize: 30 }}>
    <div style={{ fontSize: 26, color: C.muted, fontWeight: 700 }}>ARENA MARÉ ALTA</div>
    <div style={{ fontSize: 44, fontWeight: 800, marginBottom: 20 }}>Boa noite, Bia</div>
    <Card style={{ background: `linear-gradient(135deg, ${C.sandDeep}, #5a4325)`, border: 'none' }}>
      <div style={{ fontSize: 24, opacity: 0.85, fontWeight: 700 }}>PRÓXIMA AULA DISPONÍVEL</div>
      <div style={{ fontSize: 56, fontWeight: 800 }}>18:00</div>
      <div style={{ fontSize: 28 }}>Começa em 2h10 · 6 de 8 lugares ocupados</div>
      <div style={{ marginTop: 14, height: 14, borderRadius: 9, background: 'rgba(255,255,255,0.25)' }}>
        <div style={{ width: `${interpolate(frame, [10, 40], [0, 75], { extrapolateRight: 'clamp' })}%`, height: '100%', borderRadius: 9, background: '#fff' }} />
      </div>
    </Card>
    <div style={{ fontSize: 32, fontWeight: 800, margin: '28px 0 12px' }}>Agenda da academia</div>
    <div style={{ display: 'flex', gap: 8 }}>
      {DIAS.map(([d, n], i) => {
        const p = interpolate(frame, [20 + i * 4, 32 + i * 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        return (
          <div key={d} style={{
            flex: 1, textAlign: 'center', padding: '14px 0', borderRadius: 20, opacity: p,
            background: i === 0 ? C.sand : C.card, color: i === 0 ? C.navy : C.muted, fontWeight: 800, fontSize: 22,
          }}>
            {d}<div style={{ fontSize: 34, color: i === 0 ? C.navy : '#fff' }}>{n}</div>
          </div>
        )
      })}
    </div>
    {[['18:00', 'Beach Tennis Intermediário', '2 vagas', '#16a34a'], ['19:00', 'Beach Tennis Avançado', 'Lotada', '#dc2626']].map(([h, n, b, col], i) => (
      <Card key={h} style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: interpolate(frame, [50 + i * 8, 62 + i * 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
        <div><div style={{ fontSize: 26, color: C.muted, fontWeight: 700 }}>{h}</div><div style={{ fontSize: 32, fontWeight: 700 }}>{n}</div></div>
        <Badge color="#fff" bg={col}>{b}</Badge>
      </Card>
    ))}
    <div style={{ fontSize: 32, fontWeight: 800, margin: '28px 0 12px' }}>Calendário da arena</div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, opacity: interpolate(frame, [80, 100], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
      {Array.from({ length: 21 }, (_, i) => (
        <div key={i} style={{ aspectRatio: '1', borderRadius: 14, background: C.card, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, color: i % 5 === 0 ? C.sand : C.muted, fontWeight: 700 }}>
          {i + 1}
        </div>
      ))}
    </div>
  </div>
)

const NOMES = ['Marina', 'Pedro', 'Camila', 'Rafa', 'Ju', 'Thiago']

const Ficha = ({ frame }: { frame: number }) => {
  const tap = frame > s(3.0)
  return (
    <div style={{ padding: '56px 34px', fontSize: 30 }}>
      <div style={{ fontSize: 26, color: C.muted, fontWeight: 700 }}>SEGUNDA · 18:00 – 19:00</div>
      <div style={{ fontSize: 46, fontWeight: 800, marginBottom: 20 }}>Beach Tennis Intermediário</div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 36, fontWeight: 800 }}>6 de 8 confirmados</div>
          <Badge color="#052e16" bg="#4ade80">2 vagas</Badge>
        </div>
        <div style={{ marginTop: 16, height: 16, borderRadius: 9, background: C.border }}>
          <div style={{ width: `${interpolate(frame, [10, 40], [0, 75], { extrapolateRight: 'clamp' })}%`, height: '100%', borderRadius: 9, background: C.sand }} />
        </div>
      </Card>
      <div style={{ fontSize: 32, fontWeight: 800, margin: '28px 0 12px' }}>Quem está na aula (6)</div>
      {NOMES.map((n, i) => (
        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '12px 0', fontSize: 32, opacity: interpolate(frame, [30 + i * 8, 42 + i * 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
          <span style={{ width: 54, height: 54, borderRadius: 27, background: C.border, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{n[0]}</span>
          {n}
        </div>
      ))}
      <div style={{
        marginTop: 26, textAlign: 'center', padding: '28px 0', borderRadius: 26, fontSize: 36, fontWeight: 800,
        background: tap ? '#16a34a' : `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: tap ? '#fff' : C.navy,
        transform: `scale(${tap ? 0.97 : 1})`,
      }}>
        {tap ? '✓ Você está na aula' : 'Entrar na aula'}
      </div>
    </div>
  )
}

const Lotada = ({ frame }: { frame: number }) => (
  <div style={{ padding: '56px 34px', fontSize: 30 }}>
    <div style={{ fontSize: 26, color: C.muted, fontWeight: 700 }}>SEGUNDA · 19:00 – 20:00</div>
    <div style={{ fontSize: 46, fontWeight: 800, marginBottom: 20 }}>Beach Tennis Avançado</div>
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 36, fontWeight: 800 }}>8 de 8 confirmados</div>
        <Badge color="#fff" bg="#dc2626">Lotada</Badge>
      </div>
      <div style={{ marginTop: 16, height: 16, borderRadius: 9, background: '#dc2626' }} />
    </Card>
    <div style={{ fontSize: 32, fontWeight: 800, margin: '28px 0 12px' }}>Fila de espera (2)</div>
    {['1. Larissa', '2. Bruno'].map((n, i) => (
      <div key={n} style={{ padding: '12px 0', fontSize: 32, opacity: interpolate(frame, [14 + i * 10, 26 + i * 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>{n}</div>
    ))}
    <div style={{ marginTop: 40, textAlign: 'center', padding: '28px 0', borderRadius: 26, fontSize: 34, fontWeight: 800, background: C.card, border: `3px solid ${C.sand}`, color: C.sand, transform: `scale(${1 + Math.sin(frame / 6) * 0.015})` }}>
      Entrar na fila de espera
    </div>
  </div>
)

// ---------- fim ----------

const Final = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const card = frame > s(2.5)
  const p = pop(frame, fps, s(2.5))
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-areia_ato2')} zoom={0.05} />
      <Pose name="bia_comemorando" from="left" height={1000} x={330} bottom={110} delay={0} />
      <Pose name="ari_piscando" from="right" height={640} x={800} bottom={200} delay={s(0.7)} />
      {!card && <Caption delay={s(0.8)}><Hl>Salva</Hl> e marca o dono 🎾</Caption>}
      {card && (
        <AbsoluteFill style={{ background: `rgba(11,27,51,${0.94 * p})`, alignItems: 'center', justifyContent: 'center', gap: 36 }}>
          <Img src={staticFile('cupula.png')} style={{ width: 460, transform: `scale(${p})` }} />
          <div style={{ fontSize: 112, fontWeight: 800, opacity: p }}>Arena<Hl>Orbi</Hl></div>
          <div style={{ fontSize: 50, fontWeight: 600, opacity: p }}>Primeiro mês grátis, sem cartão</div>
          <div style={{ marginTop: 16, padding: '26px 64px', borderRadius: 999, background: `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: C.navy, fontSize: 54, fontWeight: 800, opacity: p }}>
            arenahub.website
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  )
}
