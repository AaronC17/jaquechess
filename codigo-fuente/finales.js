// Dos reyes y una torre, dama o peón. Casillas de 0 (a8) a 63 (h1), con el
// bando fuerte jugando hacia arriba. También lo usa el generador de las tablas.
function endingIndex(piece, strong, weak, man, defending) {
  if (piece === 1) {
    const flip = man & 4 ? 7 : 0;
    const pawn = ((man >> 3) - 1) * 4 + ((man ^ flip) & 7);
    return ((20 + pawn) * 4096 + (strong ^ flip) * 64 + (weak ^ flip)) * 2 + Number(defending);
  }
  // Las ocho simetrías del tablero dejan al rey defensor en diez casillas.
  const flip = (weak & 4 ? 7 : 0) ^ (weak & 32 ? 56 : 0);
  weak ^= flip; strong ^= flip; man ^= flip;
  const x = weak & 7, y = weak >> 3, hi = Math.max(x, y);
  if (y > x) {
    strong = (strong & 7) * 8 + (strong >> 3);
    man = (man & 7) * 8 + (man >> 3);
  }
  const king = hi * (hi + 1) / 2 + Math.min(x, y);
  return (((piece - 4) * 10 + king) * 4096 + man * 64 + strong) * 2 + Number(defending);
}

// La fase depende del material, también al importar un FEN en la jugada 1.
function endingPhase(board) {
  let pieces = 0, phase = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 8) { sq += 7; continue; }
    const p = Math.abs(board[sq]);
    if (!p || p === 6) continue;
    pieces++;
    if (p > 1) phase += p === 5 ? 4 : p === 4 ? 2 : 1;
  }
  return { three: pieces === 1, late: phase <= 6 || pieces <= 8 };
}

// Se descomprime una sola vez, al llegar a un final de tres piezas, incluso sin red.
let endingData;
function loadEndings() {
  if (!endingData) endingData = (async () => {
    const bytes = Uint8Array.from(atob('/*FINALES_DTM*/'), c => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const table = new Uint8Array(await new Response(stream).arrayBuffer());
    return table.length === 44 * 4096 ? table : null;
  })().catch(() => null);
  return endingData;
}

function threePieceEval(engine, table) {
  if (!table || engine.status().over) return null;
  const fen = engine.fen().split(' '), half = Number(fen[4]);
  if (fen[2] !== '-') return null; // El enroque exige búsqueda normal.
  const board = engine.boardCopy();
  let man = -1;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 8) { sq += 7; continue; }
    if (!board[sq] || Math.abs(board[sq]) === 6) continue;
    if (man !== -1) return null;
    man = sq;
  }
  const piece = Math.abs(board[man]), strong = Math.sign(board[man]), turn = engine.turn();
  // Con un peón y el contador muy avanzado importa el tiempo hasta el próximo avance.
  if (![1, 4, 5].includes(piece) || (piece === 1 && half > 44)) return null;
  const square = sq => ((sq >> 4) * 8 + (sq & 7)) ^ (strong < 0 ? 56 : 0);
  const strongKing = square(board.indexOf(strong * 6));
  function probe(king, weak, pc, pos) {
    return table[endingIndex(pc, king, weak, pos, false) >> 1];
  }
  // Cada valor incluye la jugada que acabamos de hacer. La defensa elige
  // tablas si puede (incluida la repetición), o el mate más lejano.
  function distance(m) {
    const end = engine.status();
    if (end.over) return end.reason === 'mate' ? 1 : 0;
    const to = square((m >> 7) & 127);
    if (turn !== strong) return probe(strongKing, to, piece, square(man));
    const movedKing = (m & 127) !== man;
    const pc = (m >> 14) & 7 || piece, king = movedKing ? to : strongKing, pos = movedKing ? square(man) : to;
    let longest = 0;
    for (const reply of engine.legal()) {
      const weak = square((reply >> 7) & 127);
      if (weak === pos) return 0;
      const value = probe(king, weak, pc, pos);
      if (!value) return 0;
      if (half >= 6) {
        engine.make(reply);
        try { if (engine.status().over) return 0; } finally { engine.unmake(); }
      }
      longest = Math.max(longest, value);
    }
    return longest + 1;
  }
  const lines = engine.legal().map(m => {
    let plies;
    engine.make(m);
    try { plies = distance(m); } finally { engine.unmake(); }
    if (piece !== 1 && half + plies > 100) plies = 0;
    return { uci: engine.uci(m), score: plies ? strong * (MATEV - plies) : 0, mate: strong * Math.ceil(plies / 2) };
  });
  lines.sort((a, b) => (b.score - a.score) * turn);
  const [best, second] = lines;
  return { tb: true, sf: false, best: best.uci, score: best.score, mate: best.mate,
    second: second?.score ?? null, secondUci: second?.uci || '' };
}
