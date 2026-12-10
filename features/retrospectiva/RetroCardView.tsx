'use client'
// features/retrospectiva/RetroCardView.tsx
// Um cartão da Retrospectiva na tela. Só apresenta: quem decide qual cartão aparece,
// quando e com que movimento é o `RetroDeck`.
//
// Mostra o MESMO conteúdo do PNG de 1080x1920 (`cardImage.tsx`): os dois leem o mesmo
// `RetroCard`, e é por isso que o número da tela e o da imagem compartilhada nunca
// divergem. O que muda é só o desenho, a contagem animada dos números.
import { useEffect, useState } from 'react'
import { accentVars } from '@/lib/branding/theme'
import { DEFAULT_BRAND_COLOR } from '@/lib/branding/palette'
import type { RetroCard, RetroStat } from '@/lib/retrospectiva/cards'
import { formatInt } from '@/lib/retrospectiva/format'
import { cn } from '@/lib/utils/cn'
import {
  GRID_BAR,
  GRID_EYEBROW,
  GRID_INNER,
  GRID_LIST,
  GRID_NOTE,
  GRID_SECTION,
  gridHeadlineClass,
  gridItemClass,
  gridLabelClass,
  gridValueClass,
} from './gridStyle'

/** Duração da contagem dos números, em ms. */
export const COUNT_UP_MS = 900

const PLAIN_INT = /^\d+$/
// Os cartões já chegam formatados por `formatInt`, então "1.234" é a forma comum de
// um número grande. Reconhecer só o inteiro puro pularia a contagem de todo valor
// de quatro dígitos para cima, em silêncio.
const GROUPED_INT = /^\d{1,3}(\.\d{3})+$/

/** Valor inteiro contável ("34", "1.234") → o número; qualquer outro texto → `null`. */
export function parseCountable(value: string): number | null {
  if (PLAIN_INT.test(value)) return Number(value)
  if (GROUPED_INT.test(value)) return Number(value.replace(/\./g, ''))
  return null
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

/**
 * O número em destaque. Com `animate` e valor inteiro, conta de 0 até o valor; com
 * qualquer outra combinação mostra o texto como veio ("terça-feira", "19h", "setembro").
 */
function StatValue({ value, animate }: { value: string; animate: boolean }) {
  const target = animate ? parseCountable(value) : null
  const [shown, setShown] = useState(() => (target === null ? value : formatInt(0)))

  useEffect(() => {
    if (target === null) {
      setShown(value)
      return
    }
    setShown(formatInt(0))
    let frame = 0
    let startedAt: number | null = null
    const tick = (now: number) => {
      // O relógio é o do próprio quadro: sem `performance.now()` por fora, a contagem
      // anda com o mesmo tempo que o navegador (e o teste) entrega ao `requestAnimationFrame`.
      if (startedAt === null) startedAt = now
      const progress = Math.min((now - startedAt) / COUNT_UP_MS, 1)
      // No último quadro volta o texto ORIGINAL, não `formatInt(target)`: um "1234" cru
      // não pode virar "1.234" só por ter sido contado.
      setShown(progress < 1 ? formatInt(easeOut(progress) * target) : value)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, value])

  if (target === null || shown === value) return <>{value}</>
  // Contando: o leitor de tela recebe o valor final desde o começo, e os dígitos que
  // sobem ficam de fora (anunciar 0, 3, 11, 24... seria ruído).
  return (
    <>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{shown}</span>
    </>
  )
}

// Celular baixo (iPhone SE tem 568 px de altura, muitos Android 640): quatro estatísticas
// mais manchete e nota não cabem nos tamanhos de uma tela alta. O variante é escrito por
// extenso em cada classe porque o Tailwind só gera o que lê literalmente no código.
//
// Os tamanhos abaixo foram medidos renderizando o pior cartão (o resumo: manchete de duas
// linhas, quatro estatísticas e nota) em 320x568, 360x640 e 375x812.
//
// O degrau compacto vale até 720 px de altura (`max-height:720px`), não 700: com o nome de
// arena de 50 letras, o resumo em 400 a 448 px de largura invadia a faixa de 96 px reservada
// ao Compartilhar nas alturas de 701 a 717 (+17/+13/+8/+3 px a 701/705/710/715) e só cabia de
// 720 em diante. Mexer no número pede mexer junto na bancada (`tests/responsive.spec.ts`
// mede o deck a 568, 701 e 720 px) e nos testes que fixam as classes.

/**
 * Tamanho do número conforme a quantidade de estatísticas do cartão: quatro empilhadas
 * têm de caber na altura de um celular, e nome por extenso ("quinta-feira") não cabe no
 * tamanho de um número em 320 px. `break-words` é a rede de segurança, não a regra.
 */
function valueSizeClass(count: number, value: string): string {
  const long = value.length > 9
  if (count <= 1) {
    return long
      ? 'text-5xl xs:text-6xl [@media(max-height:720px)]:text-4xl'
      : 'text-7xl xs:text-8xl [@media(max-height:720px)]:text-6xl'
  }
  if (count === 2) {
    return long
      ? 'text-4xl xs:text-5xl [@media(max-height:720px)]:text-3xl'
      : 'text-5xl xs:text-6xl [@media(max-height:720px)]:text-4xl'
  }
  return long
    ? 'text-3xl xs:text-4xl [@media(max-height:720px)]:text-2xl'
    : 'text-4xl xs:text-5xl [@media(max-height:720px)]:text-2xl'
}

function headlineSizeClass(text: string): string {
  if (text.length <= 26) return 'text-4xl xs:text-5xl [@media(max-height:720px)]:text-3xl'
  if (text.length <= 46) return 'text-3xl xs:text-4xl [@media(max-height:720px)]:text-2xl'
  return 'text-2xl xs:text-3xl [@media(max-height:720px)]:text-xl'
}

function StatItem({
  stat,
  count,
  animate,
  layout,
}: {
  stat: RetroStat
  count: number
  animate: boolean
  layout: RetroCardLayout
}) {
  if (layout === 'grid') {
    return (
      <li className={gridItemClass(count)}>
        <div className={cn('break-words font-extrabold tabular-nums text-brand-400', gridValueClass(count, stat.value))}>
          <StatValue value={stat.value} animate={animate} />
        </div>
        <div className={gridLabelClass(count)}>{stat.label}</div>
      </li>
    )
  }
  return (
    <li className="min-w-0 border-t border-white/15 py-4 first:border-t-0 first:pt-0 last:pb-0 [@media(max-height:720px)]:py-1.5">
      <div
        className={cn(
          'break-words font-extrabold leading-none tabular-nums text-brand-400',
          valueSizeClass(count, stat.value),
        )}
      >
        <StatValue value={stat.value} animate={animate} />
      </div>
      <div className="mt-2 text-base font-semibold leading-snug text-white/80 xs:text-lg [@media(max-height:720px)]:mt-1 [@media(max-height:720px)]:text-sm">
        {stat.label}
      </div>
    </li>
  )
}

/**
 * Onde o cartão é montado. `deck` (padrão) é a tela cheia do aluno, com folga para as
 * barras de progresso e o botão sobrepostos; `grid` é a miniatura 9:16 da tela do dono,
 * que se dimensiona pela largura do PRÓPRIO cartão (ver `gridStyle.ts`).
 */
export type RetroCardLayout = 'deck' | 'grid'

interface RetroCardViewProps {
  card: RetroCard
  /** Conta os números de 0 até o valor. Desligado, o valor final aparece de uma vez. */
  animate: boolean
  /** Padrão `deck`. `grid` exige uma caixa de altura definida (o cartão preenche 100%). */
  layout?: RetroCardLayout
}

// Cores da PLATAFORMA (azul-marinho e areia da logo), nunca as da arena cliente: o cartão é
// o mesmo da imagem compartilhada (`cardImage.tsx`), que também ignora `brand_color`. Os
// tokens `brand-*` do Tailwind seguem as variáveis do ancestral (o layout do aluno e o do
// admin as põem com a cor da academia), então o cartão as repõe aqui, na própria raiz, com a
// escala padrão: `text-brand-400` vira a areia da logo onde quer que o cartão seja montado.
const PLATFORM_VARS = accentVars(DEFAULT_BRAND_COLOR)

export function RetroCardView({ card, animate, layout = 'deck' }: RetroCardViewProps) {
  const count = card.stats.length
  const grid = layout === 'grid'
  return (
    <section
      aria-label={card.eyebrow}
      style={PLATFORM_VARS}
      // Deck: folga em cima para as barras de progresso e embaixo para o botão de compartilhar
      // (o deck os põe por cima do cartão), ambas somadas à área segura do aparelho.
      className={
        grid
          ? GRID_SECTION
          : 'relative flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-surface from-40% to-[#16305a] px-6 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-[calc(env(safe-area-inset-top)+3rem)] [@media(max-height:720px)]:pt-[calc(env(safe-area-inset-top)+2.25rem)]'
      }
    >
      {/* Brilho azul no canto, como na imagem. Decorativo. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgb(52_102_170/0.4)_0%,transparent_60%)]"
      />
      {/* `my-auto` e não `justify-center` no pai: quando o conteúdo passa da altura, o
          excesso vai só para baixo, e a manchete nunca some por trás das barras. */}
      <div className={grid ? GRID_INNER : 'relative my-auto min-w-0'}>
        <p
          className={
            grid
              ? GRID_EYEBROW
              : 'break-words text-xs font-semibold uppercase tracking-[0.2em] text-brand-400 xs:text-sm'
          }
        >
          {card.eyebrow}
        </p>
        <div
          aria-hidden="true"
          className={
            grid
              ? GRID_BAR
              : 'mb-5 mt-3 h-1 w-14 rounded-full bg-brand-400 [@media(max-height:720px)]:mb-3 [@media(max-height:720px)]:mt-2'
          }
        />
        <h2
          className={
            grid
              ? cn('break-words font-extrabold text-white', gridHeadlineClass(card.headline, count))
              : cn('break-words font-extrabold leading-tight text-white', headlineSizeClass(card.headline))
          }
        >
          {card.headline}
        </h2>

        {count > 0 ? (
          <ul className={grid ? GRID_LIST : 'mt-8 flex flex-col [@media(max-height:720px)]:mt-3'}>
            {card.stats.map((stat, i) => (
              <StatItem key={`${stat.label}-${i}`} stat={stat} count={count} animate={animate} layout={layout} />
            ))}
          </ul>
        ) : null}

        {card.note ? (
          <p
            className={
              grid
                ? GRID_NOTE
                : 'mt-8 break-words text-base font-semibold leading-snug text-white/70 xs:text-lg [@media(max-height:720px)]:mt-3 [@media(max-height:720px)]:text-sm'
            }
          >
            {card.note}
          </p>
        ) : null}
      </div>
    </section>
  )
}
