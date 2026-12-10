'use client'
// features/retrospectiva/RetroStage.tsx
// O palco do deck dentro do layout do aluno: tela cheia, por cima do cabeçalho (z-40) e da
// BottomNav (z-50), sem rolagem por trás e com uma saída visível.
//
// POR QUE PORTAL. O `PullToRefresh` do layout, no app instalado (standalone), embrulha as páginas
// num <div> com `transform: translateY(...)`. Um `transform` (até o `translateY(0px)` de repouso)
// faz do ancestral o bloco de contenção do `position: fixed`: um `fixed inset-0` ali dentro
// ocuparia o tamanho do conteúdo da página, e não o da tela (medido em Chromium: 375x40 em vez de
// 375x700), e o z-index ficaria preso ao contexto dele, abaixo da BottomNav. Montado direto no
// <body> o palco não tem ancestral com transform. Custo: sai de dentro do <div> do layout que
// carrega as variáveis `--brand-*` da arena, então elas são repostas na raiz do palco.
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { startNavigation } from '@/components/ui/NavigationProgress'
import { DEFAULT_BRAND_COLOR } from '@/lib/branding/palette'
import { accentVars } from '@/lib/branding/theme'
import { backgroundScopeOf, isolateBackground, moveFocusInto, restoreFocus } from './stageIsolation'

const EXIT_HREF = '/home'

/**
 * Eventos de toque que o `PullToRefresh` escuta no `document` para armar o refresh. Contê-los
 * na raiz do palco é seguro para o deck: ele navega e pausa por eventos de PONTEIRO e de click,
 * que são outros eventos e continuam subindo normalmente.
 */
const TOUCH_EVENTS = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const

// `document` só existe no cliente. `useSyncExternalStore` entrega `false` na renderização do
// servidor e na hidratação, e `true` depois: sem divergência de HTML e sem setState em efeito.
const subscribeNever = () => () => {}
const isClient = () => true
const isServer = () => false

interface RetroStageProps {
  children: ReactNode
}

// O portal sai do `div` do layout, que é quem põe as variáveis `brand-*` com a cor da academia.
// O palco as repõe com a escala PADRÃO (areia da logo), e não com a da arena: a Retrospectiva é
// azul-marinho e areia, a identidade da plataforma, igual à imagem compartilhada.
const PLATFORM_VARS = accentVars(DEFAULT_BRAND_COLOR)

export function RetroStage({ children }: RetroStageProps) {
  const router = useRouter()
  const mounted = useSyncExternalStore(subscribeNever, isClient, isServer)
  const rootRef = useRef<HTMLElement | null>(null)
  const anchorRef = useRef<HTMLSpanElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)

  // Trava a rolagem do fundo e o puxar-para-atualizar NATIVO do navegador (overscroll da raiz)
  // enquanto o palco existe, devolvendo o que havia antes (um modal pode ter travado primeiro).
  useEffect(() => {
    const root = document.documentElement
    const previousOverflow = document.body.style.overflow
    const previousOverscroll = root.style.getPropertyValue('overscroll-behavior-y')
    document.body.style.overflow = 'hidden'
    root.style.setProperty('overscroll-behavior-y', 'contain')
    return () => {
      document.body.style.overflow = previousOverflow
      if (previousOverscroll) root.style.setProperty('overscroll-behavior-y', previousOverscroll)
      else root.style.removeProperty('overscroll-behavior-y')
    }
  }, [])

  // Escape sai, como o botão. Avisa a barra de navegação antes: navegação por código não passa
  // pelo listener de clique dela.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      startNavigation()
      router.push(EXIT_HREF)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [router])

  // Fundo e foco. O portal é o ÚLTIMO filho do <body>: sem isto o cabeçalho e a BottomNav do
  // layout, que vêm antes, seguem focáveis e lidos por baixo do overlay, e o foco fica no <body>
  // (o Tab gastaria uma dezena de paradas escondidas antes de chegar ao palco, e as setas do
  // deck só funcionam com o foco dentro dele). Na entrada: o foco anterior é guardado ANTES de
  // isolar (isolar um elemento focado o desfocaria), o fundo vira `inert` e o foco vai para o
  // primeiro controle do deck. Na saída: desfaz e devolve o foco. Roda uma vez por montagem
  // (`mounted`), então um re-render do deck nunca rouba o foco de volta.
  useEffect(() => {
    const stage = rootRef.current
    if (!stage) return
    const previous = document.activeElement
    const scope = backgroundScopeOf(anchorRef.current)
    const release = scope ? isolateBackground(scope) : null
    moveFocusInto(contentRef.current, stage)
    return () => {
      release?.()
      restoreFocus(previous)
    }
  }, [mounted])

  // Toque dentro do palco nunca chega ao `PullToRefresh`: arrastar para baixo sobre o deck
  // armaria o refresh (e, passando de 70 px, um `router.refresh()` por baixo da retrospectiva).
  // `passive`: o handler só para a propagação, nunca cancela o gesto.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const contain = (event: Event) => event.stopPropagation()
    for (const type of TOUCH_EVENTS) root.addEventListener(type, contain, { passive: true })
    return () => {
      for (const type of TOUCH_EVENTS) root.removeEventListener(type, contain)
    }
  }, [mounted])

  // O marcador escondido fica na posição normal do palco na árvore (dentro do layout): é por
  // ele que se acha a raiz do layout a isolar. Existe também no servidor e na hidratação.
  return (
    <>
      <span ref={anchorRef} hidden />
      {mounted
        ? createPortal(
            <section
              ref={rootRef}
              aria-label="Retrospectiva 2026"
              tabIndex={-1}
              style={PLATFORM_VARS}
              className="fixed inset-0 z-[60] overflow-hidden overscroll-contain bg-surface text-white focus:outline-none"
            >
              {/* A saída fica ANTES do deck na ordem do documento (o Shift+Tab a partir do primeiro
                  controle do deck chega a ela) e acima dele na pilha (z-30 > z-20 do deck). Todo
                  contêiner ignora o toque e só o Button o recebe: a faixa em volta continua sendo
                  zona de navegação do deck. */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-30">
                <div className="pointer-events-none mx-auto flex max-w-md justify-end px-3 pt-[calc(max(0.75rem,env(safe-area-inset-top))+1rem)]">
                  {/* O link é a parada do teclado e quem tem o nome; o Button dentro é só a forma
                      (superfície e sombra de botão) e o alvo do toque, então sai do foco e da leitura. */}
                  <Link
                    href={EXIT_HREF}
                    aria-label="Sair da retrospectiva"
                    className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    <Button
                      variant="secondary"
                      tabIndex={-1}
                      aria-hidden="true"
                      className="pointer-events-auto h-10 w-10 p-0"
                    >
                      <X className="h-5 w-5" aria-hidden />
                    </Button>
                  </Link>
                </div>
              </div>
              {/* Bloco comum, sem estilo: o deck continua centrando-se sozinho (mx-auto max-w-md).
                  É daqui que sai o primeiro controle a receber o foco. */}
              <div ref={contentRef}>{children}</div>
            </section>,
            document.body,
          )
        : null}
    </>
  )
}
