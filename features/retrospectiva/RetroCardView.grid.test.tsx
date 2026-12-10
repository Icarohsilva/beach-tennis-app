// features/retrospectiva/RetroCardView.grid.test.tsx
// A variante `grid` do `RetroCardView` (miniatura 9:16 da tela do dono) e a garantia de que o
// `deck` (tela cheia do aluno) segue exatamente como era.
//
// O jsdom não calcula layout, então aqui só se prova QUAL estilo cada variante aplica. Que o
// conteúdo cabe na caixa em 224/288/343/382 px foi medido num Chromium de verdade (ver o
// relatório da Task 10); a bancada permanente entra na Task 11.
import { describe, it, expect, afterEach } from 'vitest'
import type { CSSProperties } from 'react'
import { render, screen, cleanup } from '@testing-library/react'
import { DEFAULT_BRAND_COLOR } from '@/lib/branding/palette'
import { accentVars } from '@/lib/branding/theme'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import { RetroCardView } from './RetroCardView'

afterEach(cleanup)

const cardWith = (stats: RetroCard['stats'], extra: Partial<RetroCard> = {}): RetroCard => ({
  kind: 'arena_numeros',
  eyebrow: 'Os números',
  headline: 'O movimento da arena',
  stats,
  ...extra,
})

const STATS = [
  { value: '1.234', label: 'treinos' },
  { value: '87', label: 'alunos que treinaram' },
]

/** O `ul > li > div` do número em destaque de cada estatística, na ordem. */
const valueDivs = (container: HTMLElement) => Array.from(container.querySelectorAll('li > div:first-child'))

/** Todo elemento do cartão que tem classe, para varrer "nenhum deles usa X". */
const allClasses = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[class]')).flatMap((el) => Array.from(el.classList))

/** Múltiplo de `--u` do tamanho de fonte (`text-[length:calc(var(--u)*12)]` → 12). */
function unitsOf(el: Element): number {
  const match = Array.from(el.classList)
    .map((c) => /^text-\[length:calc\(var\(--u\)\*([\d.]+)\)\]$/.exec(c))
    .find((m) => m !== null)
  if (!match) throw new Error(`sem tamanho em --u: ${el.className}`)
  return Number(match[1])
}

// O cartão repõe a escala padrão (areia da logo) na própria raiz: é isso que o impede de herdar a
// cor da academia do layout em volta. O jsdom serializa o `style` como "--brand-50: 250 246 239; ...;".
const PLATFORM_STYLE = Object.entries(accentVars(DEFAULT_BRAND_COLOR))
  .map(([name, value]) => `${name}: ${value};`)
  .join(' ')

describe('RetroCardView: o deck (padrão) não mudou', () => {
  // O HTML que o cartão tinha ANTES da variante `grid` (conferido rodando este teste no
  // `RetroCardView` do commit anterior). Escrito por extenso de propósito: qualquer classe que
  // o deck ganhe ou perca (folga das barras, tamanhos por altura da janela, área segura)
  // aparece aqui como diferença. O `leading-*` não está no HTML porque o tailwind-merge do
  // `cn` o descarta diante de `text-4xl`/`text-5xl`: é como o deck sempre foi.
  const DECK_HTML =
    `<section aria-label="Os números" style="${PLATFORM_STYLE}" class="relative flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-surface from-40% to-[#16305a] px-6 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-[calc(env(safe-area-inset-top)+3rem)] [@media(max-height:720px)]:pt-[calc(env(safe-area-inset-top)+2.25rem)]">` +
    '<div aria-hidden="true" class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgb(52_102_170/0.4)_0%,transparent_60%)]"></div>' +
    '<div class="relative my-auto min-w-0">' +
    '<p class="break-words text-xs font-semibold uppercase tracking-[0.2em] text-brand-400 xs:text-sm">Os números</p>' +
    '<div aria-hidden="true" class="mb-5 mt-3 h-1 w-14 rounded-full bg-brand-400 [@media(max-height:720px)]:mb-3 [@media(max-height:720px)]:mt-2"></div>' +
    '<h2 class="break-words font-extrabold text-white text-4xl xs:text-5xl [@media(max-height:720px)]:text-3xl">O movimento da arena</h2>' +
    '<ul class="mt-8 flex flex-col [@media(max-height:720px)]:mt-3">' +
    '<li class="min-w-0 border-t border-white/15 py-4 first:border-t-0 first:pt-0 last:pb-0 [@media(max-height:720px)]:py-1.5">' +
    '<div class="break-words font-extrabold tabular-nums text-brand-400 text-5xl xs:text-6xl [@media(max-height:720px)]:text-4xl">1.234</div>' +
    '<div class="mt-2 text-base font-semibold leading-snug text-white/80 xs:text-lg [@media(max-height:720px)]:mt-1 [@media(max-height:720px)]:text-sm">treinos</div>' +
    '</li>' +
    '<li class="min-w-0 border-t border-white/15 py-4 first:border-t-0 first:pt-0 last:pb-0 [@media(max-height:720px)]:py-1.5">' +
    '<div class="break-words font-extrabold tabular-nums text-brand-400 text-5xl xs:text-6xl [@media(max-height:720px)]:text-4xl">87</div>' +
    '<div class="mt-2 text-base font-semibold leading-snug text-white/80 xs:text-lg [@media(max-height:720px)]:mt-1 [@media(max-height:720px)]:text-sm">alunos que treinaram</div>' +
    '</li></ul>' +
    '<p class="mt-8 break-words text-base font-semibold leading-snug text-white/70 xs:text-lg [@media(max-height:720px)]:mt-3 [@media(max-height:720px)]:text-sm">22 jul a 8 dez</p>' +
    '</div></section>'

  it('sem `layout`, o HTML é idêntico ao de antes da variante grid', () => {
    const { container } = render(
      <RetroCardView animate={false} card={cardWith(STATS, { note: '22 jul a 8 dez' })} />,
    )
    expect(container.innerHTML).toBe(DECK_HTML)
  })

  it('`layout="deck"` explícito é o mesmo que omitir', () => {
    const { container } = render(
      <RetroCardView animate={false} layout="deck" card={cardWith(STATS, { note: '22 jul a 8 dez' })} />,
    )
    expect(container.innerHTML).toBe(DECK_HTML)
  })

  it('a cor da academia que o layout põe em volta não chega ao cartão (deck e grade)', () => {
    for (const layout of ['deck', 'grid'] as const) {
      const { container, unmount } = render(
        <div style={{ '--brand-400': '59 130 246' } as CSSProperties}>
          <RetroCardView animate={false} layout={layout} card={cardWith(STATS)} />
        </div>,
      )
      const section = container.querySelector('section') as HTMLElement
      expect(section.style.getPropertyValue('--brand-400')).toBe('217 185 140')
      unmount()
    }
  })

  it('o fundo termina no azul da plataforma, não numa escala de cor da arena', () => {
    for (const layout of ['deck', 'grid'] as const) {
      const { container, unmount } = render(<RetroCardView animate={false} layout={layout} card={cardWith(STATS)} />)
      const section = container.querySelector('section') as HTMLElement
      expect(section).toHaveClass('to-[#16305a]')
      expect(section.className).not.toMatch(/to-brand-/)
      unmount()
    }
  })

  it('o deck não vira container nem usa a unidade da grade', () => {
    const { container } = render(<RetroCardView animate={false} card={cardWith(STATS)} />)
    const classes = allClasses(container)
    expect(classes).not.toContain('[container-type:inline-size]')
    expect(classes.some((c) => c.includes('--u'))).toBe(false)
  })
})

describe('RetroCardView: layout="grid"', () => {
  it('o cartão é o container, sem a folga do deck (barras, botão e área segura)', () => {
    render(<RetroCardView animate={false} layout="grid" card={cardWith(STATS)} />)
    const section = screen.getByRole('region', { name: 'Os números' })
    expect(section).toHaveClass('[container-type:inline-size]', 'h-full', 'overflow-hidden')
    for (const gutter of ['px-6', 'pb-[calc(env(safe-area-inset-bottom)+6rem)]']) {
      expect(section).not.toHaveClass(gutter)
    }
    expect(section.className).not.toContain('env(safe-area')
  })

  it('nada na variante depende da altura da JANELA: tudo vem da largura do cartão', () => {
    const { container } = render(
      <RetroCardView animate={false} layout="grid" card={cardWith(STATS, { note: '22 jul a 8 dez' })} />,
    )
    expect(container.innerHTML).not.toContain('max-height')
    expect(container.innerHTML).not.toContain('env(safe-area')
    // E os tamanhos do deck (text-4xl, xs:text-5xl...) não sobraram misturados.
    expect(allClasses(container).filter((c) => /^(xs:)?text-(xs|sm|base|lg|[2-9]?xl)$/.test(c))).toEqual([])
  })

  it('a unidade `--u` é 1cqw onde o navegador tem container query e um px fixo onde não tem', () => {
    const { container } = render(<RetroCardView animate={false} layout="grid" card={cardWith(STATS)} />)
    const inner = container.querySelector('section > div.my-auto') as HTMLElement
    // O descendente do container (não o próprio container: ali o cqw olharia o ANCESTRAL).
    expect(inner).toHaveClass('[--u:2.2px]', 'supports-[width:1cqw]:[--u:1cqw]')
    expect(container.querySelector('section')).not.toHaveClass('[--u:2.2px]')
  })

  it('todo tamanho de fonte é múltiplo de `--u`, e os textos pequenos têm piso em px', () => {
    const { container } = render(
      <RetroCardView animate={false} layout="grid" card={cardWith(STATS, { note: '22 jul a 8 dez' })} />,
    )
    const sizes = allClasses(container).filter((c) => c.startsWith('text-[length:'))
    expect(sizes.length).toBeGreaterThanOrEqual(4)
    for (const size of sizes) expect(size).toContain('var(--u)')
    // Eyebrow, rótulos e nota: o piso de 10px impede o 4% de uma caixa de 224 px (9 px).
    const small = [
      screen.getByText('Os números'),
      screen.getByText('treinos'),
      screen.getByText('alunos que treinaram'),
      screen.getByText('22 jul a 8 dez'),
    ]
    for (const el of small) expect(el.className).toMatch(/text-\[length:max\(10px,/)
  })

  it('manchete e número mantêm a altura de linha apertada (o `cn` não a descarta)', () => {
    const { container } = render(<RetroCardView animate={false} layout="grid" card={cardWith(STATS)} />)
    // `text-[length:...]` não traz altura de linha como o `text-4xl` do deck: se o `leading-*`
    // se perdesse, o texto herdaria 1,5 do corpo da página e o cartão ficaria ~25% mais alto.
    expect(screen.getByRole('heading')).toHaveClass('leading-tight')
    for (const value of valueDivs(container)) expect(value).toHaveClass('leading-none')
  })

  it('o número em destaque encolhe quando há mais estatísticas empilhadas', () => {
    const sizeFor = (n: number) => {
      const stats = Array.from({ length: n }, (_, i) => ({ value: String(10 + i), label: `rótulo ${i}` }))
      const { container, unmount } = render(<RetroCardView animate={false} layout="grid" card={cardWith(stats)} />)
      const size = unitsOf(valueDivs(container)[0])
      unmount()
      return size
    }
    const [um, dois, tres, quatro] = [sizeFor(1), sizeFor(2), sizeFor(3), sizeFor(4)]
    expect(um).toBeGreaterThan(dois)
    expect(dois).toBeGreaterThan(tres)
    expect(tres).toBeGreaterThan(quatro)
  })

  it('o valor comprido ("segunda-feira") não fica do tamanho de um número curto', () => {
    const { container } = render(
      <RetroCardView
        animate={false}
        layout="grid"
        card={cardWith([
          { value: '19', label: 'horário' },
          { value: 'segunda-feira', label: 'dia' },
        ])}
      />,
    )
    const [curto, longo] = valueDivs(container)
    expect(unitsOf(longo)).toBeLessThan(unitsOf(curto))
  })

  it('mostra o mesmo conteúdo do deck: eyebrow, manchete, estatísticas e nota', () => {
    render(<RetroCardView animate={false} layout="grid" card={cardWith(STATS, { note: '22 jul a 8 dez' })} />)
    expect(screen.getByText('Os números')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'O movimento da arena' })).toBeInTheDocument()
    expect(screen.getByText('1.234')).toBeInTheDocument()
    expect(screen.getByText('alunos que treinaram')).toBeInTheDocument()
    expect(screen.getByText('22 jul a 8 dez')).toBeInTheDocument()
  })

  it('cartão sem estatísticas (a abertura) continua sem lista', () => {
    render(<RetroCardView animate={false} layout="grid" card={cardWith([])} />)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('a manchete de nome de arena comprido ganha o tamanho menor', () => {
    const curta = render(<RetroCardView animate={false} layout="grid" card={cardWith([], { headline: 'O 2026 da Sol' })} />)
    const tamanhoCurta = unitsOf(screen.getByRole('heading'))
    curta.unmount()
    render(
      <RetroCardView
        animate={false}
        layout="grid"
        card={cardWith([], { headline: 'O 2026 da Arena Beach Tennis Sol e Mar do Litoral Norte de Santa Cata' })}
      />,
    )
    expect(unitsOf(screen.getByRole('heading'))).toBeLessThan(tamanhoCurta)
  })
})
