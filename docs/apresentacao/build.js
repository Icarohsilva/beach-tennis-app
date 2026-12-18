const pptxgen = require('pptxgenjs')
const { applyTheme } = require('/root/.claude/skills/synced/92bc4cd1-7c33-4c9a-ba11-584b0cdceece_fd917f2d-2599-49ad-8154-708a06977f77/pptx/scripts/apply_theme.js')

const THEME = { name: 'ArenaOrbi', headFontFace: 'Cambria', bodyFontFace: 'Calibri',
  colors: { dk1: '0B1B33', lt1: 'FFFFFF', dk2: '13284A', lt2: 'F3EDE2', accent1: 'D9B98C', accent2: 'A8834F', accent3: '24426B', accent4: '6FCF97', accent5: 'E07A5F', accent6: '8FB8E8', hlink: 'D9B98C', folHlink: 'A8834F' } }
const BG = '0B1B33', CARD = '13284A', LINE = '24426B', SAND = 'D9B98C', CREAM = 'F3EDE2', MUTED = 'A9B8CF', OK = '6FCF97', NO = 'E07A5F'

const pres = new pptxgen()
pres.layout = 'LAYOUT_WIDE'
pres.theme = { headFontFace: 'Cambria', bodyFontFace: 'Calibri' }
pres.title = 'ArenaOrbi - apresentação'

function base(title, kicker) {
  const s = pres.addSlide()
  s.background = { color: BG }
  s.addText(kicker, { x: 0.6, y: 0.35, w: 9, h: 0.3, fontSize: 12, bold: true, color: SAND, charSpacing: 3, margin: 0, isTextBox: true, objectName: 'kicker' })
  s.addText(title, { x: 0.6, y: 0.65, w: 12.1, h: 0.8, fontSize: 34, bold: true, fontFace: 'Cambria', color: CREAM, margin: 0, valign: 'top', isTextBox: true, objectName: 'title' })
  return s
}
const SITE = 'https://www.arenahub.website'
function pill(s, text, x, y, w, path) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h: 0.42, fill: { color: SAND }, rectRadius: 0.2, objectName: 'demo-pill' })
  s.addText(text, { x, y, w, h: 0.42, fontSize: 13, bold: true, color: BG, align: 'center', valign: 'middle', margin: 0, isTextBox: true, hyperlink: { url: SITE + path, tooltip: SITE + path } })
}
function card(s, x, y, w, h) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: CARD }, line: { color: LINE, width: 0.75 }, rectRadius: 0.12, objectName: 'card' })
}

// ---------- 1. Capa
{
  const s = pres.addSlide(); s.background = { color: BG }
  s.addText([{ text: 'Arena', options: { color: CREAM } }, { text: 'Orbi', options: { color: SAND } }], { x: 0.7, y: 0.7, w: 6, h: 0.9, fontSize: 54, bold: true, fontFace: 'Cambria', margin: 0, isTextBox: true })
  s.addText('Gestão de arenas e academias, do aluno ao dono', { x: 0.7, y: 1.7, w: 5.6, h: 1.1, fontSize: 24, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  s.addText('Aulas, presença, cobrança, quadras, torneios e comunidade em um sistema só: no navegador e no celular.', { x: 0.7, y: 2.95, w: 5.3, h: 1.0, fontSize: 16, color: MUTED, margin: 0, valign: 'top', isTextBox: true })
  s.addText('Projeto em fase inicial, construído com vibe coding (IA) e validado com testes automatizados.', { x: 0.7, y: 4.1, w: 5.3, h: 0.8, fontSize: 16, bold: true, color: SAND, margin: 0, valign: 'top', isTextBox: true })
  pill(s, 'Ao vivo: tela do aluno', 0.7, 5.3, 2.5, '/home')
  pill(s, 'Ao vivo: painel da arena', 3.35, 5.3, 2.65, '/admin')
  const st = [['3', 'camadas de teste'], ['2', 'frentes: painel web e app'], ['1', 'pessoa construindo']]
  st.forEach((r, i) => {
    const x = 0.7 + i * 2.0
    card(s, x, 6.05, 1.85, 0.95)
    s.addText(r[0], { x: x + 0.15, y: 6.1, w: 0.5, h: 0.85, fontSize: 28, bold: true, fontFace: 'Cambria', color: SAND, margin: 0, valign: 'middle', isTextBox: true })
    s.addText(r[1], { x: x + 0.65, y: 6.1, w: 1.15, h: 0.85, fontSize: 12, color: CREAM, margin: 0, valign: 'middle', isTextBox: true })
  })
  s.addImage({ path: 'img/web-landing.png', x: 6.45, y: 1.45, w: 6.3, h: 4.2, objectName: 'print-landing', altText: 'Página inicial do ArenaOrbi' })
  s.addText('Página inicial pública do sistema', { x: 6.45, y: 5.75, w: 6.3, h: 0.3, fontSize: 12, color: MUTED, align: 'center', margin: 0, isTextBox: true })
  s.addNotes('ABERTURA (2 min). Contar que estou começando o projeto, feito com vibe coding, mas com testes em tudo. Abrir o sistema ao vivo: mostrar rapidamente a home do aluno e o painel da arena.')
}

// ---------- 2. Dor + concorrentes
{
  const s = base('A dor: a arena vive de WhatsApp e planilha', 'DOR DE MERCADO E CONCORRENTES')
  const dores = ['Agenda de aulas e quadras espalhada em grupos de WhatsApp', 'Cobrança manual: mensalidade, avulsa e day use', 'Presença sem controle: ninguém sabe quem realmente treina', 'Torneio no papel, com sorteio e placar na mão', 'Sem ligação com Wellhub/TotalPass nem retenção do aluno']
  card(s, 0.6, 1.65, 4.5, 4.7)
  s.addText(dores.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < dores.length - 1, paraSpaceAfter: 8 } })), { x: 0.85, y: 1.8, w: 4.05, h: 4.4, fontSize: 15, color: CREAM, valign: 'top', margin: 0, isTextBox: true })
  const hd = (t, c) => ({ text: t, options: { bold: true, color: c || BG, fill: { color: c ? CARD : SAND }, align: 'center', valign: 'middle', fontSize: 12 } })
  const y = { text: '●', options: { color: OK, align: 'center', fontSize: 16 } }, n = { text: '–', options: { color: NO, align: 'center', fontSize: 16 } }, p = { text: '◐', options: { color: SAND, align: 'center', fontSize: 16 } }
  const lab = (t) => ({ text: t, options: { color: CREAM, fontSize: 13, align: 'left' } })
  const rows = [
    [hd('', null), hd('Apps de reserva (Playtomic, Letzplay)'), hd('ERP de academia (Tecnofit, Pacto)'), hd('WhatsApp + planilha'), hd('ArenaOrbi')],
    [lab('Aluguel/reserva de quadra'), y, n, n, y],
    [lab('Aulas, cota e presença'), p, y, n, y],
    [lab('Cobrança e planos'), p, y, n, y],
    [lab('Torneios e ranking'), p, n, n, y],
    [lab('Duelos entre arenas'), n, n, n, y],
    [lab('Wellhub / TotalPass'), n, p, n, y],
  ]
  s.addTable(rows, { x: 5.4, y: 1.65, w: 7.35, colW: [2.1, 1.45, 1.4, 1.2, 1.2], rowH: [0.85, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6], border: { type: 'solid', color: LINE, pt: 0.75 }, fill: { color: CARD }, valign: 'middle', objectName: 'matriz-concorrentes' })
  s.addText('● faz  ◐ faz em parte  – não faz. Leitura geral por categoria: validar com os produtos antes de afirmar em público.', { x: 5.4, y: 6.4, w: 7.35, h: 0.5, fontSize: 11, color: MUTED, margin: 0, valign: 'top', isTextBox: true })
  s.addNotes('DOR E CONCORRENTES (3 min). A dor: tudo no WhatsApp e planilha. Concorrentes por categoria: apps de reserva só resolvem quadra; ERPs de academia resolvem cobrança mas não torneio nem comunidade. O ArenaOrbi junta tudo. Avisar que a tabela é leitura geral e que preciso validar produto a produto.')
}

// ---------- 3. Sistema e app
{
  const s = base('O sistema: painel da arena e app do aluno', 'O QUE EU TENHO QUE OS OUTROS NÃO TÊM')
  s.addImage({ path: 'img/web-agenda.png', x: 0.6, y: 1.6, w: 4.9, h: 4.37, objectName: 'print-agenda', altText: 'Agenda única de quadras do painel da arena' })
  s.addText('Painel da arena: aula, day use, torneio e aluguel na mesma agenda', { x: 0.6, y: 6.05, w: 4.9, h: 0.55, fontSize: 12, color: MUTED, margin: 0, valign: 'top', isTextBox: true })
  const ph = [['phone-liga', 'Liga e medalhas', 5.8], ['phone-duelos', 'Duelos entre arenas', 8.05]]
  ph.forEach((r) => {
    s.addImage({ path: 'img/' + r[0] + '.png', x: r[2], y: 1.6, w: 2.05, h: 4.37, objectName: 'print-' + r[0], altText: r[1] })
    s.addText(r[1], { x: r[2], y: 6.05, w: 2.05, h: 0.35, fontSize: 12, color: MUTED, align: 'center', margin: 0, isTextBox: true })
  })
  const difs = [['Tudo em um lugar', 'aula, quadra e cobrança'], ['Liga e Duelos', 'o aluno volta ao app'], ['Wellhub e TotalPass', 'check-in automático'], ['Feito para celular', 'instala, push e agenda']]
  difs.forEach((r, i) => {
    const y = 1.6 + i * 1.12
    card(s, 10.4, y, 2.35, 1.0)
    s.addText(r[0], { x: 10.55, y: y + 0.12, w: 2.1, h: 0.4, fontSize: 14, bold: true, color: SAND, margin: 0, isTextBox: true })
    s.addText(r[1], { x: 10.55, y: y + 0.52, w: 2.1, h: 0.4, fontSize: 12, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  })
  s.addText('Telas de demonstração, com dados fictícios.', { x: 0.6, y: 6.75, w: 8, h: 0.3, fontSize: 11, color: MUTED, margin: 0, isTextBox: true })
  pill(s, 'Ao vivo: /agenda', 10.4, 6.5, 2.35, '/agenda')
  s.addNotes('SISTEMA E DIFERENCIAIS (3 min). Esquerda: painel da arena, com a agenda única (aula, day use, torneio e aluguel na mesma grade, e aviso de encaixe). Direita: o app do aluno, com Liga, medalhas e Duelos entre jogadores de qualquer arena. Diferenciais: 1) tudo em um lugar; 2) Liga e Duelos trazem o aluno de volta ao app; 3) check-in Wellhub e TotalPass com leitura do print; 4) feito para celular (instala como app, push, agenda no Google Calendar). Dizer que ainda não está nas lojas. As telas são de uma bancada com dados de demonstração.')
}

// ---------- 4. Stack e integrações
{
  const s = base('Stack e integrações, onde publico hoje', 'TECNOLOGIA')
  const stack = [
    ['Aplicação', 'Next.js 14, TypeScript, Tailwind', 'Mesmo código para o painel web e o app'],
    ['Banco e login', 'Supabase (Postgres, Auth, Storage)', 'Cada arena isolada por regras RLS'],
    ['Hospedagem', 'Vercel (deploy automático + crons)', 'Rotinas diárias: grade, cobrança, Liga'],
    ['Qualidade', 'Vitest, Playwright, testes SQL, Sentry', 'Testado em 320, 375 e 414px; erros monitorados'],
  ]
  stack.forEach((r, i) => {
    const y = 1.65 + i * 1.12
    card(s, 0.6, y, 7.2, 1.0)
    s.addText(r[0], { x: 0.8, y: y + 0.08, w: 1.8, h: 0.35, fontSize: 12, bold: true, color: SAND, charSpacing: 2, margin: 0, isTextBox: true })
    s.addText(r[1], { x: 0.8, y: y + 0.4, w: 6.8, h: 0.3, fontSize: 16, bold: true, color: CREAM, margin: 0, isTextBox: true })
    s.addText(r[2], { x: 0.8, y: y + 0.7, w: 6.8, h: 0.28, fontSize: 13, color: MUTED, margin: 0, isTextBox: true })
  })
  s.addText('Integrações', { x: 8.2, y: 1.6, w: 4.5, h: 0.4, fontSize: 20, bold: true, fontFace: 'Cambria', color: SAND, margin: 0, isTextBox: true })
  const ints = [['Mercado Pago', 'Planos, PIX e checkout'], ['Wellhub e TotalPass', 'Check-in por webhook'], ['WhatsApp', 'Convites e cobrança por link'], ['Google/Apple Calendar', 'Agenda do aluno (.ics)'], ['Push e e-mail', 'Web Push e Resend']]
  ints.forEach((r, i) => {
    const y = 2.1 + i * 0.82
    card(s, 8.2, y, 4.55, 0.7)
    s.addText(r[0], { x: 8.4, y: y + 0.06, w: 4.2, h: 0.32, fontSize: 15, bold: true, color: CREAM, margin: 0, isTextBox: true })
    s.addText(r[1], { x: 8.4, y: y + 0.37, w: 4.2, h: 0.28, fontSize: 13, color: MUTED, margin: 0, isTextBox: true })
  })
  s.addText('Vibe coding não é sem controle: toda regra importante tem teste automatizado.', { x: 0.6, y: 6.3, w: 12.1, h: 0.5, fontSize: 15, italic: true, color: SAND, margin: 0, isTextBox: true })
  s.addNotes('STACK E INTEGRAÇÕES (2 min). Explicar por cima: Next.js no Vercel, Supabase como banco e login, Sentry para erros. Integrações: Mercado Pago, Wellhub, TotalPass, WhatsApp, calendário. Frisar que foi feito com IA, mas cada regra tem teste.')
}

// ---------- 5. Próximos passos
{
  const s = base('Potencial bom, mas eu não sei vender', 'PRÓXIMOS PASSOS')
  s.addText('Sou da área de TI e construí o produto. Falta o que eu não domino: transformar isso em clientes. Queria sua visão.', { x: 0.6, y: 1.5, w: 12.1, h: 0.7, fontSize: 17, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  const steps = [
    ['1', 'Lojas', 'Versões mobile publicadas na Google Play e na App Store.'],
    ['2', 'Escalar', 'Limites de uso, revisão jurídica (LGPD, termos) e infraestrutura para muitas arenas.'],
    ['3', 'Comercial', 'Campanhas na Meta (Instagram/Facebook) para donos de arena.'],
    ['4', 'Presencial', 'Convites orgânicos em arenas de bairro, com teste grátis.'],
  ]
  steps.forEach((r, i) => {
    const x = 0.6 + i * 3.1
    card(s, x, 2.55, 2.9, 2.6)
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 2.75, w: 0.6, h: 0.6, fill: { color: SAND }, objectName: 'num' })
    s.addText(r[0], { x: x + 0.2, y: 2.75, w: 0.6, h: 0.6, fontSize: 20, bold: true, color: BG, align: 'center', valign: 'middle', margin: 0, isTextBox: true })
    s.addText(r[1], { x: x + 0.2, y: 3.5, w: 2.5, h: 0.4, fontSize: 20, bold: true, fontFace: 'Cambria', color: SAND, margin: 0, isTextBox: true })
    s.addText(r[2], { x: x + 0.2, y: 3.95, w: 2.5, h: 1.5, fontSize: 14, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  })
  s.addText('O pedido: sua opinião e, se fizer sentido, apoio para testar com as primeiras arenas.', { x: 0.6, y: 5.6, w: 12.1, h: 0.6, fontSize: 18, bold: true, color: SAND, margin: 0, isTextBox: true })
  s.addNotes('PRÓXIMOS PASSOS (2 min). Ser honesto: o produto tem potencial, mas eu não sei vender. Plano: lojas Android/iOS, escalar, campanhas na Meta e convites presenciais em arenas de bairro. Fechar pedindo a opinião dele e abrindo para perguntas.')
}

pres.writeFile({ fileName: 'ArenaOrbi-apresentacao.pptx' }).then(() => applyTheme('ArenaOrbi-apresentacao.pptx', THEME)).then(() => console.log('ok'))
