// Peças comuns dos vídeos do Teatro (moldura do celular, nota de rodapé, balão de fala).
import type { ReactNode } from 'react'
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { C } from './theme'
import { pop } from './TeatroD01V1'

/** Celular centralizado: entra com mola e mostra a tela dentro. */
export const PhoneFrame = ({ children, top = 110, height = 1290 }: { children: ReactNode; top?: number; height?: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = pop(frame, fps, 0)
  return (
    <div
      style={{
        position: 'absolute', left: '50%', top, width: 760, height,
        transform: `translateX(-50%) scale(${0.6 + p * 0.4})`, opacity: p,
        borderRadius: 78, background: '#050b17', padding: 18, boxShadow: '0 40px 120px rgba(0,0,0,0.7)',
        border: '4px solid #24426b',
      }}
    >
      <div style={{ width: '100%', height: '100%', borderRadius: 62, overflow: 'hidden', background: C.bg, position: 'relative' }}>
        {children}
      </div>
    </div>
  )
}

/** Linha pequena de aviso embaixo da legenda (as condições do roteiro). */
export const Nota = ({ children, delay = 0 }: { children: ReactNode; delay?: number }) => {
  const frame = useCurrentFrame()
  const o = interpolate(frame, [delay, delay + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  return (
    <div style={{ position: 'absolute', left: 80, right: 80, bottom: 70, textAlign: 'center', fontSize: 34, fontWeight: 600, color: '#e8d3b0', opacity: o, textShadow: '0 3px 14px rgba(0,0,0,0.9)' }}>
      {children}
    </div>
  )
}

/** Balão de fala/chat que pula para dentro da cena. */
export const Fala = ({
  children, left, top, delay = 0, dark = true, width,
}: { children: ReactNode; left: number; top: number; delay?: number; dark?: boolean; width?: number }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = pop(frame, fps, delay)
  return (
    <div
      style={{
        position: 'absolute', left, top, width, padding: '24px 36px', borderRadius: 36, fontSize: 46, fontWeight: 700,
        background: dark ? '#1f2c44' : '#f3ede2', color: dark ? '#fff' : '#0b1b33', opacity: Math.min(1, p * 1.6),
        transform: `scale(${0.6 + p * 0.4})`, transformOrigin: 'bottom left', boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
      }}
    >
      {children}
    </div>
  )
}

export const Fade = ({ children, at, dur = 12 }: { children: ReactNode; at: number; dur?: number }) => {
  const f = useCurrentFrame()
  return <AbsoluteFill style={{ opacity: interpolate(f, [at, at + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>{children}</AbsoluteFill>
}
