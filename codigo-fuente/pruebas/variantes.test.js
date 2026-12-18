// Pruebas de las variantes: node pruebas/variantes.test.js  (debe terminar con ALL OK)
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'engine.js'), 'utf8');
const createEngine = new Function(src + '\nreturn createEngine;')();
const E = createEngine();
let fails = 0;
let checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log("FAIL", msg); } };
const find = u => E.legal().find(m => E.uci(m) === u);
const play = (...us) => { for (const u of us) { const m = find(u); ok(m, 'jugada ilegal ' + u + ' en ' + E.fen()); if (!m) return false; E.make(m); } return true; };
const quick = process.argv.includes('--rapido');

// Chess960: the standard perft suite (Reinhard Scharnagl / H.G. Muller).
const p960 = [
  ['bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9', [21, 528, 12189, 326672]],
  ['2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe - 1 9', [21, 807, 18002, 667366]],
  ['b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9', [20, 479, 10471, 273318]],
  ['qbbnnrkr/2pp2pp/p7/1p2pp2/8/P3PP2/1PPP1KPP/QBBNNR1R w hf - 0 9', [22, 593, 13440, 382958]],
  ['1nbbnrkr/p1p1ppp1/3p4/1p3P1p/3Pq2P/8/PPP1P1P1/QNBBNRKR w HFhf - 0 9', [28, 1120, 31058, 1171749]],
  ['qnbnr1kr/ppp1b1pp/4p3/3p1p2/8/2NPP3/PPP1BPPP/QNB1R1KR w HEhe - 1 9', [29, 899, 26578, 824055]],
];
for (const [fen, exp] of p960) {
  E.load(fen, 'chess960');
  exp.slice(0, quick ? 3 : 4).forEach((n, i) => { const got = E.perft(i + 1); ok(got === n, `960 perft ${fen} d${i + 1} esperado ${n} obtenido ${got}`); });
}
ok(createEngine().startFen('chess960', 518) === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '960 n.º 518 es la posición normal');
{
  const seen = new Set();
  for (let n = 0; n < 960; n++) { const f = E.startFen('chess960', n); seen.add(f); E.load(f, 'chess960'); ok(E.legal().length >= 18, '960 ' + n + ' tiene jugadas'); ok(E.fen() === f, '960 fen ' + f + ' -> ' + E.fen()); }
  ok(seen.size === 960, '960 posiciones distintas: ' + seen.size);
}
// Castling by moving the king onto its rook, from a position where king and rook start next to each other.
E.load('rk6/8/8/8/8/8/8/RK6 w Aa - 0 1', 'chess960');
{
  const c = E.legal().find(m => E.san(m) === 'O-O-O');
  ok(c && E.uci(c) === 'b1a1', '960 enroque largo rey sobre torre: ' + (c && E.uci(c)));
  E.make(c); ok(E.fen().startsWith('rk6/8/8/8/8/8/8/2KR4 b q'), '960 tras O-O-O: ' + E.fen()); E.unmake();
  ok(E.fen() === 'rk6/8/8/8/8/8/8/RK6 w Qq - 0 1', '960 unmake: ' + E.fen());
}

// Perft from the start of each variant. KOTH and three-check equal standard chess up to depth 4.
const starts = {
  kingofthehill: [20, 400, 8902, 197281], threecheck: [20, 400, 8902, 197281], crazyhouse: [20, 400, 8902, 197281],
  atomic: [20, 400, 8902, 197326], antichess: [20, 400, 8067, 153299], horde: [8, 128, 1274, 23310], racingkings: [21, 421, 11264, 296242]
};
for (const [v, exp] of Object.entries(starts)) {
  E.load(E.startFen(v), v);
  const got = exp.slice(0, quick ? 3 : 4).map((_, i) => E.perft(i + 1));
  ok(got.every((n, i) => n === exp[i]), `perft ${v} esperado ${exp} obtenido ${got}`);
}

// Incremental hash and full restore after walking the tree.
function walk(d) {
  if (!E.rehash()) { fails++; console.log('HASH', E.variant(), E.fen()); return; }
  if (d === 0) return;
  for (const m of E.legal()) { E.make(m); walk(d - 1); E.unmake(); }
}
const walks = [
  ['chess960', 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9'],
  ['crazyhouse', 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R[Pp] w KQkq - 4 5'],
  ['atomic', 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 4'],
  ['threecheck', 'rnbqkbnr/ppp2ppp/8/3pp3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 2+3 0 3'],
  ['antichess', 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w - - 0 2'],
  ['horde', E.startFen('horde')], ['racingkings', E.startFen('racingkings')], ['kingofthehill', E.startFen('kingofthehill')]
];
for (const [v, f] of walks) { E.load(f, v); const f0 = E.fen(); walk(3); ok(E.fen() === f0, 'restaurar ' + v + ' ' + E.fen()); if (v !== 'chess960') ok(f0 === f, 'fen ida y vuelta ' + v + ': ' + f0); }

// King of the hill.
E.load('4k3/8/8/8/8/4K3/8/8 w - - 0 1', 'kingofthehill');
play('e3e4');
ok(E.status().over && E.status().reason === 'hill' && E.status().winner === 1, 'rey de la colina: e4 gana');
ok(E.legal().length === 0, 'rey de la colina: sin jugadas tras ganar');

// Three-check: the third check wins.
E.load('4k3/8/8/8/8/8/8/R3K3 w - - 2+3 0 1', 'threecheck');
ok(E.checks()[0] === 1, 'tres jaques: ya dio uno');
play('a1a8');
ok(!E.status().over && E.checks()[0] === 2, 'tres jaques: segundo jaque');
E.load('4k3/8/8/8/8/8/8/R3K3 w - - 1+3 0 1', 'threecheck');
{ const m = find('a1a8'); ok(m && E.san(m) === 'Ra8#', 'tres jaques: el tercero se marca # (' + (m && E.san(m)) + ')'); }
play('a1a8');
ok(E.status().reason === 'threecheck' && E.status().winner === 1, 'tres jaques: tercer jaque gana');

// Racing kings: no checks allowed, first to the last rank.
E.load(E.startFen('racingkings'), 'racingkings');
ok(!E.legal().some(m => { E.make(m); const c = E.inCheck(); E.unmake(); return c; }), 'carrera: ninguna jugada da jaque');
E.load('8/1k5K/8/8/8/8/8/8 w - - 0 1', 'racingkings');
play('h7h8');
ok(!E.status().over, 'carrera: las negras aún pueden empatar');
play('b7b8');
ok(E.status().over && E.status().winner === 0, 'carrera: ambos llegan, tablas');
E.load('8/7K/1k6/8/8/8/8/8 w - - 0 1', 'racingkings');
play('h7h8');
ok(E.status().over && E.status().winner === 1, 'carrera: blancas ganan si las negras no llegan');

// Horde: black wins by capturing every white piece.
E.load('4k3/8/8/8/8/8/3p4/4P3 b - - 0 1', 'horde');
play('d2e1q');
ok(E.status().over && E.status().reason === 'horde' && E.status().winner === -1, 'horda: sin piezas blancas ganan las negras');
E.load(E.startFen('horde'), 'horde');
ok(!find('a1a3') && E.perft(1) === 8, 'horda: posición inicial');
E.load('4k3/8/8/8/8/8/8/P7 w - - 0 1', 'horde');
ok(!!find('a1a3'), 'horda: peón de la primera fila avanza dos');

// Antichess: captures are compulsory and losing everything wins.
E.load('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w - - 0 2', 'antichess');
ok(E.legal().length === 1 && E.uci(E.legal()[0]) === 'e4d5', 'antichess: captura obligatoria');
E.load('8/8/8/8/8/8/1p6/8 b - - 0 1', 'antichess');
ok(E.legal().some(m => E.uci(m) === 'b2b1k'), 'antichess: coronar en rey');
E.load('8/8/8/8/8/8/8/k6R b - - 0 1', 'antichess');
play('a1b1');
{ const st = E.status(); ok(!st.over, 'antichess: la partida sigue'); }
E.load('8/8/8/8/8/8/8/kR6 b - - 0 1', 'antichess');
play('a1b1');
ok(E.status().over && E.status().winner === 1, 'antichess: quien se queda sin piezas gana');

// Atomic: explosions.
E.load('4k3/8/8/3np3/4Q3/8/8/4K3 w - - 0 1', 'atomic');
play('e4d5');
ok(E.piece(51) === 0 && E.piece(68) === 0 && E.piece(52) === -1, 'atómico: el peón sobrevive a la explosión, el caballo y la dama no');
E.load('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1', 'atomic');
{ const m = find('d1d8'); ok(m && E.san(m) === 'Qxd8#', 'atómico: explotar al rey es # (' + (m && E.san(m)) + ')'); }
play('d1d8');
ok(E.status().over && E.status().reason === 'explosion' && E.status().winner === 1, 'atómico: explotar el rey gana');
E.load('8/8/8/8/8/8/4q3/4K2k w - - 0 1', 'atomic');
ok(!find('e1e2'), 'atómico: el rey no puede capturar');
E.load('8/8/8/8/8/8/3kq3/4K3 w - - 0 1', 'atomic');
ok(!E.inCheck(), 'atómico: reyes juntos no hay jaque');

// Crazyhouse: captured pieces change sides and can be dropped.
E.load(E.startFen('crazyhouse'), 'crazyhouse');
play('e2e4', 'd7d5', 'e4d5');
ok(E.fen().includes('[P]'), 'crazyhouse: la captura va a la reserva ' + E.fen());
play('d8d5');
ok(E.fen().includes('[Pp]'), 'crazyhouse: reserva de ambos ' + E.fen());
{ const d = find('P@e6'); ok(d && E.san(d) === 'P@e6', 'crazyhouse: soltar un peón'); ok(!find('P@e8') && !find('P@a1'), 'crazyhouse: ni en la primera ni en la última fila'); }
E.load('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'crazyhouse');
play('b7b8q');
ok(E.fen().startsWith('1Q~2k3'), 'crazyhouse: pieza coronada marcada ' + E.fen());
E.load('rQ~2k3/8/8/8/8/8/8/4K3[] b - - 0 1', 'crazyhouse');
play('a8b8');
ok(E.fen().includes('[p]'), 'crazyhouse: la coronada capturada vuelve como peón ' + E.fen());
E.unmake(); ok(E.fen() === 'rQ~2k3/8/8/8/8/8/8/4K3[] b - - 0 1', 'crazyhouse: deshacer ' + E.fen());

// The engine plays something legal in every variant.
for (const v of E.variants) {
  E.load(E.startFen(v), v);
  for (let i = 0; i < 12; i++) { const lm = E.legal(); if (!lm.length) break; const m = E.think({ depth: 3, time: 120 }); ok(lm.includes(m), 'motor ' + v + ' jugada legal'); E.make(m); }
}

console.log(checks + ' comprobaciones'); console.log(fails ? fails + ' FALLOS' : 'ALL OK');
process.exit(fails ? 1 : 0);
