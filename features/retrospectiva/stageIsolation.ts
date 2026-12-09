// features/retrospectiva/stageIsolation.ts
// O que o palco da Retrospectiva faz com o RESTO da página enquanto está aberto: tira o fundo do
// teclado e do leitor de tela (`inert`) e cuida de para onde vai o foco na entrada e na saída.
// Só DOM, sem React: o `RetroStage` chama daqui de dentro de um efeito.
//
// O palco sobe para o <body> por portal e é o ÚLTIMO filho dele. Sem isto, o cabeçalho, a
// BottomNav e o rodapé do layout, que vêm antes na ordem do documento, ficam focáveis e lidos
// por baixo do overlay opaco, e o Tab gasta uma dezena de paradas neles antes de chegar ao deck.

import { focusSilently } from './programmaticFocus'

const INERT = 'inert'

/** Todo modal do app (InstallSheet, ConfirmDialog, SessionModal…) se declara assim. */
const MODAL = '[aria-modal="true"]'

/**
 * A parte do documento que o palco isola: o filho do <body> que contém o `anchor` (um marcador
 * escondido que o palco deixa na posição normal dele na árvore), ou seja, a raiz do layout em que
 * a página foi montada. Os outros filhos do <body> NÃO entram: são camadas globais que têm de
 * continuar acima do palco (CookieBanner z-70, aviso de atualização, barra de navegação, anúncio
 * de rota do Next) e os portais que nascem depois (ConfirmDialog, modais).
 */
export function backgroundScopeOf(anchor: Element | null): HTMLElement | null {
  let node: Element | null = anchor
  while (node && node.parentElement && node.parentElement !== document.body) node = node.parentElement
  return node instanceof HTMLElement && node.parentElement === document.body ? node : null
}

/** Mudança que obriga a refazer a conta: apareceu/sumiu um modal, ou mexeram numa região viva. */
function needsRefresh(record: MutationRecord): boolean {
  const touchesModal = (nodes: NodeList) =>
    Array.from(nodes).some((n) => n instanceof Element && (n.matches(MODAL) || n.querySelector(MODAL) !== null))
  if (touchesModal(record.addedNodes) || touchesModal(record.removedNodes)) return true
  // Dentro de um trecho inerte ou dentro de um modal mantido nada muda o que está isolado. Fora
  // dos dois (um ancestral do modal) pode ter chegado um irmão novo, que precisa ser isolado.
  const target = record.target instanceof Element ? record.target : record.target.parentElement
  return target !== null && target.closest(`[${INERT}], ${MODAL}`) === null
}

/**
 * Marca `inert` no que está dentro de `scope`, menos os modais abertos ali dentro (e a cadeia
 * de ancestrais deles, cujos OUTROS filhos ficam inertes). O InstallSheet, por exemplo, mora
 * dentro do layout e aparece acima do palco (z-75), então precisa continuar clicável e
 * alcançável; ele pode chegar DEPOIS do palco (o convite de instalar decide após hidratar), por
 * isso um MutationObserver refaz a conta quando um modal entra ou sai.
 *
 * Devolve a função que desfaz: tira o `inert` SÓ do que foi marcado aqui. Quem já tinha `inert`
 * antes continua com o atributo exatamente como estava (não é tocado nem registrado).
 */
export function isolateBackground(scope: HTMLElement): () => void {
  const marked = new Set<Element>()

  const clear = () => {
    marked.forEach((el) => el.removeAttribute(INERT))
    marked.clear()
  }

  const apply = () => {
    const keep = Array.from(scope.querySelectorAll(MODAL))
    const visit = (el: Element) => {
      if (keep.includes(el)) return
      if (!keep.some((k) => el.contains(k))) {
        if (!el.hasAttribute(INERT)) {
          el.setAttribute(INERT, '')
          marked.add(el)
        }
        return
      }
      for (const child of Array.from(el.children)) visit(child)
    }
    visit(scope)
  }

  apply()

  const observer = new MutationObserver((records) => {
    if (!records.some(needsRefresh)) return
    clear()
    apply()
  })
  observer.observe(scope, { childList: true, subtree: true })

  return () => {
    observer.disconnect()
    clear()
  }
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

function firstTabbable(container: HTMLElement): HTMLElement | null {
  for (const el of Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))) {
    if (el.getAttribute('tabindex') === '-1') continue
    if ('disabled' in el && (el as HTMLButtonElement).disabled) continue
    if (el.closest(`[${INERT}]`)) continue
    return el
  }
  return null
}

/**
 * Leva o foco para dentro do palco: o primeiro controle do CONTEÚDO (o deck), para que as setas
 * já funcionem e um Tab chegue ao resto. A saída fica fora de `content`, então não é a primeira
 * parada. Sem controle nenhum no conteúdo, o foco vai para a própria raiz (`tabIndex={-1}`).
 */
export function moveFocusInto(content: HTMLElement | null, stage: HTMLElement): void {
  const target = (content && firstTabbable(content)) ?? stage
  // Silencioso: esse foco é do app, não do teclado (num documento novo o Chromium o trataria
  // como `:focus-visible`, e o deck pausaria e emolduraria a tela). Ver programmaticFocus.ts.
  focusSilently(target, { preventScroll: true })
}

/**
 * Devolve o foco a quem o tinha antes do palco, se ele ainda existe. Só quando o foco caiu no
 * <body> (o palco saiu e levou o foco): quem já o levou a outro lugar fica onde está.
 */
export function restoreFocus(previous: Element | null): void {
  if (!(previous instanceof HTMLElement)) return
  if (previous === document.body || previous === document.documentElement) return
  if (!previous.isConnected) return
  const active = document.activeElement
  if (active && active !== document.body) return
  previous.focus({ preventScroll: true })
}
