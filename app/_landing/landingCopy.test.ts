// app/_landing/landingCopy.test.ts
// @vitest-environment node
//
// Guarda de regressão no estilo de lib/utils/gridBaseColumns.test.ts: lê os
// arquivos da landing e barra o que o design doc decidiu cortar. Decisão de
// tratamento não tem como ser testada por comportamento — a página renderiza
// igual com ou sem ela —, então o que sobra é análise estática do fonte.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const page = readFileSync('app/page.tsx', 'utf8')

/** O fonte sem comentários: o que sobra é o que vai para a tela. */
function semComentarios(src: string): string {
  return src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

describe('decisões de tratamento da landing', () => {
  it('os textos da landing não usam travessão', () => {
    // Pedido do dono do produto: travessão em texto de tela lê como texto de IA.
    // Comentário de código pode usar; só o que renderiza é barrado.
    // Todo .tsx de app/_landing, inclusive os componentes que as próximas
    // tarefas criam: a regra vale para a página inteira, não para os arquivos
    // que existiam quando ela foi pedida.
    const componentes = readdirSync('app/_landing')
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => `app/_landing/${f}`)
    for (const arquivo of ['app/page.tsx', ...componentes]) {
      expect(semComentarios(readFileSync(arquivo, 'utf8')), arquivo).not.toContain('\u2014')
    }
  })

  it('a seção de problema deu lugar ao diferencial', () => {
    expect(page).not.toContain('problemCard')
    expect(page).toContain('LigaShowcase')
  })

  it('a página inteira não fala mais em grupo de WhatsApp como inimigo', () => {
    // Só a frase de confronto. WhatsApp como canal (bolha, suporte, convite de
    // aluno) continua existindo e não é barrado.
    expect(page).not.toMatch(/grupo de\s*(<[^>]*>)?\s*WhatsApp/i)
  })

  it('a Liga mostrada vem de lib/landing/showcase, sem ponto digitado', () => {
    const src = readFileSync('app/_landing/LigaShowcase.tsx', 'utf8')
    expect(src).toContain('@/lib/landing/showcase')
    // "+10", "+50 pts": peso de ponto escrito no JSX é o que envelhece em
    // silêncio quando o motor muda.
    expect(semComentarios(src)).not.toMatch(/\+\s?\d/)
  })

  it('o 3D do Wellhub desliga em celular e sob movimento reduzido', () => {
    const css = readFileSync('app/_landing/wellhub-stage.module.css', 'utf8')
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toMatch(/@media \(max-width: 6[34]0px\)/)
    // Desligar a perspectiva é o que impede o transform de pintar fora da tela
    // em 320px: o 3D desenha fora da caixa de layout, o elemento "mede certo e
    // pinta errado", e o overflow-x: clip esconde o estouro sem barra de rolagem.
    expect(css).toMatch(/perspective:\s*none|transform:\s*none/)
    // Sem backdrop-filter dentro do contexto 3D: os dois juntos derrubam Android
    // de entrada. Comentário de CSS fica de fora: o arquivo explica a regra citando o nome.
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toContain('backdrop-filter')
  })

  it('o estado em repouso do Wellhub conta a história sem animação', () => {
    // Sob movimento reduzido o check-in tem de aparecer JÁ CHEGADO, não ausente.
    // Por isso o texto que conta a história é estático no JSX; a animação é só
    // o trajeto decorativo.
    const tsx = readFileSync('app/_landing/WellhubStage.tsx', 'utf8')
    expect(tsx).toContain('Check-in confirmado')
    expect(tsx).toContain('via Wellhub')
    const css = readFileSync('app/_landing/wellhub-stage.module.css', 'utf8')
    const reduced = css.slice(css.indexOf('prefers-reduced-motion'))
    expect(reduced).toMatch(/animation:\s*none/)
  })

  it('não promete paridade com o TotalPass no bloco de integração', () => {
    expect(readFileSync('app/_landing/WellhubStage.tsx', 'utf8')).not.toContain('TotalPass')
    // A seção do Wellhub, do id dela até a seguinte, sem comentários.
    const renderizado = semComentarios(page)
    const bloco = renderizado.slice(renderizado.indexOf('id="wellhub"'), renderizado.indexOf('id="rec"'))
    expect(bloco).toContain('WellhubStage')
    expect(bloco).not.toContain('TotalPass')
  })

  it('não existe placeholder de logo visível no bloco do Wellhub', () => {
    // Regra global: nada é mergeado com placeholder de logo visível. O nome da
    // marca em texto é referência; uma caixa desenhada fingindo ser o logo não é.
    const tsx = readFileSync('app/_landing/WellhubStage.tsx', 'utf8')
    expect(tsx.toLowerCase()).not.toMatch(/placeholder|logo aqui|your logo|lorem/)
  })

  it('"Arena" e "Hub" são um item flex só, não dois', () => {
    // .logo é flex com gap (símbolo + nome). Texto solto + <span> dentro dele
    // viram DOIS itens flex, e o gap separa "Arena" de "Hub". A marca tem de
    // estar embrulhada em um elemento único.
    expect(page).not.toMatch(/(?<!<span className=\{s\.wordmark\}>)Arena<span className=\{s\.dot\}>Hub<\/span>/)
    const embrulhadas = page.match(/<span className=\{s\.wordmark\}>Arena<span className=\{s\.dot\}>Hub<\/span><\/span>/g) ?? []
    expect(embrulhadas).toHaveLength(2) // cabeçalho e rodapé
  })

  it('nenhum rótulo de botão termina em seta', () => {
    expect(page).not.toMatch(/→\s*</)
  })

  it('o hero não confronta mais o caderninho nem o grupo de WhatsApp', () => {
    // A fatia do <header> até a seção seguinte. A asserção da página INTEIRA
    // mora logo abaixo e só fica verde quando a seção "Problema" sai — é outra
    // tarefa, e separar as duas é o que deixa cada uma vermelha e verde no
    // momento em que a mudança acontece.
    const hero = page.slice(page.indexOf('{/* HERO */}'), page.indexOf('{/* SPORTS'))
    expect(hero.toLowerCase()).not.toContain('caderninho')
    expect(hero).not.toMatch(/grupo de\s*\{?'?\s*WhatsApp/i)
  })

  it('a foto do hero é servida otimizada, não crua', () => {
    // next/image gera srcset e dimensiona; url(/landing/hero.jpg) no CSS entrega
    // os 1600x1067 originais para quem abre o link no 4G da quadra.
    const css = readFileSync('app/_landing/hero-stage.module.css', 'utf8')
    expect(css).not.toMatch(/url\(['"]?\/landing\/hero\.jpg/)
    expect(readFileSync('app/_landing/HeroStage.tsx', 'utf8')).toContain('next/image')
  })

  it('o texto do hero tem camada de escurecimento sobre a foto', () => {
    const css = readFileSync('app/_landing/hero-stage.module.css', 'utf8')
    expect(css).toMatch(/linear-gradient|rgba\(/)
  })

  it('os três degraus de elevação existem e são usados', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    for (const token of ['--lift-1', '--lift-2', '--lift-3', '--well']) {
      expect(css).toContain(`${token}:`)
    }
  })
})
