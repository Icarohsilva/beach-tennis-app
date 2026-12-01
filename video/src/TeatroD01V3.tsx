// D01-V3 "O aulão que ninguém viu": o recado soterrado no grupo e o comunicado no sininho.
import {
  AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion'
import { Badge, Bg, Caption, Card, Curtains, Hl, Pose, SC, pop, s } from './TeatroD01V1'
import { Fade, Fala, PhoneFrame } from './teatroKit'
import { C, FONT } from './theme'

const VOZ: [string, number][] = [
  ['v3_01', 0.7], ['v3_02', 2.1], ['v3_03', 5.1], ['v3_04', 8.3], ['v3_05', 10.3],
  ['v3_06', 12.2], ['v3_07', 14.0], ['v3_08', 19.2], ['v3_09', 24.0],
]

export const TeatroD01V3 = () => (
  <AbsoluteFill style={{ backgroundColor: '#000', fontFamily: FONT, color: C.white }}>
    {VOZ.map(([f, at]) => (
      <Sequence key={f} from={s(at)}><Audio src={staticFile(`audio/d01v3/${f}.wav`)} /></Sequence>
    ))}
    <Sequence from={s(3.1)}><Audio src={staticFile('audio/whoosh.wav')} volume={0.5} /></Sequence>
    <Sequence from={s(24.9)}><Audio src={staticFile('audio/whoosh.wav')} volume={0.5} /></Sequence>
    <Sequence durationInFrames={s(4.9)}><Relogio /></Sequence>
    <Sequence from={s(4.9)} durationInFrames={s(3.2)}><Grupo /></Sequence>
    <Sequence from={s(8.1)} durationInFrames={s(3.9)}><Sabado /></Sequence>
    <Sequence from={s(12)} durationInFrames={s(1.8)}><Calma /></Sequence>
    <Sequence from={s(13.8)} durationInFrames={s(5.2)}><Painel /></Sequence>
    <Sequence from={s(19)} durationInFrames={s(4.7)}><Sininho /></Sequence>
    <Sequence from={s(23.7)}><Final /></Sequence>
  </AbsoluteFill>
)

/** 0 a 5 s: relógio 5:47 e o enxame do Caos abrindo como cortina. */
const Relogio = () => {
  const frame = useCurrentFrame()
  const swarm = frame > s(0.6)
  const open = interpolate(frame, [s(2.9), s(4.5)], [0, 1], { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const tremor = swarm ? Math.sin(frame * 2.3) * 8 : 0
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-futevolei-amanhecer_ato1')} zoom={0.02} />
      <AbsoluteFill style={{ background: `rgba(0,0,0,${1 - open * 0.85})` }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: 1 - open }}>
        <div style={{ fontSize: 330, fontWeight: 800, color: C.sand, letterSpacing: 8, transform: `translateX(${tremor}px)`, textShadow: `0 0 60px ${C.sand}` }}>5:47</div>
      </AbsoluteFill>
      {swarm && (
        <>
          <Pose name="caos_atacando" height={1100} x={540} bottom={420} delay={s(0.6)} />
          <Curtains open={open} />
        </>
      )}
      <Caption delay={s(1.5)}>5h47 de uma <Hl>segunda</Hl> ⏰</Caption>
    </AbsoluteFill>
  )
}

const Figurinha = ({ i, frame, x, label }: { i: number; frame: number; x: number; label: string }) => {
  const t0 = 8 + i * 3
  const y = interpolate(frame, [t0, t0 + 26], [-300, 330 + (i % 3) * 55], { easing: Easing.out(Easing.quad), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const cores = ['#f43f5e', '#22c55e', '#f59e0b', '#38bdf8', '#a78bfa']
  return (
    <div style={{ position: 'absolute', left: x, top: y, padding: '22px 30px', borderRadius: 26, fontSize: 40, fontWeight: 800, background: cores[i % 5], color: '#fff', transform: `rotate(${(i % 2 ? 1 : -1) * (6 + i)}deg)`, boxShadow: '0 10px 30px rgba(0,0,0,0.5)', opacity: frame < t0 ? 0 : 1 }}>
      {label}
    </div>
  )
}

/** A Dona Cida avisa do aulão; o recado afunda sob figurinhas de bom dia. */
const Grupo = () => {
  const frame = useCurrentFrame()
  const stickers = ['BOM DIA!', 'CORRENTE 🙏', 'FLORZINHA', 'ÁUDIO 4:12', 'BOA SEMANA', 'FIGURINHA', 'BOM DIA!', 'DEUS ABENÇOE']
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-futevolei-amanhecer_ato1')} />
      <Pose name="dona-cida_olhando-celular" height={1000} x={380} bottom={120} delay={4} />
      <Pose name="caos_neutro" from="right" height={520} x={860} bottom={460} delay={s(1)} />
      <Fala left={70} top={230} delay={s(0.4)} width={620}>Gente, sábado tem aulão de futevôlei!</Fala>
      {stickers.map((l, i) => (
        <Figurinha key={i} i={i} frame={frame - s(1.0)} x={50 + ((i * 197) % 700)} label={l} />
      ))}
      <Caption delay={s(0.5)}>Sábado tem <Hl>aulão</Hl></Caption>
    </AbsoluteFill>
  )
}

/** A piada: dois alunos e um cachorro. */
const Sabado = () => (
  <AbsoluteFill>
    <Bg src={SC('cena_dois-alunos-e-cachorro')} />
    <Pose name="caos_atacando" from="right" height={560} x={830} bottom={470} delay={s(1.9)} />
    <Fala left={80} top={300} delay={s(2.2)} width={520}>Que aulão? Ninguém avisou!</Fala>
    <Caption delay={4}>Dois alunos e um <Hl>cachorro</Hl></Caption>
  </AbsoluteFill>
)

/** "Calma, Dona Cida": o Ari atravessa a tela do celular dela. */
const Calma = () => {
  const frame = useCurrentFrame()
  const r = interpolate(frame, [s(1.0), s(1.8)], [0, 170], { easing: Easing.in(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-futevolei-amanhecer_ato1')} />
      <Pose name="dona-cida_celular" height={1100} x={420} bottom={110} />
      <Pose name="ari_apontando" from="right" height={560} x={830} bottom={230} delay={6} />
      <AbsoluteFill style={{ clipPath: `circle(${r}% at 30% 45%)`, background: C.bg }} />
      <Caption>Calma, Dona <Hl>Cida</Hl></Caption>
    </AbsoluteFill>
  )
}

const Check = ({ on, children }: { on: boolean; children: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 700 }}>
    <span style={{ width: 44, height: 44, borderRadius: 11, border: `3px solid ${C.sand}`, background: on ? C.sand : 'transparent', color: C.navy, textAlign: 'center', lineHeight: '38px', fontSize: 30 }}>{on ? '✓' : ''}</span>
    {children}
  </div>
)

/** Painel: Notificações, do rascunho ao "Enviar notificação". */
const Painel = () => {
  const frame = useCurrentFrame()
  const titulo = 'Aulão de futevôlei no sábado'.slice(0, Math.max(0, Math.floor((frame - 10) / 1.7)))
  const enviado = frame > s(4.2)
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-futevolei-amanhecer_ato1')} dim={0.75} zoom={0.02} />
      <PhoneFrame>
        <div style={{ padding: '50px 32px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ fontSize: 42, fontWeight: 800 }}>Notificações</div>
          <div style={{ display: 'flex', gap: 10 }}>
            {['Anúncio', 'Evento', 'Lembrete', 'Alerta'].map((t) => (
              <div key={t} style={{ flex: 1, textAlign: 'center', padding: '12px 0', borderRadius: 16, fontSize: 24, fontWeight: 800, background: t === 'Evento' ? C.sand : C.card, color: t === 'Evento' ? C.navy : C.muted }}>{t}</div>
            ))}
          </div>
          <div>
            <div style={{ fontSize: 22, color: C.muted, fontWeight: 700, marginBottom: 6 }}>Título</div>
            <div style={{ background: C.card, border: `2px solid ${C.border}`, borderRadius: 18, padding: '14px 18px', fontSize: 28, fontWeight: 600, minHeight: 30 }}>{titulo}</div>
          </div>
          <div>
            <div style={{ fontSize: 22, color: C.muted, fontWeight: 700, marginBottom: 6 }}>Canais</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Check on={frame > s(1.9)}>Push</Check>
              <Check on={false}>E-mail</Check>
              <Check on={false}>WhatsApp</Check>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 22, color: C.muted, fontWeight: 700, marginBottom: 6 }}>Destinatários</div>
            <div style={{ background: C.card, border: `2px solid ${C.sand}`, borderRadius: 18, padding: '14px 18px', fontSize: 28, fontWeight: 700, opacity: interpolate(frame, [s(2.3), s(2.8)], [0.3, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>Todos os alunos ativos</div>
          </div>
          <div style={{ textAlign: 'center', padding: '24px 0', borderRadius: 24, fontSize: 32, fontWeight: 800, background: `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: C.navy, transform: `scale(${frame > s(3.9) && frame < s(4.2) ? 0.96 : 1})` }}>
            Enviar notificação
          </div>
          {enviado && (
            <div style={{ padding: '20px 24px', borderRadius: 20, background: '#14532d', color: '#bbf7d0', fontSize: 28, fontWeight: 700, textAlign: 'center', opacity: interpolate(frame, [s(4.2), s(4.5)], [0, 1], { extrapolateRight: 'clamp' }) }}>
              Notificação enviada para 42 alunos com sucesso!
            </div>
          )}
        </div>
      </PhoneFrame>
      <Pose name="ari_falando" from="right" height={420} x={900} bottom={400} delay={14} />
      <Caption>Escreve <Hl>uma vez</Hl>,<br />escolhe quem <Hl>recebe</Hl></Caption>
    </AbsoluteFill>
  )
}

/** O recado cai no sininho do aluno; o Caos tenta cobrir e murcha. */
const Sininho = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const aula = pop(frame, fps, 14)
  const cobrir = ['BOM DIA!', 'FLORZINHA', 'CORRENTE 🙏', 'BOA SEMANA']
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-futevolei-amanhecer_ato1')} dim={0.75} zoom={0.02} />
      <PhoneFrame>
        <div style={{ padding: '50px 32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
            <div style={{ fontSize: 40, fontWeight: 800 }}>Notificações</div>
            <div style={{ position: 'relative', fontSize: 54 }}>🔔<span style={{ position: 'absolute', right: -14, top: -10, background: '#dc2626', color: '#fff', borderRadius: 999, minWidth: 40, height: 40, fontSize: 26, fontWeight: 800, textAlign: 'center', lineHeight: '40px', transform: `scale(${pop(frame, fps, 6)})` }}>1</span></div>
          </div>
          <Card style={{ opacity: Math.min(1, aula * 1.6), transform: `translateY(${(1 - aula) * -40}px)` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ fontSize: 24, color: C.sand, fontWeight: 800 }}>ARENA MARÉ ALTA</span><span style={{ fontSize: 24, color: C.muted }}>agora</span></div>
            <div style={{ fontSize: 36, fontWeight: 800, margin: '8px 0' }}>Aulão de futevôlei no sábado</div>
            <Badge color="#fff" bg="#16a34a">Evento</Badge>
          </Card>
          {cobrir.map((l, i) => {
            const y = interpolate(frame, [s(1.6) + i * 6, s(1.6) + i * 6 + 14, s(3) + i * 3], [-260, 300 + i * 40, 1600], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
            return <div key={l} style={{ position: 'absolute', left: 40 + i * 150, top: y, padding: '14px 22px', borderRadius: 20, fontSize: 30, fontWeight: 800, background: ['#f43f5e', '#22c55e', '#f59e0b', '#38bdf8'][i], transform: `rotate(${(i % 2 ? 1 : -1) * 8}deg)` }}>{l}</div>
          })}
        </div>
      </PhoneFrame>
      <Pose name="caos_derrotado" from="right" height={460} x={860} bottom={400} delay={s(2.7)} />
      <Caption>Fica no <Hl>sininho</Hl> 🔔<br />e chega no <Hl>celular</Hl></Caption>
    </AbsoluteFill>
  )
}

const Final = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const close = interpolate(frame, [s(0.9), s(1.6)], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const p = pop(frame, fps, s(1.0))
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_palco')} />
      <Pose name="ari_piscando" height={820} x={540} bottom={170} delay={0} />
      <Curtains open={close} />
      <AbsoluteFill style={{ background: `rgba(11,27,51,${0.95 * p})`, alignItems: 'center', justifyContent: 'center', gap: 34 }}>
        <Img src={staticFile('cupula.png')} style={{ width: 460, transform: `scale(${p})` }} />
        <div style={{ fontSize: 112, fontWeight: 800, opacity: p }}>Arena<Hl>Hub</Hl></div>
        <div style={{ fontSize: 56, fontWeight: 700, opacity: p, textAlign: 'center' }}>Marca a <Hl>dona</Hl> da sua arena</div>
        <div style={{ marginTop: 14, padding: '26px 64px', borderRadius: 999, background: `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: C.navy, fontSize: 54, fontWeight: 800, opacity: p }}>arenahub.website</div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
