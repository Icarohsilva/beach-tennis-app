// features/retrospectiva/programmaticFocus.ts
// Foco que o PRÓPRIO app põe num controle (o palco, ao abrir) não é intenção de teclado.
//
// O deck pausa e desenha o anel por "o foco que chegou é :focus-visible?". Só que, num
// documento novo (recarga, partida a frio do PWA, link compartilhado) e sem nenhum toque
// antes, o Chromium responde SIM para um `focus()` de script: o foco programático herda a
// heurística do teclado. Resultado medido: o palco focava "Cartão anterior", o deck lia
// aquilo como teclado, parava no cartão 1 e emoldurava metade da tela. Depois de um clique
// ou toque a mesma chamada dá NÃO, por isso o caminho de dentro do app (home -> palco)
// nunca mostrou o defeito.
//
// A saída são duas camadas, cada uma cobrindo o que a outra não alcança:
//  1. `focusVisible: false` no próprio `focus()`: o navegador deixa de marcar o elemento
//     como `:focus-visible` (verificado no Chromium 158; o que ignora a opção a descarta).
//  2. Uma marca SÍNCRONA em volta da chamada. O evento de foco é disparado de dentro do
//     `focus()`, então quem o escuta (o deck) pergunta `isSilentFocus()` e ignora o que veio
//     daqui, sem depender de o navegador respeitar a opção e sem nenhum temporizador.
//
// Foco de teclado de verdade (um Tab depois, uma seta) segue pelo caminho de sempre.
//
// Custo conhecido: quem chega por teclado (Enter no cartão da home) também entra sem pausa
// nem anel; a primeira tecla dentro do deck pausa (`onKeyDown`) e o Tab seguinte acende o
// anel. Não há como separar "carga direta" de "chegada por teclado" na hora de montar: o
// `:focus-visible` é o mesmo nos dois e `navigator.userActivation.hasBeenActive` já vem
// `true` em documento novo aberto pelo navegador (medido no Chromium), então não serve.

/** `FocusOptions` ainda sem `focusVisible` no lib.dom do TypeScript. */
type SilentFocusOptions = FocusOptions & { focusVisible?: boolean }

let depth = 0

/** Foca `el` sem que isso conte como uso de teclado (ver o cabeçalho). */
export function focusSilently(el: HTMLElement, options: FocusOptions = {}): void {
  const silent: SilentFocusOptions = { ...options, focusVisible: false }
  depth += 1
  try {
    el.focus(silent)
  } finally {
    depth -= 1
  }
}

/** Há um `focusSilently` em andamento? Só é verdade DENTRO do `focus()`, nos handlers síncronos. */
export function isSilentFocus(): boolean {
  return depth > 0
}
