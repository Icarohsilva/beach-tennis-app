// D01-V2 "O domingo do Caderninho": Ato 1 (caderno e grupo) e Ato 2 (grade no ArenaHub).
import {
  AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion'
import { Badge, Bg, Caption, Card, Hl, Pose, SC, T, pop, s } from './TeatroD01V1'
import { Fade, Fala, Nota, PhoneFrame } from './teatroKit'
import { C, FONT } from './theme'

const VOZ: [string, number][] = [
  ['v2_01', 0.2], ['v2_02', 2.7], ['v2_03', 7.3], ['v2_04', 8.7],
  ['v2_06', 12.2], ['v2_07', 16.5], ['v2_08', 21.3], ['v2_09', 25.3],
]

export const TeatroD01V2 = () => (
  <AbsoluteFill style={{ backgroundColor: '#000', fontFamily: FONT, color: C.white }}>
    {VOZ.map(([f, at]) => (
      <Sequence key={f} from={s(at)}><Audio src={staticFile(`audio/d01v2/${f}.wav`)} /></Sequence>
    ))}
    <Sequence durationInFrames={s(2.5)}><Audio src={staticFile('audio/d01v2/plim.wav')} volume={0.6} /></Sequence>
    <Sequence from={s(11.05)}><Audio src={staticFile('audio/whoosh.wav')} volume={0.6} /></Sequence>
    <Sequence durationInFrames={s(2.5)}><Plim /></Sequence>
    <Sequence from={s(2.5)} durationInFrames={s(4.6)}><Domingo /></Sequence>
    <Sequence from={s(7.1)} durationInFrames={s(3.9)}><Coro /></Sequence>
    <Sequence from={s(11)} durationInFrames={s(1)}><SegundoAto /></Sequence>
    <Sequence from={s(12)} durationInFrames={s(4.3)}><NovaTurma /></Sequence>
    <Sequence from={s(16.3)} durationInFrames={s(4.8)}><GerarSemana /></Sequence>
    <Sequence from={s(21.1)} durationInFrames={s(4)}><Fixos /></Sequence>
    <Sequence from={s(25.1)}><Final /></Sequence>
  </AbsoluteFill>
)

/** 0 a 3 s: tela preta, cascata de "plim" cada vez mais rápida, a cortina sobe devagar. */
const Plim = () => {
  const frame = useCurrentFrame()
  const pulses: number[] = []
  let t = 0, gap = 13
  while (t < 68) { pulses.push(t); t += gap; gap = Math.max(2, gap * 0.82) }
  const flash = pulses.reduce((a, p) => Math.max(a, interpolate(frame - p, [0, 6], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })), 0)
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 120 + flash * 90, height: 120 + flash * 90, borderRadius: '50%', background: C.sand, opacity: 0.25 + flash * 0.6, boxShadow: `0 0 ${60 * flash}px ${C.sand}` }} />
      </AbsoluteFill>
      <Fade at={s(1.2)} dur={s(1.1)}><Bg src={SC('cenario_palco-cortina-fechada')} /></Fade>
      <Caption delay={s(0.3)}>O <Hl>som</Hl> de uma arena<br />sem sistema</Caption>
    </AbsoluteFill>
  )
}

/** Ato 1: domingo à noite, a Dona Cida reescreve a grade no caderninho. */
const Domingo = () => (
  <AbsoluteFill>
    <Bg src={SC('cenario_banco-noite_ato1')} />
    <Pose name="dona-cida_dois-celulares" from="left" height={1000} x={400} bottom={120} delay={6} />
    <Pose name="caderninho_desespero" from="right" height={640} x={850} bottom={330} delay={14} />
    <Caption delay={10}>Domingo à noite,<br />reescrevendo a <Hl>grade</Hl> 📒</Caption>
  </AbsoluteFill>
)

/** O Caos brota do celular e o grupo pergunta se tem aula. */
const Coro = () => {
  const frame = useCurrentFrame()
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_banco-noite_ato1')} />
      <Pose name="dona-cida_desespero" height={1000} x={380} bottom={120} />
      <Pose name="caos_atacando" from="right" height={700} x={800} bottom={430} delay={4} />
      <Fala left={60} top={260} delay={4} width={420}>Tem aula segunda?</Fala>
      <Fala left={560} top={190} delay={14} width={430}>Tem aula segunda?</Fala>
      <Fala left={90} top={520} delay={22} width={470}>E terça, tem?</Fala>
      {frame > s(1.7) && <Fala left={120} top={820} delay={s(1.7)} dark={false} width={700}>Peraí que tá anotado no caderninho.</Fala>}
      <Caption>Tem <Hl>aula</Hl> segunda?</Caption>
    </AbsoluteFill>
  )
}

/** "Segundo ato!": a onda areia dourada varre a tela e o cinza vira cor. */
const SegundoAto = () => {
  const frame = useCurrentFrame()
  const r = interpolate(frame, [4, 28], [0, 160], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_banco-noite_ato1')} />
      <AbsoluteFill style={{ clipPath: `circle(${r}% at 50% 62%)` }}><Bg src={SC('cenario_banco-noite_ato2')} /></AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `circle(${r}% at 50% 62%)`, background: 'transparent', boxShadow: 'none' }} />
      <div style={{ position: 'absolute', left: '50%', top: '62%', width: `${r * 1.4}%`, aspectRatio: '1', transform: 'translate(-50%,-50%)', borderRadius: '50%', border: `10px solid ${C.sand}`, opacity: interpolate(frame, [4, 28], [0.9, 0]) }} />
      <Pose name="ari_estalando" height={900} x={540} bottom={150} delay={0} />
      <Caption>Segundo <Hl>ato</Hl>!</Caption>
    </AbsoluteFill>
  )
}

const Campo = ({ rotulo, valor, w = '100%' }: { rotulo: string; valor: string; w?: string }) => (
  <div style={{ width: w }}>
    <div style={{ fontSize: 22, color: C.muted, fontWeight: 700, marginBottom: 6 }}>{rotulo}</div>
    <div style={{ background: C.card, border: `2px solid ${C.border}`, borderRadius: 18, padding: '14px 18px', fontSize: 28, fontWeight: 600 }}>{valor}</div>
  </div>
)

const Botao = ({ children, on }: { children: string; on?: boolean }) => (
  <div style={{ textAlign: 'center', padding: '24px 0', borderRadius: 24, fontSize: 32, fontWeight: 800, background: on ? '#16a34a' : `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: on ? '#fff' : C.navy }}>
    {children}
  </div>
)

/** Ato 2: Grade de Aulas, "+ Nova Turma" e o formulário. */
const NovaTurma = () => {
  const frame = useCurrentFrame()
  const nome = 'Terça 18h · Intermediário'
  const typed = nome.slice(0, Math.max(0, Math.floor((frame - 14) / 1.6)))
  const criar = frame > s(3.5)
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_banco-noite_ato2')} dim={0.7} zoom={0.02} />
      <PhoneFrame>
        <div style={{ padding: '56px 34px' }}>
          <div style={{ fontSize: 44, fontWeight: 800, marginBottom: 18 }}>Grade de Aulas</div>
          <div style={{ display: 'flex', gap: 14, marginBottom: 26 }}>
            <div style={{ flex: 1, textAlign: 'center', padding: '16px 0', borderRadius: 20, fontSize: 28, fontWeight: 800, background: C.sand, color: C.navy }}>+ Nova Turma</div>
            <div style={{ flex: 1, textAlign: 'center', padding: '16px 0', borderRadius: 20, fontSize: 28, fontWeight: 800, background: C.card, border: `2px solid ${C.border}` }}>Gerar semana</div>
          </div>
          <Card style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <Campo rotulo="Nome da turma" valor={typed + (frame % 16 < 8 && frame < s(3.2) ? '|' : '')} />
            <div style={{ display: 'flex', gap: 14 }}><Campo rotulo="Dia da semana" valor="Terça" /><Campo rotulo="Espaço" valor="Espaço 1" /></div>
            <div style={{ display: 'flex', gap: 14 }}><Campo rotulo="Início" valor="18:00" /><Campo rotulo="Fim" valor="19:00" /><Campo rotulo="Vagas" valor="8" /></div>
            <Botao on={criar}>{criar ? '✓ Turma criada' : 'Criar Turma'}</Botao>
          </Card>
        </div>
      </PhoneFrame>
      <Pose name="dona-cida_coco" from="left" height={470} x={170} bottom={400} delay={20} />
      <Pose name="ari_falando" from="right" height={420} x={900} bottom={400} delay={14} />
      <Caption>Cada turma, <Hl>uma vez</Hl> só</Caption>
    </AbsoluteFill>
  )
}

/** "Gerar semana" e, em Configurações, a geração automática. */
const GerarSemana = () => {
  const frame = useCurrentFrame()
  const config = frame > s(2.2)
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_banco-noite_ato2')} dim={0.7} zoom={0.02} />
      <PhoneFrame>
        {!config ? (
          <div style={{ padding: '56px 34px' }}>
            <div style={{ fontSize: 44, fontWeight: 800, marginBottom: 18 }}>Grade de Aulas</div>
            <div style={{ display: 'flex', gap: 14, marginBottom: 26 }}>
              <div style={{ flex: 1, textAlign: 'center', padding: '16px 0', borderRadius: 20, fontSize: 28, fontWeight: 800, background: C.card, border: `2px solid ${C.border}` }}>+ Nova Turma</div>
              <div style={{ flex: 1, textAlign: 'center', padding: '16px 0', borderRadius: 20, fontSize: 28, fontWeight: 800, background: frame > 22 ? '#16a34a' : C.sand, color: frame > 22 ? '#fff' : C.navy, transform: `scale(${frame > 22 && frame < 32 ? 0.95 : 1})` }}>Gerar semana</div>
            </div>
            {frame > 36 && (
              <Card style={{ fontSize: 34, fontWeight: 800, textAlign: 'center', opacity: interpolate(frame, [36, 48], [0, 1], { extrapolateRight: 'clamp' }) }}>
                12 sessões · 7 reservados
              </Card>
            )}
          </div>
        ) : (
          <div style={{ padding: '56px 34px' }}>
            <div style={{ fontSize: 44, fontWeight: 800, marginBottom: 18 }}>Configurações</div>
            <Card style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div style={{ display: 'flex', gap: 18, alignItems: 'center', fontSize: 32, fontWeight: 700 }}>
                <span style={{ width: 50, height: 50, borderRadius: 12, background: frame > s(3.3) ? C.sand : 'transparent', border: `3px solid ${C.sand}`, color: C.navy, fontSize: 34, textAlign: 'center', lineHeight: '46px', flexShrink: 0 }}>{frame > s(3.3) ? '✓' : ''}</span>
                Gerar a grade da próxima semana automaticamente
              </div>
              <div style={{ display: 'flex', gap: 14 }}><Campo rotulo="Dia" valor="Domingo" /><Campo rotulo="Hora" valor="18:00" /></div>
              <Botao>Salvar geração automática</Botao>
            </Card>
          </div>
        )}
      </PhoneFrame>
      <Pose name="ari_falando" from="right" height={420} x={900} bottom={400} delay={10} />
      <Caption>Um toque: <Hl>Gerar semana</Hl><br />ou no <Hl>automático</Hl></Caption>
      <Nota delay={s(2.3)}>A geração automática vem desligada: a academia liga.</Nota>
    </AbsoluteFill>
  )
}

/** Os fixos entram nas aulas e o aluno recebe o aviso. */
const Fixos = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const nomes = ['Marina', 'Pedro', 'Camila', 'Rafa', 'Ju', 'Thiago']
  const dias = ['SEG', 'TER', 'QUA', 'QUI']
  const aviso = pop(frame, fps, s(1.7))
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_quadra-areia_ato2')} dim={0.65} zoom={0.02} />
      <div style={{ position: 'absolute', left: 60, right: 60, top: 240, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 18 }}>
        {dias.map((d, i) => (
          <div key={d} style={{ background: 'rgba(19,40,74,0.92)', border: `2px solid ${C.border}`, borderRadius: 26, padding: 18, minHeight: 520 }}>
            <div style={{ textAlign: 'center', fontSize: 32, fontWeight: 800, color: C.sand, marginBottom: 14 }}>{d}</div>
            {nomes.slice(0, 5 - (i % 2)).map((n, j) => {
              const p = pop(frame, fps, 6 + (i * 5 + j) * 2)
              return (
                <div key={n} style={{ margin: '10px 0', padding: '12px 0', borderRadius: 18, textAlign: 'center', fontSize: 26, fontWeight: 700, background: C.sand, color: C.navy, transform: `scale(${p})`, opacity: p }}>{n}</div>
              )
            })}
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', left: 90, right: 90, top: 880, padding: '28px 34px', borderRadius: 34, background: '#f3ede2', color: C.navy, boxShadow: '0 20px 60px rgba(0,0,0,0.6)', opacity: Math.min(1, aviso * 1.6), transform: `translateY(${(1 - aviso) * -80}px)` }}>
        <div style={{ fontSize: 26, fontWeight: 700, opacity: 0.7 }}>🔔 ARENA MARÉ ALTA · agora</div>
        <div style={{ fontSize: 40, fontWeight: 800 }}>Novas aulas na Arena Maré Alta</div>
        <div style={{ fontSize: 32 }}>A grade da semana já está disponível. Agende sua aula!</div>
      </div>
      <Pose name="ari_apontando" from="left" height={520} x={230} bottom={330} delay={s(0.5)} />
      <Caption>Os <Hl>fixos</Hl> já entram<br />e o aviso chega no <Hl>app</Hl> 🔔</Caption>
      <Nota delay={s(2.1)}>Fixo com plano ativo ou parceiro confirmado.</Nota>
    </AbsoluteFill>
  )
}

/** Palco: o Caderninho se aposenta, o Caos murcha, Ari fecha a cortina. */
const Final = () => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const card = frame > s(2.8)
  const p = pop(frame, fps, s(2.8))
  return (
    <AbsoluteFill>
      <Bg src={SC('cenario_palco')} />
      <div style={{ position: 'absolute', left: 50, bottom: 860, width: 640, transform: `scale(${pop(frame, fps, 4)})`, transformOrigin: 'bottom' }}>
        <Img src={T('objeto_estante')} style={{ width: '100%' }} />
        <Img src={T('caderninho_aposentado')} style={{ position: 'absolute', left: '50%', top: '4%', height: '74%' }} />
      </div>
      <Pose name="caos_derrotado" from="right" height={470} x={920} bottom={560} delay={s(0.8)} />
      <Pose name="ari_falando" from="left" height={620} x={400} bottom={190} delay={s(0.3)} />
      {!card && <Caption delay={s(0.6)}>Falta de <Hl>ferramenta</Hl>,<br />não de organização</Caption>}
      {card && (
        <AbsoluteFill style={{ background: `rgba(11,27,51,${0.94 * p})`, alignItems: 'center', justifyContent: 'center', gap: 36 }}>
          <Img src={staticFile('cupula.png')} style={{ width: 460, transform: `scale(${p})` }} />
          <div style={{ fontSize: 112, fontWeight: 800, opacity: p }}>Arena<Hl>Hub</Hl></div>
          <div style={{ fontSize: 50, fontWeight: 600, opacity: p }}>Primeiro mês grátis, sem cartão</div>
          <div style={{ marginTop: 16, padding: '26px 64px', borderRadius: 999, background: `linear-gradient(90deg, ${C.sand}, ${C.sandDeep})`, color: C.navy, fontSize: 54, fontWeight: 800, opacity: p }}>arenahub.website</div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  )
}
