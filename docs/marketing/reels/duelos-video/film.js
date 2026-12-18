// O FILME (9:16) — Duelos da ArenaOrbi: uma quadra de beach tennis desenhada à mão em volta de um app nítido
// feito com o UI kit. Todo quadro é função pura de t, dentro de G.SAFE (a parte que nenhuma UI de plataforma cobre).
(function () {
  const U = globalThis.U, G = globalThis.G, Ch = globalThis.Ch, UI = globalThis.UI, S = globalThis.SCORE, Studio = globalThis.Studio;
  const { T, BEAT, BAR, ev, clock } = S;
  const { clamp, lerp, ease, pulse } = U;
  const W = G.W, H = G.H, SAFE = G.SAFE;

  // marca ArenaOrbi: azul-marinho + areia (lib/brand.ts, identidade da cúpula)
  const NAVY = '#0b1b33', NAVY2 = '#16305a', SAND = '#D9B98C', SAND_LIGHT = '#F3EDE2', GOLD = '#A8834F';
  UI.setTheme({ accent: GOLD, accent2: '#2E9E6B', ok: '#2E9E6B', ink: NAVY, muted: '#6B7A90', app: '#F6F1E7' });
  const C = { skyTop: '#9FD3EE', skyBottom: '#E8F4F8', sand: '#F2DDB0', sandDark: '#E3C58A', net: '#FFFFFF', post: '#8C6B3F', ball: '#C8E04A' };
  const P1 = { hairStyle: 'curly', hair: '#2B211E', skin: '#C98A62', outfit: 'tee', shirt: '#2E7DD7', bottoms: 'shorts', shorts: '#14213D' };
  const P2 = { hairStyle: 'bun', hair: '#5A3A22', skin: '#E6B48C', outfit: 'tee', shirt: '#E4572E', bottoms: 'shorts', shorts: '#3A3F5C' };
  const hop = (t, amp) => amp * Math.sin(Math.PI * clock.phase(t)); // 0 em toda batida
  globalThis.CAST = { jogador1: P1, jogador2: P2 };

  // ---------- a quadra ----------
  function court(ctx, t) {
    const g = ctx.createLinearGradient(0, 0, 0, 1200);
    g.addColorStop(0, C.skyTop); g.addColorStop(1, C.skyBottom);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // sol
    ctx.fillStyle = 'rgba(255,236,170,0.9)'; ctx.beginPath(); ctx.arc(W - 220, 360, 90, 0, Math.PI * 2); ctx.fill();
    G.poly(ctx, [[-40, 1230], [W + 40, 1230], [W + 40, H + 40], [-40, H + 40]], { fill: C.sand, lw: 5, seed: 2, hatch: { color: 'rgba(140,100,40,0.13)', gap: 10 } });
    G.line(ctx, [[60, 1500], [W - 60, 1500]], { lw: 6, color: 'rgba(255,255,255,0.8)', seed: 4 });
    // rede
    G.rrect(ctx, 96, 1010, 20, 250, 8, { fill: C.post, lw: 4, seed: 5 });
    G.rrect(ctx, W - 116, 1010, 20, 250, 8, { fill: C.post, lw: 4, seed: 6 });
    G.rrect(ctx, 106, 1040, W - 212, 150, 6, { fill: 'rgba(255,255,255,0.38)', lw: 3, seed: 7 });
    for (let x = 130; x < W - 110; x += 44) G.line(ctx, [[x, 1042], [x, 1188]], { lw: 2, color: 'rgba(255,255,255,0.85)', seed: x });
    for (let y = 1070; y < 1188; y += 38) G.line(ctx, [[110, y], [W - 110, y]], { lw: 2, color: 'rgba(255,255,255,0.85)', seed: y });
    G.line(ctx, [[104, 1040], [W - 104, 1040]], { lw: 9, color: '#FFFFFF', seed: 8 });
  }
  function ball(ctx, t) {
    // a bola vai e volta por cima da rede, um lance a cada 2 batidas
    const leg = clamp((t - ev.doorOpen) / (BEAT * 2));
    const n = Math.floor(leg * 100) / 100;
    const k = ((t - ev.doorOpen) / (BEAT * 2)) % 2;
    const f = k < 1 ? k : 2 - k; // 0..1..0
    const x = lerp(300, 780, ease.inOutCubic(f));
    const arc = Math.sin(Math.PI * (k < 1 ? k : k - 1));
    const y = 1180 - arc * 330 - (n ? 0 : 0);
    G.ellipse(ctx, x, 1560, 34 - arc * 12, 10, { fill: 'rgba(60,40,10,0.22)', lw: 0, seed: 9, stroke: 'transparent' });
    G.ellipse(ctx, x, y, 30, 30, { fill: C.ball, lw: 4, seed: 10 });
  }
  function players(ctx, t, joy) {
    [[250, P1, 300, 1], [830, P2, 340, -1]].forEach(([x, style, seed, face], i) => {
      const b = hop(t + i * 0.07, joy ? 40 : 14);
      Ch.person(ctx, joy
        ? { x, y: 1600 - b, s: 1.5, pose: 'stand', style, seed, eyes: 'happy', mouth: i ? 'open' : 'grin', blush: 0.6, handL: [-150, -560], handR: [150, -560], legBend: b > 14 ? 0.3 : 0.05 }
        : { x, y: 1600 - b, s: 1.5, pose: 'stand', style, look: face, lookY: -0.05, seed, eyes: 'normal', brows: t >= ev.question ? 'down' : 'neutral', mouth: t >= ev.question ? 'smile' : 'flat', handR: t >= ev.question ? [60 * face, -330] : undefined });
    });
  }
  function shotCourt(ctx, t) {
    court(ctx, t); ball(ctx, t); players(ctx, t, false);
    const tp = UI.pop(t, ev.doorOpen + 0.05, 0.4, 2);
    if (tp > 0) {
      ctx.save(); ctx.translate(W / 2, 330); ctx.scale(tp, tp); ctx.rotate(-0.03);
      G.text(ctx, 'JÁ VIU UM APP', 0, 0, { size: 100, fam: 'Bungee', weight: 400, align: 'center', color: SAND_LIGHT, stroke: NAVY, strokeW: 14 });
      ctx.restore();
    }
    if (t >= ev.question) {
      const p = UI.pop(t, ev.question, 0.35, 2);
      ctx.save(); ctx.translate(W / 2, 470); ctx.scale(p, p); ctx.rotate(0.03);
      G.text(ctx, 'ONDE DUELAR', 0, 0, { size: 100, fam: 'Bungee', weight: 400, align: 'center', color: SAND_LIGHT, stroke: NAVY, strokeW: 14 });
      G.text(ctx, 'VALE PONTOS?', 0, 120, { size: 110, fam: 'Bungee', weight: 400, align: 'center', color: '#FFD166', stroke: NAVY, strokeW: 14 });
      ctx.restore();
    }
  }

  // o pato: quem perde de 6 x 0 ganha o apelido (desenhado com as mesmas primitivas da mão)
  function duck(ctx, x, y, s, t, seed) {
    const bob = Math.sin(t * 7) * 6;
    ctx.save(); ctx.translate(x, y + bob); ctx.scale(s, s);
    G.ellipse(ctx, 0, 0, 62, 48, { fill: '#FFD23F', lw: 5, seed });
    G.poly(ctx, [[-52, -8], [-84, -34], [-62, 10]], { fill: '#F2B91F', lw: 4, seed: seed + 1, step: 10 });
    G.ellipse(ctx, -6, 4, 30, 20, { fill: '#F2B91F', lw: 4, seed: seed + 2 });
    G.ellipse(ctx, 34, -52, 34, 32, { fill: '#FFD23F', lw: 5, seed: seed + 3 });
    G.poly(ctx, [[58, -48], [100, -42], [100, -34], [58, -30]], { fill: '#F28A1F', lw: 4, seed: seed + 4, step: 8 });
    ctx.fillStyle = '#2A2320'; ctx.beginPath(); ctx.arc(42, -60, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFF'; ctx.beginPath(); ctx.arc(40, -62, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function patoSign(ctx, x, y, pop, rot) {
    if (pop <= 0) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop); ctx.rotate(rot);
    G.rrect(ctx, -170, -62, 340, 110, 22, { fill: '#FFFDF7', lw: 6, seed: 61 });
    G.text(ctx, 'PATO', 0, 22, { size: 84, fam: 'Bungee', weight: 400, align: 'center', color: '#E4572E' });
    ctx.restore();
  }

  // ---------- o app (telas em pontos de telefone: 412 de largura) ----------
  const NAV = ['Home', 'Agenda', 'Arena', 'Liga'];
  function glyph(ctx, kind, cx, cy, col) {
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 5; ctx.lineCap = 'round';
    if (kind === 'search') { ctx.beginPath(); ctx.arc(cx - 5, cy - 5, 14, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + 6, cy + 6); ctx.lineTo(cx + 18, cy + 18); ctx.stroke(); }
    if (kind === 'link') { ctx.beginPath(); ctx.roundRect(cx - 24, cy - 10, 26, 20, 10); ctx.stroke(); ctx.beginPath(); ctx.roundRect(cx - 2, cy - 10, 26, 20, 10); ctx.stroke(); }
    if (kind === 'pair') { ctx.beginPath(); ctx.arc(cx - 10, cy - 6, 9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(cx + 12, cy - 6, 9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.roundRect(cx - 24, cy + 6, 22, 12, 6); ctx.fill(); ctx.beginPath(); ctx.roundRect(cx, cy + 6, 22, 12, 6); ctx.fill(); }
    ctx.restore();
  }
  function formatScreen(ctx, w, h, t) {
    UI.header(ctx, w, 'Novo duelo', { kicker: 'Passo 1' });
    UI.text(ctx, 'ESPORTE', 20, 156, { size: 12, weight: 700, color: UI.theme.muted, spacing: 2 });
    const sel = t >= ev.shutter;
    UI.pill(ctx, 20, 170, 'Beach tennis', { bg: sel ? UI.theme.accent : '#E9E2D8', fg: sel ? '#FFFFFF' : UI.theme.ink, size: 16, h: 36, weight: 800 });
    UI.tap(ctx, 90, 190, t, ev.shutter, { color: 'rgba(168,131,79,0.9)', size: 80 });
    UI.text(ctx, 'FORMATO', 20, 252, { size: 12, weight: 700, color: UI.theme.muted, spacing: 2 });
    const SUB = { solo: '1 contra 1', duo: '2 contra 2', mix: 'um homem e uma mulher por lado' };
    S.chips.forEach((c) => {
      const p = UI.pop(t, c.t, 0.25, 2.2);
      const y = 270 + c.i * 118;
      if (p <= 0) { UI.skeleton(ctx, 20, y + 20, 220, 22, t); return; }
      ctx.save(); ctx.translate(w / 2, y + 48); ctx.scale(p, p); ctx.translate(-w / 2, -(y + 48));
      UI.card(ctx, 16, y, w - 32, 98, 20);
      ctx.fillStyle = UI.theme.accent; ctx.beginPath(); ctx.arc(62, y + 49, 28, 0, Math.PI * 2); ctx.fill();
      UI.text(ctx, c.i === 0 ? '1' : c.i === 1 ? '2' : '2', 62, y + 60, { size: 30, weight: 900, color: '#FFFFFF', align: 'center' });
      UI.text(ctx, c.label, 108, y + 46, { size: 24, weight: 800 });
      UI.text(ctx, SUB[c.kind], 108, y + 74, { size: 14, weight: 500, color: UI.theme.muted, maxW: 270 });
      ctx.restore();
    });
    UI.navBar(ctx, w, h, NAV, 'Liga');
  }
  function inviteScreen(ctx, w, h, t) {
    UI.header(ctx, w, 'Chamar a galera', { kicker: 'Passo 2' });
    // você × ?
    UI.card(ctx, 16, 150, w - 32, 96, 22);
    ctx.fillStyle = '#2E7DD7'; ctx.beginPath(); ctx.arc(70, 198, 26, 0, Math.PI * 2); ctx.fill();
    UI.text(ctx, 'V', 70, 207, { size: 22, weight: 800, color: '#FFFFFF', align: 'center' });
    UI.text(ctx, 'x', w / 2, 207, { size: 30, weight: 900, color: UI.theme.muted, align: 'center' });
    ctx.fillStyle = '#E9E2D8'; ctx.beginPath(); ctx.arc(w - 70, 198, 26, 0, Math.PI * 2); ctx.fill();
    UI.text(ctx, '?', w - 70, 209, { size: 26, weight: 800, color: UI.theme.muted, align: 'center' });
    const KINDS = ['search', 'link', 'pair'];
    S.cards.forEach((c) => {
      const a = UI.fadeIn(t, c.tIn, 0.15), slide = (1 - ease.outCubic(clamp((t - c.tIn) / 0.3))) * 90;
      if (a <= 0) return;
      const y = 270 + c.i * 128;
      const hot = c.i === 1 && t >= ev.tap;
      const press = hot ? 1 - 0.04 * pulse(t, ev.tap, 9) : 1;
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(slide + w / 2, y + 52); ctx.scale(press, press); ctx.translate(-w / 2, -(y + 52));
      UI.card(ctx, 16, y, w - 32, 108, 20, hot ? { fill: '#E3F5EA' } : undefined);
      ctx.fillStyle = hot ? '#25D366' : UI.theme.accent; ctx.beginPath(); ctx.arc(66, y + 54, 32, 0, Math.PI * 2); ctx.fill();
      glyph(ctx, KINDS[c.i], 66, y + 54, '#FFFFFF');
      UI.text(ctx, c.title, 118, y + 50, { size: 21, weight: 800, maxW: 250 });
      UI.text(ctx, c.meta, 118, y + 80, { size: 14, weight: 500, color: UI.theme.muted, maxW: 250 });
      ctx.restore();
    });
    UI.tap(ctx, w / 2 + 40, 398, t, ev.tap, { color: 'rgba(37,211,102,0.9)', size: 90 });
    const toast = UI.pop(t, ev.tap + 0.2, 0.3, 2);
    if (toast > 0) { ctx.save(); ctx.translate(w / 2, 690); ctx.scale(toast, toast); const pw = UI.measure(ctx, 'Link pronto para o WhatsApp', 17, 800) + 40; UI.pill(ctx, -pw / 2, -20, 'Link pronto para o WhatsApp', { bg: '#25D366', size: 17, h: 40, weight: 800 }); ctx.restore(); }
    UI.navBar(ctx, w, h, NAV, 'Liga');
  }
  function signupScreen(ctx, w, h, t) {
    UI.header(ctx, w, 'Jogar sem arena', { kicker: 'Passo 3' });
    UI.card(ctx, 16, 150, w - 32, 140, 22);
    UI.text(ctx, 'CONTA SÓ PARA DUELAR', 36, 184, { size: 12, weight: 700, color: UI.theme.accent, spacing: 2 });
    const f1 = clamp((t - T(3, 0.5)) / 0.7), f2 = clamp((t - T(3, 1.5)) / 0.7);
    const name = 'Ana Souza', wpp = '(11) 98765-4321';
    UI.text(ctx, name.slice(0, Math.round(name.length * f1)) || 'Nome', 36, 224, { size: 22, weight: 700, color: f1 > 0 ? UI.theme.ink : UI.theme.muted });
    UI.text(ctx, wpp.slice(0, Math.round(wpp.length * f2)) || 'WhatsApp', 36, 264, { size: 22, weight: 700, color: f2 > 0 ? UI.theme.ink : UI.theme.muted });
    S.steps.forEach((s) => {
      const y = 306 + s.i * 82;
      UI.card(ctx, 16, y, w - 32, 70, 18, { shadow: false });
      const p = clamp((t - s.t) / 0.18);
      UI.check(ctx, 52, y + 38, 20, p);
      UI.text(ctx, s.text, 88, y + 45, { size: 17, weight: 600, color: p > 0 ? UI.theme.muted : UI.theme.ink, maxW: 300 });
      const glow = pulse(t, s.t, 6);
      if (glow > 0.03) { ctx.save(); ctx.strokeStyle = `rgba(46,158,107,${glow})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(14, y - 2, w - 28, 80, 20); ctx.stroke(); ctx.restore(); }
    });
    // a busca: quem não tem link procura o adversário pelo nome (só aparece quem entrou nos Duelos)
    const sy = 650, sa = UI.fadeIn(t, S.steps[2].t, 0.2);
    if (sa > 0) {
      ctx.save(); ctx.globalAlpha *= sa;
      UI.card(ctx, 16, sy, w - 32, 56, 16, { shadow: false });
      const q = 'Rafa', nTyped = Math.round(q.length * clamp((t - S.steps[2].t) / 0.5));
      UI.text(ctx, nTyped ? q.slice(0, nTyped) : 'Buscar jogador pelo nome', 36, sy + 36, { size: 19, weight: 700, color: nTyped ? UI.theme.ink : UI.theme.muted });
      const hit = clamp((t - S.steps[2].t - 0.5) / 0.2);
      if (hit > 0) {
        ctx.globalAlpha *= hit;
        UI.card(ctx, 16, sy + 66, w - 32, 70, 16);
        ctx.fillStyle = P2.shirt; ctx.beginPath(); ctx.arc(54, sy + 101, 22, 0, Math.PI * 2); ctx.fill();
        UI.text(ctx, 'R', 54, sy + 108, { size: 18, weight: 800, color: '#FFFFFF', align: 'center' });
        UI.text(ctx, 'Rafa · Beach tennis', 88, sy + 108, { size: 17, weight: 700, maxW: 170 });
        UI.pill(ctx, w - 130, sy + 83, 'Desafiar', { bg: UI.theme.accent, size: 14, h: 36, weight: 800 });
      }
      ctx.restore();
    }
    UI.navBar(ctx, w, h, NAV, 'Liga');
  }
  function chatScreen(ctx, w, h, t) {
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 60, w, 88);
    ctx.fillStyle = UI.theme.line; ctx.fillRect(0, 148, w, 1.5);
    UI.text(ctx, '‹', 22, 116, { size: 38, weight: 400, color: UI.theme.accent });
    ctx.fillStyle = P2.shirt; ctx.beginPath(); ctx.arc(76, 104, 24, 0, Math.PI * 2); ctx.fill();
    UI.text(ctx, 'R', 76, 111, { size: 19, weight: 800, color: '#FFFFFF', align: 'center' });
    UI.text(ctx, 'Rafa', 112, 100, { size: 20, weight: 800 });
    UI.text(ctx, 'adversário', 112, 124, { size: 13, weight: 600, color: UI.theme.muted });
    UI.chat(ctx, w, S.chat, t, { y0: 180, typing: BEAT * 0.8, size: 18 });
    const pp = UI.pop(t, S.chat[2].t + BEAT / 2, 0.3, 2);
    if (pp > 0) {
      ctx.save(); ctx.translate(w / 2, 470); ctx.scale(pp, pp); ctx.rotate(0.02);
      UI.card(ctx, -150, -62, 300, 124, 22);
      UI.text(ctx, 'PLACAR', 0, -26, { size: 12, weight: 700, color: UI.theme.muted, align: 'center', spacing: 2 });
      UI.text(ctx, '6  x  4', 0, 26, { size: 52, weight: 900, align: 'center' });
      ctx.restore();
    }
    UI.navBar(ctx, w, h, NAV, 'Liga');
  }
  const SCREENS = [formatScreen, inviteScreen, signupScreen, chatScreen]; // compassos 1, 2, 3, 4
  function appScreen(ctx, w, h, t) {
    const i = clamp(Math.floor((t - T(1)) / BAR), 0, 3);
    const u = i > 0 ? clamp((t - T(1 + i)) / 0.24) : 1;
    if (u < 1) { ctx.save(); ctx.translate(-u * 120, 0); SCREENS[i - 1](ctx, w, h, t); ctx.fillStyle = `rgba(0,0,0,${0.25 * u})`; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    ctx.save(); ctx.translate((1 - ease.outCubic(u)) * w, 0);
    ctx.fillStyle = UI.theme.app; ctx.fillRect(0, 0, w, h);
    SCREENS[i](ctx, w, h, t);
    ctx.restore();
  }
  function stepCaption(ctx, t) {
    for (const c of S.captions) {
      if (t < c.t || t > c.end + 0.25) continue;
      const a = UI.fadeIn(t, c.t, 0.25) * (1 - clamp((t - c.end) / 0.25));
      const dy = (1 - ease.outCubic(UI.fadeIn(t, c.t, 0.35))) * 30;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(0, dy);
      ctx.fillStyle = UI.theme.accent; ctx.beginPath(); ctx.arc(SAFE.x + 42, 318, 40, 0, Math.PI * 2); ctx.fill();
      UI.text(ctx, c.n, SAFE.x + 42, 334, { size: 44, weight: 900, color: '#FFFFFF', align: 'center' });
      UI.text(ctx, c.text, SAFE.x + 102, 338, { size: 58, weight: 800, maxW: SAFE.w - 110 });
      ctx.restore();
    }
  }
  function shotApp(ctx, t) {
    court(ctx, t); players(ctx, t, false);
    const rise = ease.outCubic(clamp((t - ev.phoneUp) / 0.45));
    ctx.fillStyle = `rgba(232,244,248,${0.72 * rise})`; ctx.fillRect(0, 0, W, H);
    UI.phone(ctx, W / 2, lerp(H + 700, 1030, rise), 1260, appScreen, t, { rot: lerp(0.12, 0.02, rise) });
    stepCaption(ctx, t);
  }

  // ---------- o pagamento: o ranking sobe ----------
  const RANK = [['Pato', 30], ['Você', 24], ['Bia', 18]];
  function shotPayoff(ctx, t) {
    court(ctx, t);
    ctx.save(); ctx.translate(W / 2, 1180); ctx.rotate((t - ev.plate) * 0.25);
    ctx.globalAlpha = 0.4 + 0.15 * pulse(t, ev.plate + Math.floor((t - ev.plate) / BEAT) * BEAT, 8);
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = i % 2 ? '#FFF3C4' : '#FFE08A';
      const a0 = (i / 20) * Math.PI * 2, a1 = ((i + 1) / 20) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a0) * 2400, Math.sin(a0) * 2400); ctx.lineTo(Math.cos(a1) * 2400, Math.sin(a1) * 2400); ctx.fill();
    }
    ctx.restore();
    players(ctx, t, true);
    { const dp = UI.pop(t, ev.plate + BEAT * 0.5, 0.4, 2.2); if (dp > 0) { duck(ctx, 540, 1760 + (1 - dp) * 200, 1.25 * dp, t, 70); patoSign(ctx, 540, 1590, UI.pop(t, ev.plate + BEAT, 0.3, 2) * 0.8, 0.05); } }
    // cartão do ranking: Você sobe de 2º para 1º
    const cp = UI.pop(t, ev.plate + 0.05, 0.35, 2) * (1 - clamp((t - T(6)) / 0.2));
    if (cp > 0) {
      ctx.save(); ctx.translate(W / 2, 520); ctx.scale(cp, cp);
      UI.card(ctx, -SAFE.w / 2, -250, SAFE.w, 500, 40, { fill: '#FFFDF7' });
      G.text(ctx, 'Ranking dos Duelos', 0, -170, { size: 60, align: 'center', color: NAVY });
      const climb = ease.inOutCubic(clamp((t - (ev.plate + BEAT)) / (BEAT * 1.5)));
      const pts = (n, name) => name === 'Você' ? n + Math.round(12 * climb) : n;
      const order = RANK.map(([name, n], i) => ({ name, n: pts(n, name), y: i }));
      const youY = lerp(1, 0, climb), rafaY = lerp(0, 1, climb);
      order.forEach((r) => { r.y = r.name === 'Você' ? youY : r.name === 'Pato' ? rafaY : r.y; });
      order.forEach((r) => {
        const y = -90 + r.y * 120, you = r.name === 'Você';
        ctx.fillStyle = you ? 'rgba(168,131,79,0.22)' : 'rgba(11,27,51,0.05)';
        ctx.beginPath(); ctx.roundRect(-SAFE.w / 2 + 28, y - 44, SAFE.w - 56, 96, 24); ctx.fill();
        G.text(ctx, r.name, -SAFE.w / 2 + 64, y + 18, { size: 50, color: NAVY });
        G.text(ctx, `${r.n} pts`, SAFE.w / 2 - 64, y + 18, { size: 50, align: 'right', color: you ? GOLD : NAVY });
      });
      const plus = UI.pop(t, ev.plate + BEAT, 0.3, 2.4);
      if (plus > 0) { ctx.save(); ctx.translate(0, 330); ctx.scale(plus, plus); G.text(ctx, '+12 pontos', 0, 0, { size: 100, align: 'center', color: '#2E9E6B' }); ctx.restore(); }
      ctx.restore();
    }
    for (const l of S.leaves) {
      const a = t - ev.plate - l.d;
      if (a < 0 || a > 3.2) continue;
      const x = l.x * W + Math.sin(a * 2 + l.seed) * 40, y = -40 + a * 560;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a * l.spin); ctx.scale(l.s, l.s * Math.abs(Math.cos(a * 3 + l.seed)));
      ctx.fillStyle = ['#FFD166', '#FFFFFF', '#2E9E6B', '#E4572E'][l.seed % 4]; ctx.beginPath(); ctx.roundRect(-12, -7, 24, 14, 3); ctx.fill();
      ctx.restore();
    }
    if (t >= T(6)) {
      ctx.fillStyle = `rgba(232,244,248,${0.82 * UI.fadeIn(t, T(6) - 0.05, 0.2)})`; ctx.fillRect(0, 0, W, H);
      UI.stat(ctx, W / 2, 640, SAFE.w - 40, 380, S.stats[0].big, S.stats[0].small, t, S.stats[0].t, { rot: -0.02 });
      UI.stat(ctx, W / 2, 1080, SAFE.w - 40, 380, S.stats[1].big, S.stats[1].small, t, S.stats[1].t, { rot: 0.02, color: UI.theme.accent2 });
    }
    const fl = 0.75 * Math.exp(-(t - ev.plate) * 10);
    if (fl > 0.01) { ctx.fillStyle = `rgba(255,252,240,${fl})`; ctx.fillRect(0, 0, W, H); }
  }

  // ---------- o cartão final: ArenaOrbi ----------
  function domeMark(ctx, cx, cy, size) {
    const k = size / 300;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
    ctx.strokeStyle = SAND; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(0, 40, 130, Math.PI, 0); ctx.closePath(); ctx.stroke();
    ctx.lineWidth = 7;
    for (const [x1, y1, x2, y2] of [[-130, 40, -40, -40], [-40, -40, 40, -40], [40, -40, 130, 40], [-40, -40, 0, 40], [40, -40, 0, 40], [-85, 0, -40, -40], [85, 0, 40, -40], [-40, -40, -62, -86], [40, -40, 62, -86], [0, 40, -65, 40], [0, 40, 65, 40]]) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.restore();
  }
  function shotEnd(ctx, t) {
    ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, 700, 50, W / 2, 700, 760);
    g.addColorStop(0, 'rgba(70,110,175,0.55)'); g.addColorStop(1, 'rgba(22,48,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const lp = UI.pop(t, ev.logo, 0.45, 1.8);
    if (lp > 0) { ctx.save(); ctx.translate(W / 2, 650); ctx.scale(lp, lp); ctx.rotate((1 - clamp(lp)) * -0.3); domeMark(ctx, 0, 0, 380); ctx.restore(); }
    const wp = UI.fadeIn(t, ev.logo + 0.2, 0.3);
    const a = 'Arena', b = 'Orbi', size = 128;
    const wa = UI.measure(ctx, a, size, 800, -2), wb = UI.measure(ctx, b, size, 800, -2);
    const x0 = W / 2 - (wa + wb) / 2, yy = 1000 + (1 - wp) * 20;
    UI.text(ctx, a, x0, yy, { size, weight: 800, color: SAND_LIGHT, alpha: wp, spacing: -2 });
    UI.text(ctx, b, x0 + wa, yy, { size, weight: 800, color: SAND, alpha: wp, spacing: -2 });
    const words = S.tagline, tsize = 64, gap = UI.measure(ctx, ' ', tsize, 600);
    const total = words.reduce((acc, w2) => acc + UI.measure(ctx, w2.w, tsize, 600), 0) + gap * (words.length - 1);
    let x = W / 2 - total / 2;
    for (const w2 of words) {
      const al = UI.fadeIn(t, w2.t, 0.25);
      UI.text(ctx, w2.w, x, 1120 + (1 - al) * 14, { size: tsize, weight: 700, color: SAND_LIGHT, alpha: al });
      x += UI.measure(ctx, w2.w, tsize, 600) + gap;
    }
    const cp = UI.pop(t, S.cta, 0.35, 2);
    if (cp > 0) {
      ctx.save(); ctx.translate(W / 2, 1262); ctx.scale(cp, cp);
      const label = 'Liga  ›  Duelos';
      const pw = UI.measure(ctx, label, 36, 800, 0.5) + 70 * 0.9;
      UI.pill(ctx, -pw / 2, -37, label, { bg: SAND, fg: NAVY, size: 36, h: 74, weight: 800 });
      ctx.restore();
    }
    { const al = UI.fadeIn(t, S.cta, 0.3); UI.text(ctx, 'Aulas  •  Torneios  •  Duelos', W / 2, 1410, { size: 38, weight: 700, color: SAND, align: 'center', alpha: al }); ctx.save(); ctx.globalAlpha *= al; const nv = 'NOVIDADE: só o ArenaOrbi tem'; const nw = UI.measure(ctx, nv, 34, 800, 1) + 70 * 0.9; UI.pill(ctx, W / 2 - nw / 2, 250, nv, { bg: 'rgba(217,185,140,0.18)', fg: SAND, size: 34, h: 66, weight: 800 }); ctx.restore(); }
    UI.text(ctx, 'Sem arena? Crie sua conta e jogue.', W / 2, SAFE.y + SAFE.h - 10, { size: 28, weight: 500, color: 'rgba(243,237,226,0.75)', align: 'center', alpha: wp });
  }


  // ---------- cartaz 4:5 (só para `render.js stills 1000`; o filme nunca chega aqui) ----------
  function shotPoster(ctx, t) {
    court(ctx, t);
    ctx.save(); ctx.translate(W / 2, 1180); ctx.globalAlpha = 0.35;
    for (let i = 0; i < 20; i++) { ctx.fillStyle = i % 2 ? '#FFF3C4' : '#FFE08A'; const a0 = (i / 20) * Math.PI * 2, a1 = ((i + 1) / 20) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a0) * 2400, Math.sin(a0) * 2400); ctx.lineTo(Math.cos(a1) * 2400, Math.sin(a1) * 2400); ctx.fill(); }
    ctx.restore();
    const bx = (x, y, st, seed, face) => Ch.person(ctx, { x, y, s: 1.2, pose: 'stand', style: st, seed, eyes: 'happy', mouth: face, blush: 0.6, handL: [-130, -470], handR: [130, -470] });
    bx(250, 1560, P1, 300, 'grin'); bx(830, 1560, P2, 340, 'open');
    duck(ctx, 540, 1500, 1.1, 0.4, 70);
    patoSign(ctx, 540, 1352, 0.8, 0.05);
    ctx.save(); ctx.translate(W / 2, 1110); ctx.rotate(-0.03);
    G.rrect(ctx, -170, -70, 340, 130, 26, { fill: '#FFFDF7', lw: 6, seed: 62 });
    G.text(ctx, '6  x  0', 0, 28, { size: 92, fam: 'Bungee', weight: 400, align: 'center', color: NAVY });
    ctx.restore();
    ctx.save(); ctx.translate(W / 2, 400); ctx.rotate(-0.02);
    G.text(ctx, 'DUELOS', 0, 0, { size: 190, fam: 'Bungee', weight: 400, align: 'center', color: SAND_LIGHT, stroke: NAVY, strokeW: 18 });
    ctx.restore();
    G.text(ctx, 'Duele seu amigo. Pontue.', W / 2, 520, { size: 62, fam: 'Bungee', weight: 400, align: 'center', color: '#FFD166', stroke: NAVY, strokeW: 12 });
    G.text(ctx, 'Sem mentira, com número.', W / 2, 605, { size: 56, fam: 'Bungee', weight: 400, align: 'center', color: SAND_LIGHT, stroke: NAVY, strokeW: 11 });
    const nv = 'NOVIDADE SÓ NO ARENAORBI'; const nw = UI.measure(ctx, nv, 30, 800, 3) + 70;
    UI.pill(ctx, W / 2 - nw / 2, 690, nv, { bg: NAVY, fg: SAND, size: 30, h: 60, weight: 800 });
  }

  Studio.film({
    draw(ctx, t) {
      if (Math.abs(t - 0.0517) < 1e-4) { shotPoster(ctx, t); return; }
      if (t < 0.2) return;
      if (t < ev.phoneUp) shotCourt(ctx, t);
      else if (t < ev.breath[0]) shotApp(ctx, t);
      else if (t < ev.plate) { // o respiro: o quadro congela e escurece
        shotApp(ctx, ev.breath[0] - 0.001);
        ctx.fillStyle = 'rgba(11,27,51,0.35)'; ctx.fillRect(0, 0, W, H);
      } else if (t < ev.logo) shotPayoff(ctx, t);
      else shotEnd(ctx, t);
      if (t > ev.logo - 0.3 && t < ev.logo) UI.iris(ctx, t, ev.logo, { cx: W / 2, cy: 1180, dur: 0.3 });
    },
    post: { paper: 0.25, vignette: 0.18, grain: 0.03 },
    fadeOut: 1.2,
  });
})();
