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
  s.addText([{ text: 'Arena', options: { color: CREAM } }, { text: 'Orbi', options: { color: SAND } }], { x: 0.7, y: 0.9, w: 7, h: 0.9, fontSize: 54, bold: true, fontFace: 'Cambria', margin: 0, isTextBox: true })
  s.addText('Gestão de arenas e academias, do aluno ao dono', { x: 0.7, y: 1.95, w: 7.2, h: 0.9, fontSize: 24, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  s.addText('Aulas, presença, cobrança, quadras, torneios e comunidade em um sistema só: no navegador e no celular.', { x: 0.7, y: 3.05, w: 6.6, h: 1.0, fontSize: 16, color: MUTED, margin: 0, valign: 'top', isTextBox: true })
  s.addText('Projeto em fase inicial, construído com vibe coding (IA) e validado com testes de ponta a ponta.', { x: 0.7, y: 4.35, w: 6.6, h: 0.8, fontSize: 16, bold: true, color: SAND, margin: 0, valign: 'top', isTextBox: true })
  pill(s, 'Ao vivo: tela do aluno (/home)', 0.7, 5.75, 3.7, '/home')
  pill(s, 'Ao vivo: painel da arena (/admin)', 4.55, 5.75, 3.9, '/admin')
  // stats
  const stats = [['1', 'pessoa construindo'], ['2', 'frentes: painel web da arena e app do aluno'], ['3', 'camadas de teste: unidade, banco (SQL) e celular']]
  stats.forEach((st, i) => {
    const y = 0.9 + i * 1.9
    card(s, 8.9, y, 3.8, 1.6)
    s.addText(st[0], { x: 9.1, y: y + 0.12, w: 3.4, h: 0.8, fontSize: 40, bold: true, fontFace: 'Cambria', color: SAND, margin: 0, isTextBox: true })
    s.addText(st[1], { x: 9.1, y: y + 0.92, w: 3.4, h: 0.55, fontSize: 14, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  })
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

// ---------- 3. Diferenciais + app
{
  const s = base('Diferenciais e o aplicativo', 'O QUE EU TENHO QUE OS OUTROS NÃO TÊM')
  const difs = [
    ['Tudo em um só lugar', 'Aula, quadra, day use, torneio e cobrança no mesmo cadastro do aluno.'],
    ['Liga e Duelos', 'Pontos, medalhas e desafios entre jogadores de qualquer arena: o aluno volta ao app.'],
    ['Parceiros prontos', 'Check-in Wellhub e TotalPass, com leitura automática do print.'],
    ['Feito para o celular', 'Instala como app, avisos push, agenda no Google Calendar, funciona a partir de 320px.'],
  ]
  difs.forEach((d, i) => {
    const y = 1.65 + i * 1.18
    card(s, 0.6, y, 6.6, 1.05)
    s.addShape(pres.shapes.OVAL, { x: 0.8, y: y + 0.25, w: 0.55, h: 0.55, fill: { color: SAND }, objectName: 'num' })
    s.addText(String(i + 1), { x: 0.8, y: y + 0.25, w: 0.55, h: 0.55, fontSize: 18, bold: true, color: BG, align: 'center', valign: 'middle', margin: 0, isTextBox: true })
    s.addText(d[0], { x: 1.6, y: y + 0.1, w: 5.4, h: 0.35, fontSize: 18, bold: true, color: SAND, margin: 0, isTextBox: true })
    s.addText(d[1], { x: 1.6, y: y + 0.45, w: 5.4, h: 0.55, fontSize: 14, color: CREAM, margin: 0, valign: 'top', isTextBox: true })
  })
  // phone mock
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.1, y: 1.55, w: 2.35, h: 4.65, fill: { color: CARD }, line: { color: SAND, width: 2 }, rectRadius: 0.3, objectName: 'celular' })
  const tabs = ['Home', 'Agenda', 'Arena', 'Duelos', 'Mais']
  s.addText('Seu 2026 na arena', { x: 8.25, y: 1.8, w: 2.05, h: 0.4, fontSize: 14, bold: true, color: SAND, align: 'center', margin: 0, isTextBox: true })
  ;['Aula hoje 19h', 'Liga: Prata II', 'Duelo aceito'].forEach((t, i) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.3, y: 2.35 + i * 0.9, w: 1.95, h: 0.7, fill: { color: LINE }, rectRadius: 0.1, objectName: 'mock-card' })
    s.addText(t, { x: 8.3, y: 2.35 + i * 0.9, w: 1.95, h: 0.7, fontSize: 13, color: CREAM, align: 'center', valign: 'middle', margin: 0, isTextBox: true })
  })
  s.addText(tabs.join('  '), { x: 8.2, y: 5.7, w: 2.15, h: 0.35, fontSize: 9, color: MUTED, align: 'center', margin: 0, isTextBox: true })
  // app list
  card(s, 10.75, 1.55, 2.0, 4.65)
  s.addText('No app', { x: 10.9, y: 1.7, w: 1.7, h: 0.35, fontSize: 16, bold: true, color: SAND, margin: 0, isTextBox: true })
  s.addText(['Reservar aula', 'Check-in por GPS', 'Day use', 'Torneios', 'Perfil e foto'].map((t, i, a) => ({ text: t, options: { bullet: true, breakLine: i < a.length - 1, paraSpaceAfter: 6 } })), { x: 10.9, y: 2.15, w: 1.75, h: 2.4, fontSize: 14, color: CREAM, valign: 'top', margin: 0, isTextBox: true })
  pill(s, 'Ao vivo: /agenda e /liga/duelos', 8.1, 6.45, 4.65, '/agenda')
  s.addNotes('DIFERENCIAIS E APP (3 min). Passar pelos 4 diferenciais. Depois abrir o celular (ou o navegador em tamanho de celular) e mostrar: agenda, liga, duelos e perfil. Dizer que ele é um PWA: instala pelo navegador, mas ainda não está nas lojas.')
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
