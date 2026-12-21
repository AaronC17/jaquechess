const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const read = name => fs.readFileSync(path.join(__dirname, '..', name));
const { E, gradeMove, threePieceEval, endingPhase } = new Function(
  ['engine.js', 'finales.js', 'notas.js'].map(name => read(name).toString()).join('\n') +
  '\nreturn { E: createEngine(), gradeMove, threePieceEval, endingPhase };'
)();
const table = zlib.inflateSync(read('finales.dtm'));
assert.equal(table.length, 44 * 4096);
function analysis() {
  const fen = E.fen(), hash = E.hash(), status = E.status();
  if (status.over) return { over: status.reason, score: (status.winner || 0) * 100000 };
  const a = threePieceEval(E, table);
  assert.ok(a);
  assert.equal(E.fen(), fen);
  assert.deepEqual(E.hash(), hash);
  return { ...a, n: E.legal().length };
}
function move(uci) {
  const m = E.legal().find(m => E.uci(m) === uci);
  assert.ok(m, uci + ' en ' + E.fen());
  E.make(m);
}
function play(fen, uci) {
  E.load(fen + ' - - 0 1');
  const a = analysis(), turn = E.turn();
  assert.ok(endingPhase(E.boardCopy()).late);
  move(uci);
  const b = analysis(), r = gradeMove(a, b, uci, turn, {}, false, true);
  return { a, b, ...r };
}

// La dama ahoga; la torre gana. También con colores invertidos.
for (const [fen, promotion, side] of [['8/k1P5/2K5/8/8/8/8/8 w', 'c7c8', 1], ['8/8/8/8/8/2k5/K1p5/8 b', 'c2c1', -1]]) {
  const rook = play(fen, promotion + 'r');
  assert.equal(rook.a.mate, side * 2);
  assert.equal(rook.b.mate, side);
  assert.equal(rook.c, 'excelente');
  for (const p of ['q', 'b', 'n']) {
    const r = play(fen, promotion + p);
    assert.equal(r.b.over, p === 'q' ? 'stalemate' : 'material');
    assert.equal(r.c, 'malo');
    assert.ok(r.loss >= 25);
  }
}
// Ni el peón pasado ni la ventaja de material garantizan ganar.
const pawn = '7k/8/6P1/5K2/8/8/8/8 w';
assert.equal(play(pawn, 'f5f6').c, 'excelente');
assert.equal(play(pawn, 'g6g7').c, 'malo');
assert.equal(play('k7/8/1PK5/8/8/8/8/8 w', 'b6b7').why, 'holds');
const mate = '7k/5K2/8/8/8/8/8/R7 w';
assert.equal(play(mate, 'a1h1').c, 'excelente');
assert.equal(play(mate, 'a1a2').c, 'impreciso');
assert.equal(play('7k/8/6K1/8/8/8/8/5Q2 w', 'f1f7').c, 'malo');
const rook = '7k/8/5K2/8/8/8/8/R7 w';
for (const u of ['f6f7', 'f6g6']) {
  const r = play(rook, u);
  assert.equal(r.c, 'muybueno');
  assert.equal(r.loss, 0);
}
assert.equal(play(rook, 'a1a8').why, 'slower');
assert.equal(play('8/k1P5/2K5/8/8/8/8/8 b', 'a7a8').why, 'sooner');
assert.equal(play('8/k1P5/2K5/8/8/8/8/8 b', 'a7a6').c, 'muybueno');
assert.equal(play('8/8/8/8/8/1k6/4q3/K7 w', 'a1b1').c, 'forzada');

// El mate prevalece sobre las 50 jugadas, pero no un mate que llegará tarde.
E.load(mate + ' - - 99 80');
assert.equal(analysis().mate, 1);
E.load(rook + ' - - 98 80');
assert.equal(analysis().score, 0);
E.load(rook + ' - - 97 80');
assert.equal(analysis().mate, 2);
// El rey puede hacer tablas por repetición en una posición normalmente perdida.
E.load('7k/8/8/8/8/8/8/R5K1 w - - 0 1');
for (const u of ['a1a2', 'h8g8', 'a2a1', 'g8h8', 'a1a2', 'h8g8', 'a2a1']) move(u);
const defense = analysis();
assert.equal(defense.best, 'g8h8');
assert.equal(defense.score, 0);
move(defense.best);
assert.equal(E.status().reason, 'repetition');

// La tercera jugada no hereda el empate de las dos primeras, ni siquiera
// cuando la búsqueda posterior le da una puntuación mejor.
for (const side of [1, -1]) {
  const a = { n: 12, best: 'a1a2', secondUci: 'a1a3', score: side * 22, second: side * 21, sf: true, depth: 16 };
  const b = { score: side * 23, sf: true, depth: 16 };
  const grade = (u, late, before = a, after = b) => gradeMove(before, after, u, side, {}, false, late);
  assert.equal(grade('a1a3', false).c, 'excelente');
  assert.equal(grade('a1a4', false).c, 'muybueno');
  assert.equal(grade('a1a3', true).c, 'muybueno');
  assert.equal(grade('a1a2', true).c, 'muybueno');
  assert.equal(grade('a1a2', true, { ...a, second: -side * 85 }).c, 'excelente');
  assert.equal(grade('a1a2', true, { ...a, second: -side * 85 }, { score: -side * 200 }).c, 'muybueno');
  const won = { ...a, score: side * 1500, second: side * 1200 };
  assert.equal(grade('a1a4', true, won, { score: side * 900 }).c, 'impreciso');
  assert.equal(grade('a1a4', true, won, { score: side * 1400, lastSac: 100 }).c, 'impreciso');
  assert.equal(grade('a1a4', true, won, { score: side * 1000, lastSac: 500 }).c, 'malo');
  assert.equal(grade('a1a4', true, won, { score: 0, over: 'repetition' }).c, 'malo');
}
console.log('Notas, mates, tablas, coronaciones y finales con ambos colores: OK');
