function engineHandle(E, q) {
  E.load(q.fen0, q.variant);
  for (let i = 0; i < q.ucis.length; i++) {
    const lm = E.legal();
    let mv = 0;
    for (let j = 0; j < lm.length; j++) if (E.uci(lm[j]) === q.ucis[i]) { mv = lm[j]; break; }
    if (!mv) throw new Error('Jugada no válida: ' + q.ucis[i]);
    E.make(mv);
  }
  if (q.type === 'move') {
    const lm = E.legal();
    if (!lm.length) return { uci: '' };
    if (q.level.random && Math.random() < q.level.random) return { uci: E.uci(lm[Math.floor(Math.random() * lm.length)]) };
    const m = E.think(q.level);
    return { uci: m ? E.uci(m) : '' };
  }
  return E.analyze(q);
}
