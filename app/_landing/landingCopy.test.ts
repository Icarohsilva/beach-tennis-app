// app/_landing/landingCopy.test.ts
// @vitest-environment node
//
// Guarda de regressão no estilo de lib/utils/gridBaseColumns.test.ts: lê os
// arquivos da landing e barra o que o design doc decidiu cortar. Decisão de
// tratamento não tem como ser testada por comportamento — a página renderiza
// igual com ou sem ela —, então o que sobra é análise estática do fonte.
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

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

  it('os rótulos de seção não são caixa alta espaçada', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    const i = css.indexOf('.labelUp')
    expect(css.slice(i, css.indexOf('}', i))).not.toContain('text-transform: uppercase')
  })

  it('recursos e passos têm relevo, e o ícone do recurso é um nicho afundado', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    const bloco = (sel: string) => {
      const i = css.search(new RegExp(`^\\${sel}\\s*\\{`, 'm'))
      return css.slice(i, css.indexOf('}', i))
    }
    expect(bloco('.feat')).toContain('var(--lift-2)')
    expect(bloco('.step')).toContain('var(--lift-2)')
    expect(bloco('.featIc')).toContain('var(--well)')
  })

  it('a copy dos recursos cita a regra pela constante, sem número digitado', () => {
    const renderizado = semComentarios(page)
    expect(renderizado).toContain('classRuleHighlights()')
    // "5h" digitado envelhece em silêncio quando CANCELLATION_WINDOW_HOURS mudar.
    expect(renderizado).not.toMatch(/\b5h\b/)
    expect(renderizado).not.toContain('dor de cabeça')
  })

  it('a seção da demo não confronta caderno nem WhatsApp', () => {
    const demo = page.slice(page.indexOf('id="demo"'), page.indexOf('id="alunos"'))
    expect(demo.toLowerCase()).not.toContain('caderno')
    expect(demo).not.toMatch(/sem\s+WhatsApp/i)
  })

  it('o Reveal só envolve os dois blocos em que a entrada é parte do argumento', () => {
    // Quando toda seção entra deslizando, nada entra: é o default genérico que
    // a página está deixando. Fica a placa da Liga e as placas 3D do Wellhub.
    const usos = page.match(/<Reveal[\s>]/g) ?? []
    expect(usos).toHaveLength(2)
    expect(page).toMatch(/<Reveal>\s*<LigaShowcase/)
    expect(page).toMatch(/<Reveal>\s*<WellhubStage/)
  })

  it('o título de seção tem escala fluida e tracking fechado', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    const i = css.indexOf('.khead h2')
    const regra = css.slice(i, css.indexOf('}', i))
    expect(regra).toMatch(/clamp\(/)
    expect(regra).toMatch(/letter-spacing:\s*-0\.0[3-9]/)
  })

  it('o CTA fixo e a bolha do WhatsApp usam os degraus de elevação', () => {
    expect(readFileSync('app/_landing/sticky-cta.module.css', 'utf8')).toContain('var(--lift-3)')
    expect(readFileSync('app/_landing/whatsapp-chat.module.css', 'utf8')).toContain('var(--lift-3)')
  })

  it('o preço não é mais ancorado no barato', () => {
    expect(page).not.toContain('menos que uma aula avulsa')
    expect(page).not.toContain('PRICE_DAILY')
    // O valor continua vindo de PLATFORM_PLAN, e a letra miúda do contrato fica.
    expect(page).toContain('PLATFORM_PLAN')
    expect(page).toContain('/legal/contrato-assinatura-saas')
  })

  it('a migração é respondida por onboarding assistido, não por importação', () => {
    expect(page).toMatch(/monta a sua arena|montamos a sua arena/i)
    // Não existe importador de alunos no repositório: a página não pode prometer um.
    expect(page).not.toMatch(/import(a|ação) (dos|de) (seus )?dados/i)
    expect(page.toLowerCase()).not.toContain('caderno')
  })

  it('a faixa de plataforma não afirma o que o código não prova', () => {
    const renderizado = semComentarios(page)
    for (const claim of ['LGPD', 'uptime', 'SLA', 'backup']) {
      expect(renderizado, claim).not.toContain(claim)
    }
    // A arena só exporta planilha DE TORNEIO (confrontos, camisas, lista do
    // grupo). Não há exportação da base de alunos nem do financeiro, então
    // "seus dados exportáveis" prometeria mais do que o código entrega.
    expect(renderizado).not.toMatch(/dados exportáve|exportação de dados|exporte seus dados/i)
    expect(renderizado).toContain('data-platform-band')
    expect(renderizado).toContain('href="#legal"')
  })

  it('o depoimento da Academia Hudson Barros está na página, verbatim, antes do preço', () => {
    const texto = page.replace(/\s+/g, ' ')
    const depoimento =
      'O aplicativo ArenaHub salvou meus dias. Muito prático e fácil de manusear. ' +
      'Organizou minha agenda de aulas, facilitou os check-ins do Wellhub e TotalPass. ' +
      'O controle de presença, os créditos gerados. Tudo de bom. É um aplicativo completo. ' +
      'Recomendo demais.'
    expect(texto).toContain(depoimento)
    expect(texto).toContain('Academia Hudson Barros')
    // Prova social identificada: modalidade e cidade, como a auditoria pediu.
    expect(texto).toContain('Beach Tennis, Contagem/MG')
    expect(texto.indexOf(depoimento)).toBeLessThan(texto.indexOf('id="preco"'))
  })

  it('"Para alunos" virou faixa: sem foto, sem números flutuantes e fora do menu', () => {
    expect(page).not.toContain('floatingStat')
    expect(page).not.toContain('s.shot')
    expect(page).not.toContain('href="#alunos"')
    expect(page).toContain('href="/arenas"')
  })

  it('o gradiente .hl existe em um lugar só: o hero', () => {
    // Repetido em toda seção é tell de página gerada (Decisão 9 do design doc).
    expect(page.match(/s\.hl\b/g) ?? []).toHaveLength(1)
    expect(page.indexOf('s.hl')).toBeLessThan(page.indexOf('{/* SPORTS'))
  })

  it('a promessa do hero não passa do que o código entrega', () => {
    const hero = page.slice(page.indexOf('{/* HERO */}'), page.indexOf('{/* SPORTS'))
    expect(hero).not.toMatch(/exportáve/i)
  })

  it('o cartão de preço usa o degrau mais alto', () => {
    const css = readFileSync('app/landing.module.css', 'utf8')
    const i = css.search(/^\.priceCard\s*\{/m)
    expect(css.slice(i, css.indexOf('}', i))).toContain('var(--lift-3)')
  })

  it('as duas metades do nome (Arena + Orbi) são um item flex só, não dois', () => {
    // .logo é flex com gap (símbolo + nome). Texto solto + <span> dentro dele
    // viram DOIS itens flex, e o gap separa as duas metades. A marca tem de
    // estar embrulhada em um elemento único. As metades vêm de BRAND.wordmark
    // (lib/brand.ts): digitar o nome aqui foi o que deixou "ArenaHub" na landing
    // depois da troca de nome.
    expect(page).not.toMatch(/(?<!<span className=\{s\.wordmark\}>)\{BRAND\.wordmark\.light\}<span className=\{s\.dot\}>/)
    const embrulhadas =
      page.match(
        /<span className=\{s\.wordmark\}>\{BRAND\.wordmark\.light\}<span className=\{s\.dot\}>\{BRAND\.wordmark\.gold\}<\/span><\/span>/g,
      ) ?? []
    expect(embrulhadas).toHaveLength(2) // cabeçalho e rodapé
    expect(page).not.toMatch(/Arena<span className=\{s\.dot\}>/) // nada de nome digitado à mão
  })

  it('nenhum rótulo de botão termina em seta, em nenhum componente da landing', () => {
    // Inclui StickyCta e os demais de app/_landing: a guarda olhava só page.tsx e
    // o CTA fixo do rodapé seguiu com "Criar conta grátis →".
    const componentes = readdirSync('app/_landing')
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => `app/_landing/${f}`)
    for (const arquivo of ['app/page.tsx', ...componentes]) {
      expect(semComentarios(readFileSync(arquivo, 'utf8')), arquivo).not.toMatch(/\u2192/)
    }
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

  it('o aluno sai do corpo da página e vira link discreto no menu', () => {
    // Auditoria de conversão: a página fala com o dono da arena; o aluno que
    // chegou por engano tem um caminho, mas ele não disputa a rolagem.
    const nav = page.slice(page.indexOf('<nav'), page.indexOf('</nav>'))
    expect(nav).toContain('href="/arenas"')
    expect(nav).toMatch(/Sou aluno/)
    expect(page).not.toContain('id="alunos"')
    expect(page).not.toContain('Para quem joga')
  })

  it('a letra miúda do contrato fica depois do botão, não entre o preço e a oferta', () => {
    const card = page.slice(page.indexOf('className={s.priceCard}'), page.indexOf('{/* PLATAFORMA'))
    expect(card.indexOf('href="/criar-academia"')).toBeGreaterThan(-1)
    expect(card.indexOf('priceFinePrint')).toBeGreaterThan(card.indexOf('href="/criar-academia"'))
    // Uma vez só: a nota do contrato é do cartão de preço, não do CTA final.
    expect(page.match(/priceFinePrint/g) ?? []).toHaveLength(1)
  })

  it('todo "check" vem do mesmo ícone, não de glifo de texto', () => {
    // O U+2713 cai em fonte de fallback e já saiu como caixa vazia em PDF/Android.
    const renderizado = semComentarios(page)
    expect(renderizado).not.toContain('\u2713')
    expect(renderizado).toContain('<CheckIcon')
  })

  it('a página publica dados estruturados com o preço vindo de PLATFORM_PLAN', () => {
    expect(page).toContain('application/ld+json')
    expect(page).toContain('SoftwareApplication')
    expect(page).toMatch(/price:\s*PLATFORM_PLAN\.priceMonthly/)
    expect(page).toContain("canonical: '/'")
  })

  it('a landing mede visita e clique de conversão com o Umami, sem cookie', () => {
    const analytics = readFileSync('app/_landing/Analytics.tsx', 'utf8')
    expect(analytics).toContain('https://cloud.umami.is/script.js')
    expect(analytics).toContain('a0b9417e-f980-4e3f-9698-ed2972260dc5')
    // Só conta o domínio de produção: preview e localhost não sujam o funil.
    expect(analytics).toContain('data-domains="arenahub.website"')
    expect(page).toContain('<Analytics />')

    // Todo caminho de cadastro e de conversa tem evento nomeado, e cada
    // posição tem nome próprio: é o que diz QUAL botão converte.
    const eventos = Array.from((page + readFileSync('app/_landing/StickyCta.tsx', 'utf8')).matchAll(/data-umami-event="([^"]+)"/g)).map((m) => m[1])
    for (const nome of [
      'cta-criar-conta-nav',
      'cta-criar-conta-hero',
      'cta-ver-funcionando',
      'cta-criar-conta-preco',
      'cta-criar-conta-final',
      'cta-criar-conta-sticky',
      'cta-whatsapp-final',
      'link-sou-aluno',
    ]) {
      expect(eventos, nome).toContain(nome)
    }
    expect(new Set(eventos).size).toBe(eventos.length)
  })

  it('o depoimento leva o logo da academia, com texto alternativo', () => {
    const figura = page.slice(page.indexOf('<figure'), page.indexOf('</figure>'))
    expect(figura).toContain('/landing/hudson-barros.png')
    expect(figura).toMatch(/alt="Logo da Academia Hudson Barros/)
    expect(existsSync('public/landing/hudson-barros.png')).toBe(true)
  })

  it('o simulador da Liga usa as regras reais e não inventa nota de corte', () => {
    const sim = readFileSync('app/_landing/LigaSimulator.tsx', 'utf8')
    const css = readFileSync('app/_landing/liga-simulator.module.css', 'utf8')
    expect(sim).toContain('@/lib/landing/ligaSimulator')
    // Nenhum peso digitado no JSX: tudo vem do motor.
    expect(semComentarios(sim)).not.toMatch(/\+\s?\d/)
    // A divisão sobe por posição no fechamento; "faltam N pontos para o Ouro"
    // descreveria uma regra que o app não tem.
    expect(semComentarios(sim)).not.toMatch(/faltam|pontos? para/i)
    expect(page).toContain('<LigaSimulator />')
    // Coluna do celular declarada (defeito 5 do CLAUDE.md).
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/)
    expect(css).toContain('focus-visible')
  })
})
