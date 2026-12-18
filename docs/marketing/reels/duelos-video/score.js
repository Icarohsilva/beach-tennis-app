// DUELOS (9:16): como funciona o módulo Duelos da ArenaOrbi, em 8 compassos. Explainer musical para Reels /
// Stories / WhatsApp: cada passo é um compasso com o seu gesto de sincronia; tudo é cronometrado aqui, a
// fonte única de verdade para a música E para a imagem. (Os nomes dos eventos vêm do starter app-promo.)
(function () {
  const node = typeof require !== 'undefined';
  const U = node ? require('./engine/util') : globalThis.U;
  const MU = node ? require('./engine/music') : globalThis.MUSIC;
  const { m, makeClock, placeBar, makeChords } = MU;

  const FPS = 30;
  const FORMAT = '9:16';
  const [W, H] = U.formatSize(FORMAT);
  const SAFE = U.safeArea(W, H); // platform UI covers the top, bottom and right edge: text stays inside
  const clock = makeClock({ bpm: 112, offset: 0.5 });
  const { T, BEAT, BAR } = clock;
  const DURATION = T(8) + 2.2; // ≈ 19.8s: short-form length, the end card holds ~2.5s

  const S = {
    fridge: [0, T(1)], snap: [T(1), T(2)], recipes: [T(2), T(3)], cook: [T(3), T(4)],
    share: [T(4), T(5)], payoff: [T(5), T(6)], stats: [T(6), T(7)], end: [T(7), DURATION],
  };

  const { chords, chordAt } = makeChords(clock, {
    G: { notes: ['G3', 'B3', 'D4'], bass: 'G1' },
    Em: { notes: ['G3', 'B3', 'E4'], bass: 'E2' },
    C: { notes: ['G3', 'C4', 'E4'], bass: 'C2' },
    D: { notes: ['F#3', 'A3', 'D4'], bass: 'D2' },
    Am7: { notes: ['G3', 'C4', 'E4'], bass: 'A1' },
    Dsus: { notes: ['G3', 'A3', 'D4'], bass: 'D2' },
    Gadd9: { notes: ['B3', 'D4', 'G4', 'A4'], bass: 'G1' },
  }, [
    [0, 0, 4, 'G'], [1, 0, 4, 'Em'], [2, 0, 4, 'C'], [3, 0, 4, 'D'], [4, 0, 4, 'Am7'],
    [5, 0, 4, 'G'], [6, 0, 4, 'C'], [7, 0, 2, 'Dsus'], [7, 2, 2, 'D'], [8, 0, 4, 'Gadd9'],
  ]);

  // the hook: a rising arpeggio that falls home (8th grid: [note, start8th, dur8ths])
  const HK = {
    1: [['G4', 0, 1], ['B4', 1, 1], ['D5', 2, 2], ['B4', 4, 1], ['A4', 5, 1], ['G4', 6, 2]],
    2: [['E4', 0, 1], ['G4', 1, 1], ['B4', 2, 2], ['A4', 4, 1], ['G4', 5, 1], ['E4', 6, 2]],
    3: [['C5', 0, 1], ['E5', 1, 1], ['G5', 2, 2], ['E5', 4, 1], ['D5', 5, 1], ['C5', 6, 2]],
    4: [['D5', 0, 1], ['F#5', 1, 1], ['A5', 2, 2], ['G5', 4, 1], ['F#5', 5, 1], ['D5', 6, 2]],
  };

  const ev = {
    doorOpen: T(0, 0), // the fridge door swings open on the first downbeat
    question: T(0, 2), // "what's for dinner?"
    phoneUp: T(1) - 0.3,
    shutter: T(1, 2), // snap the fridge: flash + click
    tap: T(2, 3), // tap the first recipe
    breath: [T(4, 3.5), T(5)], // half a beat of silence and a freeze
    plate: T(5), // the plate lands: the payoff downbeat
    logo: T(7),
  };

  // SNAP: the app recognises what's in the fridge, one chip per 8th, a rising guitar line
  const INGREDIENTS = [['Simples', 'solo'], ['Dupla', 'duo'], ['Mista', 'mix']];
  const chips = INGREDIENTS.map(([label, kind], i) => ({ label, kind, i, t: T(1, 2.5 + i * 0.5), midi: m(['G4', 'B4', 'D5'][i]) }));

  // RECIPES: a card slides in on each beat (a guitar note), its title stamps on the off-8th
  const RECIPES = [
    { title: 'Buscar jogador', meta: 'Quem entrou nos Duelos', dish: 'search' },
    { title: 'Link no WhatsApp', meta: 'Manda para quem quiser', dish: 'link' },
    { title: 'Traga seu parceiro', meta: 'Dupla e mista', dish: 'pair' },
  ];
  const cards = RECIPES.map((r, i) => ({ ...r, i, tIn: T(2, i), tTitle: T(2, i + 0.5), midi: m(['C5', 'E5', 'G5'][i]) }));

  // COOK: one step ticks off per beat, climbing the D chord
  const STEPS = ['Cria a conta (nome e WhatsApp)', 'Entra nos Duelos', 'Busca pelo nome ou abre o link', 'Desafia e marca o jogo'];
  const steps = STEPS.map((text, i) => ({ text, i, t: T(3, i), midi: m(['D5', 'F#5', 'A5', 'D6'][i]) }));

  // SHARE: call and response, one bubble per beat (them = e-piano, me = guitar)
  const chat = [
    { t: T(4, 0), who: 'them', text: 'Topa um duelo, pato? 🦆', midi: m('E5') },
    { t: T(4, 1), who: 'me', text: 'Pato é você! Sábado 9h', midi: m('G5') },
    { t: T(4, 2), who: 'them', text: 'Placar: 6 x 0. Sem mentira 😎', midi: m('C5') },
  ];

  // STATS + END
  const stats = [
    { t: T(6, 0), big: '12', small: 'pontos por vitória, sem mentira', midi: m('G4') },
    { t: T(6, 2), big: '3 meses', small: 'cada temporada recomeça o ranking', midi: m('D5') },
  ];
  const tagline = [{ w: 'Duele.', t: T(7, 1) }, { w: 'Pontue.', t: T(7, 1.5) }, { w: 'Sem mentira.', t: T(7, 2) }];
  const cta = T(7, 3);

  const musicbox = [...placeBar(clock, HK[1], 0, 12)];
  const payoffHook = [...placeBar(clock, HK[1], 5), ...placeBar(clock, HK[3], 6)];
  const leaves = [];
  { const r = U.mulberry32(31); for (let i = 0; i < 46; i++) leaves.push({ x: r(), spin: r() * 6, s: 0.6 + r() * 0.7, d: r() * 0.4, seed: i }); }

  const captions = [
    { t: T(1, 0.2), end: T(1, 3.7), n: '1', text: 'Desafie seu amigo' },
    { t: T(2, 0.2), end: T(2, 3.7), n: '2', text: 'Mande o link' },
    { t: T(3, 0.2), end: T(3, 3.7), n: '3', text: 'Sem arena? Joga igual' },
    { t: T(4, 0.2), end: T(4, 3.3), n: '4', text: 'Placar com número' },
  ];

  // named moments: `render.js stills @plate`, `clip @plate-2 @plate+2`, `board`, and `verify` (sync: 'av')
  const markers = {
    door: { t: ev.doorOpen, sync: 'a' },
    shutter: { t: ev.shutter, sync: 'a' },
    tap: { t: ev.tap, sync: 'a' },
    cook: T(3),
    share: T(4),
    breath: ev.breath[0],
    plate: { t: ev.plate, sync: 'av' },
    stats: T(6),
    logo: { t: ev.logo, sync: 'av' },
  };

  const SCORE = {
    FPS, FORMAT, W, H, SAFE, DURATION, clock, T, BEAT, BAR, S, m, chords, chordAt, HK, ev, markers,
    chips, cards, steps, chat, stats, tagline, cta, musicbox, payoffHook, leaves, captions,
  };
  if (node) module.exports = SCORE; else globalThis.SCORE = SCORE;
})();
