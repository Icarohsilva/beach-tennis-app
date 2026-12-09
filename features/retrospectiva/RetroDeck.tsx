'use client'
// features/retrospectiva/RetroDeck.tsx
// A Retrospectiva como Stories: um cartão por vez, barras de progresso no topo, toque
// na direita avança e na esquerda volta, segurar pausa. Os cartões vêm prontos
// (`RetroCard[]`): este componente só decide qual mostrar e quando trocar.
//
// O MESMO conteúdo vira o PNG que o aluno compartilha (`cardImage.tsx`). `scope` só
// escolhe de quem é a imagem (`?escopo=arena`); os cartões mostrados são sempre os que
// o chamador passou, e nunca se cruzam com a URL do outro escopo.
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type MouseEvent,
} from 'react'
import type { RetroCard } from '@/lib/retrospectiva/cards'
import { cardImageUrl, type RetroScope } from '@/lib/retrospectiva/share'
import { isSilentFocus } from './programmaticFocus'
import { RetroCardView } from './RetroCardView'
import { ShareCardButton } from './ShareCardButton'

/** Quanto cada cartão fica na tela antes de passar sozinho. */
export const CARD_DURATION_MS = 6000
/** Soltar em até isto é um TOQUE (navega); mais que isso é só "segurei para ler". */
export const TAP_MAX_MS = 250

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

// Keyframes no próprio componente: a barra anima por CSS (compositor, sem render por
// quadro) e pausa com `animation-play-state`, mas o projeto não tem onde declarar
// esta animação fora daqui. Só caracteres inofensivos, porque o conteúdo de <style>
// não é decodificado como HTML.
const PROGRESS_KEYFRAMES = '@keyframes retro-progress{from{transform:scaleX(0)}to{transform:scaleX(1)}}'

// ---------------------------------------------------------------------------
// Fontes externas (preferência de movimento e visibilidade da aba)
// ---------------------------------------------------------------------------

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  if (typeof query.addEventListener !== 'function') return () => {}
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function getReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

// No servidor o navegador ainda não disse o que a pessoa prefere. Assumir "reduzido"
// entrega o HTML com os números finais e sem nada se mexendo, que é o estado seguro:
// quem não pediu redução ganha o movimento assim que o cliente confirmar.
const getServerReducedMotion = (): boolean => true

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}
const getPageHidden = (): boolean => document.hidden
const getServerPageHidden = (): boolean => false

/**
 * O foco que chegou foi de TECLADO (ou de leitor de tela)? Clicar num botão com o mouse
 * ou com o dedo também o foca no Chrome, e pausar o deck por isso o deixaria parado
 * depois do primeiro toque. `:focus-visible` separa os dois casos; onde o seletor não
 * existe, pausar é o lado seguro (quem lê pausa; quem toca não tinha foco no Safari).
 */
function isKeyboardFocus(target: EventTarget): boolean {
  if (!(target instanceof Element)) return true
  try {
    return target.matches(':focus-visible')
  } catch {
    return true
  }
}

// ---------------------------------------------------------------------------
// Cache da imagem
// ---------------------------------------------------------------------------

/**
 * Pede a imagem só para o navegador guardá-la. Quem compartilha depois (no gesto da
 * pessoa, onde o Safari exige que o `share` aconteça) lê do cache em vez de esperar o
 * servidor desenhar o PNG. Nunca falha para quem chama: sem rede ou sem permissão o
 * compartilhar simplesmente busca na hora.
 */
function warmImage(url: string): void {
  try {
    void Promise.resolve(fetch(url, { credentials: 'same-origin' })).catch(() => {})
  } catch {
    // `fetch` ausente ou que lançou na chamada: nada a aquecer.
  }
}

// ---------------------------------------------------------------------------
// Barras de progresso
// ---------------------------------------------------------------------------

function segmentFill(opts: {
  position: 'done' | 'current' | 'todo'
  animated: boolean
  running: boolean
}): CSSProperties {
  if (opts.position === 'done') return { transform: 'scaleX(1)' }
  if (opts.position === 'todo') return { transform: 'scaleX(0)' }
  // O atual cheio: sem animação (movimento reduzido) ou sem avanço (último cartão).
  if (!opts.animated) return { transform: 'scaleX(1)' }
  return {
    animationName: 'retro-progress',
    animationDuration: `${CARD_DURATION_MS}ms`,
    animationTimingFunction: 'linear',
    animationFillMode: 'forwards',
    animationPlayState: opts.running ? 'running' : 'paused',
  }
}

// ---------------------------------------------------------------------------
// Deck
// ---------------------------------------------------------------------------

interface RetroDeckProps {
  cards: RetroCard[]
  scope: RetroScope
}

export function RetroDeck({ cards, scope }: RetroDeckProps) {
  const reduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerReducedMotion)
  const pageHidden = useSyncExternalStore(subscribeVisibility, getPageHidden, getServerPageHidden)
  const [index, setIndex] = useState(0)
  const [holding, setHolding] = useState(false)
  // Foco de teclado dentro do deck e compartilhamento em andamento: mais duas razões
  // para o relógio parar (WCAG 2.2.2: conteúdo que se move sozinho por mais de 5 s
  // precisa de pausa que o teclado alcance).
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)

  const last = cards.length - 1
  // `cards` pode encolher com o deck aberto: o índice nunca aponta para fora da lista.
  const current = Math.min(index, Math.max(last, 0))
  const card: RetroCard | undefined = cards[current]

  // Só corre o relógio com o cartão à vista, sem dedo segurando, sem foco de teclado
  // dentro do deck, sem compartilhamento em andamento, sem movimento reduzido e antes do
  // último (o deck não dá a volta). Qualquer uma das razões basta para parar.
  const advancing = !reduced && current < last
  const running = advancing && !holding && !pageHidden && !keyboardFocus && !shareBusy

  // Quanto falta do cartão. Pausar e retomar não pode devolver os 6 s inteiros (quem
  // segura repetidas vezes nunca sairia do cartão), então o saldo é guardado por cartão.
  const budget = useRef({ index: -1, remainingMs: CARD_DURATION_MS })

  useEffect(() => {
    if (!running) return
    if (budget.current.index !== current) {
      budget.current = { index: current, remainingMs: CARD_DURATION_MS }
    }
    const startedAt = Date.now()
    const timer = setTimeout(() => setIndex(current + 1), budget.current.remainingMs)
    return () => {
      clearTimeout(timer)
      // Desconta o que correu. Se a limpeza veio de uma troca de cartão, o saldo
      // descontado é o do cartão que SAIU (o do novo é refeito no início do efeito).
      budget.current.remainingMs = Math.max(0, budget.current.remainingMs - (Date.now() - startedAt))
    }
  }, [running, current])

  // Aquece a imagem do cartão atual e a do próximo, uma vez por URL.
  const warmed = useRef(new Set<string>())
  useEffect(() => {
    for (const target of [cards[current], cards[current + 1]]) {
      if (!target) continue
      const url = cardImageUrl(target.kind, scope)
      if (warmed.current.has(url)) continue
      warmed.current.add(url)
      warmImage(url)
    }
  }, [cards, current, scope])

  // Segurar × tocar. `click` é quem navega (é o que o teclado e o leitor de tela
  // disparam); o ponteiro só decide se aquele click deve ser engolido.
  const holdStartedAt = useRef<number | null>(null)
  const swallowClick = useRef(false)

  function handlePointerDown() {
    holdStartedAt.current = Date.now()
    swallowClick.current = false
    setHolding(true)
  }

  function handlePointerUp() {
    const startedAt = holdStartedAt.current
    holdStartedAt.current = null
    setHolding(false)
    // Segurou mais que um toque: era para ler. O click que o navegador dispara ao
    // soltar não pode virar navegação.
    swallowClick.current = startedAt !== null && Date.now() - startedAt > TAP_MAX_MS
  }

  function handlePointerAbort() {
    holdStartedAt.current = null
    setHolding(false)
  }

  function step(delta: 1 | -1) {
    setIndex(Math.min(Math.max(current + delta, 0), last))
  }

  function handleZoneClick(delta: 1 | -1) {
    if (swallowClick.current) {
      swallowClick.current = false
      return
    }
    step(delta)
  }

  if (!card) return null

  const zoneProps = {
    type: 'button' as const,
    onPointerDown: handlePointerDown,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerAbort,
    onPointerLeave: handlePointerAbort,
    // Segurar no Android abre o menu de contexto e cancela o gesto.
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
    // O anel só entra com foco de teclado confirmado pelo deck (`keyboardFocus`), além do
    // `:focus-visible`. O foco que o palco põe ao abrir não conta (ver `onFocus`): sem este
    // segundo critério, o navegador que o marca como `:focus-visible` emolduraria a metade
    // esquerda da tela antes de qualquer tecla. Num Tab de verdade o `onFocus` liga o estado
    // no mesmo evento, antes de o quadro ser pintado.
    className: [
      'h-full w-1/2 cursor-default touch-manipulation select-none bg-transparent [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] focus-visible:outline-none',
      keyboardFocus && 'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
    ]
      .filter(Boolean)
      .join(' '),
  }

  return (
    <div
      role="region"
      aria-roledescription="carrossel"
      aria-label="Retrospectiva 2026"
      onKeyDown={(event) => {
        // Ativar uma zona pelo teclado sempre começa com um keydown: um "segurei" antigo
        // que nunca recebeu o click (o navegador não o dispara em todo gesto longo)
        // não pode engolir esta ativação.
        swallowClick.current = false
        // Tecla apertada aqui dentro é uso por teclado, ainda que o foco tenha chegado
        // por clique: o deck fica parado até o foco sair dele.
        setKeyboardFocus(true)
        if (event.key === 'ArrowRight') step(1)
        else if (event.key === 'ArrowLeft') step(-1)
      }}
      onFocus={(event: FocusEvent) => {
        // Foco que o próprio palco pôs ao abrir (`focusSilently`) não é de teclado: num documento
        // novo o Chromium o marcaria como `:focus-visible` e o deck ficaria parado no cartão 1.
        // A marca é síncrona (o evento sai de dentro do `focus()`), sem temporizador.
        if (isSilentFocus()) return
        setKeyboardFocus(isKeyboardFocus(event.target))
      }}
      onBlur={(event: FocusEvent) => {
        // Só conta como sair quando o foco vai para FORA do deck: passar de uma zona
        // para o botão de compartilhar não é sair.
        const next = event.relatedTarget
        if (next instanceof Node && event.currentTarget.contains(next)) return
        setKeyboardFocus(false)
      }}
      className="relative mx-auto h-[100dvh] w-full max-w-md overflow-hidden bg-surface text-white"
    >
      <style>{PROGRESS_KEYFRAMES}</style>

      {/* key = índice: cada cartão monta do zero, e a contagem dos números recomeça. */}
      <RetroCardView key={current} card={card} animate={!reduced} />

      {/* Zonas de toque: ficam POR CIMA do cartão e POR BAIXO das barras e do botão. */}
      <div className="absolute inset-0 z-10 flex">
        <button
          {...zoneProps}
          aria-label="Cartão anterior"
          aria-disabled={current === 0}
          onClick={() => handleZoneClick(-1)}
        />
        <button
          {...zoneProps}
          aria-label="Próximo cartão"
          aria-disabled={current === last}
          onClick={() => handleZoneClick(1)}
        />
      </div>

      <div
        data-testid="retro-progress"
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex gap-1 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
      >
        {cards.map((item, i) => {
          const position = i < current ? 'done' : i === current ? 'current' : 'todo'
          return (
            <div key={`${item.kind}-${i}`} className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full origin-left rounded-full bg-brand-400"
                style={segmentFill({ position, animated: advancing, running })}
              />
            </div>
          )
        })}
      </div>

      <p className="sr-only" aria-live="polite">{`Cartão ${current + 1} de ${cards.length}`}</p>

      {/* O rodapé inteiro ignora o toque (`pointer-events-none`, também o contêiner de
          dentro): as zonas de navegação continuam recebendo em toda a faixa de baixo,
          onde fica o polegar. Só o botão de compartilhar se declara alvo de toque. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-safe">
        <div className="pointer-events-none flex justify-center pb-4 pt-2">
          {/* Sem `key`: remontar ao trocar de cartão tirava o foco do botão e descartava
              o "Gerando…" em andamento. */}
          <ShareCardButton kind={card.kind} scope={scope} onBusyChange={setShareBusy} />
        </div>
      </div>
    </div>
  )
}
