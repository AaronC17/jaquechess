const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'engine.js'), 'utf8');
const createEngine = new Function(src + '\nreturn createEngine;')();
const E = createEngine();
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } };

const perfts = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890, 3894594]],
];
let t = Date.now();
for (const [fen, exp] of perfts) {
  E.load(fen);
  exp.forEach((n, i) => { const got = E.perft(i + 1); ok(got === n, `perft ${fen} d${i + 1} expected ${n} got ${got}`); });
  ok(E.fen() === fen, `fen roundtrip ${fen} -> ${E.fen()}`);
}
console.log('perft done in', Date.now() - t, 'ms');

function walk(d) {
  if (!E.rehash()) { fails++; console.log('HASH MISMATCH at', E.fen()); return; }
  if (d === 0) return;
  for (const m of E.legal()) { E.make(m); walk(d - 1); E.unmake(); }
}
for (const [fen] of perfts) { E.load(fen); walk(3); ok(E.fen() === fen, 'restore after walk ' + fen); }
console.log('hash walk done');

const sanCase = (fen, list) => { E.load(fen); const sans = E.legal().map(m => E.san(m)); for (const s of list) ok(sans.includes(s), `SAN ${s} missing in ${fen}: ${sans.join(' ')}`); };
sanCase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e4', 'Nf3', 'Na3', 'h3']);
sanCase('7k/8/8/8/8/8/8/R3R1K1 w - - 0 1', ['Rab1', 'Reb1', 'Ra8+', 'Re8+', 'Rf1']);
sanCase('7k/8/8/8/8/8/1N3N2/6K1 w - - 0 1', ['Nbd3', 'Nfd3', 'Nbd1', 'Nfd1', 'Nh3']);
sanCase('7k/R7/8/8/8/8/8/R5K1 w - - 0 1', ['R1a4', 'R7a4', 'Rh7+']);
sanCase('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['Ra8#']);
sanCase('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', ['O-O', 'O-O-O', 'Qxf6', 'dxe6', 'Nxf7', 'Bxa6']);
sanCase('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', ['Kh1', 'Bc5', 'Rf2']);
sanCase('1n5k/P7/8/8/8/8/8/6K1 w - - 0 1', ['a8=Q', 'axb8=Q+', 'axb8=N']);
sanCase('rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3', ['exf6', 'e6']);
sanCase('7k/8/8/8/8/8/1Q6/1Q4K1 w - - 0 1', ['Qb8+', 'Q2c1', 'Q1c2+', 'Qg6#']);
console.log('san done');

const st = (fen) => { E.load(fen); return E.status(); };
ok(st('7k/5QQ1/8/8/8/8/8/6K1 b - - 0 1').reason === 'mate', 'mate protegido por otra dama');
let s = st('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'); ok(!s.over, 'not over');
s = st('R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1'); ok(s.over && s.reason === 'mate' && s.winner === 1, 'mate detect ' + JSON.stringify(s));
s = st('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'); ok(s.over && s.reason === 'stalemate', 'stalemate ' + JSON.stringify(s));
s = st('7k/8/6K1/8/8/8/8/2B5 b - - 0 1'); ok(s.over && s.reason === 'material', 'material ' + JSON.stringify(s));
s = st('7k/8/6K1/8/8/8/8/2B2b2 b - - 0 1'); ok(!s.over, 'opposite color bishops ok ' + JSON.stringify(s));
s = st('7k/8/6K1/8/8/8/8/2B3b1 b - - 0 1'); ok(s.over && s.reason === 'material', 'same color bishops ' + JSON.stringify(s));
s = st('7k/8/6K1/8/8/8/8/4R3 b - - 100 80'); ok(s.over && s.reason === 'fifty', 'fifty ' + JSON.stringify(s));

E.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
const byUci = u => E.legal().find(m => E.uci(m) === u);
for (const u of ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1']) E.make(byUci(u));
ok(!E.status().over, 'not yet threefold');
E.make(byUci('f6g8'));
s = E.status(); ok(s.over && s.reason === 'repetition', 'threefold ' + JSON.stringify(s));
E.load('4r1k1/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
const epHash = E.hash().join(' ');
ok(!byUci('e5d6'), 'un peón clavado no captura al paso');
E.load('4r1k1/8/8/3pP3/8/8/8/4K3 w - - 0 1');
ok(E.hash().join(' ') === epHash, 'una captura al paso ilegal no cambia la identidad de la posición');
E.load('7k/8/8/4P3/8/8/8/6K1 w - d6 0 1');
const impossibleEP = E.fen();
ok(!byUci('e5d6') && E.fen() === impossibleEP, 'una captura al paso sin víctima no altera el tablero');
console.log('status done');

function timeThink(fen, o, label) {
  E.load(fen); E.clearTT();
  const t0 = Date.now(); const m = E.think(o); const dt = Date.now() - t0;
  const inf = E.info();
  console.log(label, 'move', E.san(m), 'depth', inf.depth, 'score', inf.score, 'nodes', inf.nodes, 'ms', dt);
  return { m, san: E.san(m), dt, inf };
}
let r;
r = timeThink('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: 24, time: 1500 }, 'mate1'); ok(r.san === 'Ra8#', 'mate in 1');
r = timeThink('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2', { depth: 24, time: 1500 }, 'fool'); ok(r.san === 'Qh4#', 'fools mate');
r = timeThink('7k/8/5K2/8/8/8/8/R7 w - - 0 1', { depth: 24, time: 1500 }, 'mate2'); ok(r.inf.score === 99997, 'mate in 2 found');
r = timeThink('6k1/5ppp/8/8/8/8/8/R5K1 w - - 99 80', { depth: 24, time: 1500 }, 'mate precedes fifty'); ok(r.san === 'Ra8#', 'mate prevails over fifty-move rule');
r = timeThink('4k3/8/8/3q4/8/8/3Q4/4K3 w - - 0 1', { depth: 24, time: 1500 }, 'freeQ'); ok(r.san === 'Qxd5', 'take queen');
r = timeThink('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 2 3', { depth: 24, time: 1500 }, 'scholar'); ok(r.san === 'Qxf7#', 'scholar mate');
r = timeThink('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { depth: 24, time: 1800 }, 'start hard');
r = timeThink('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', { depth: 24, time: 1800 }, 'kiwi hard');
r = timeThink('r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', { depth: 24, time: 1800 }, 'mid hard');
r = timeThink('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', { depth: 3, noise: 25, time: 2500 }, 'kiwi medio');
r = timeThink('r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', { depth: 3, noise: 25, time: 2500 }, 'mid medio');
r = timeThink('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', { depth: 1, noise: 150, time: 3000 }, 'kiwi facil');
r = timeThink('8/8/8/4k3/8/8/8/4K2R w K - 0 1', { depth: 24, time: 1800 }, 'KR v K');

function selfPlay(levelW, levelB, maxPlies, verbose) {
  E.load('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'); E.clearTT();
  const sans = []; let maxT = 0;
  for (let i = 0; i < maxPlies; i++) {
    const s = E.status(); if (s.over) { return { sans, s, maxT }; }
    const o = E.turn() > 0 ? levelW : levelB;
    const t0 = Date.now(); const m = E.think(o); maxT = Math.max(maxT, Date.now() - t0);
    ok(E.legal().includes(m), 'engine returned illegal move');
    sans.push(E.san(m)); E.make(m);
  }
  return { sans, s: E.status(), maxT };
}
const L = { facil: { depth: 1, noise: 150, time: 3000 }, medio: { depth: 3, noise: 25, time: 2500 }, dificil: { depth: 24, time: 600 } };
let g = selfPlay(L.dificil, L.facil, 200); console.log('hard vs easy:', g.s, 'plies', g.sans.length, 'maxT', g.maxT, '\n', g.sans.join(' '));
g = selfPlay(L.medio, L.dificil, 200); console.log('medio vs hard:', g.s, 'plies', g.sans.length, 'maxT', g.maxT, '\n', g.sans.join(' '));
console.log(fails ? `${fails} FAILURES` : 'ALL OK');
process.exitCode = fails ? 1 : 0;
