// node codigo-fuente/herramientas/generar_finales.js
// Retroanálisis de todos los finales KQK, KRK y KPK, incluidas las subpromociones.
// 0 = tablas; 1 = mate en el tablero; n+1 = mate en n medias jugadas.
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name + '.js'), 'utf8');
const E = new Function(read('engine') + '\nreturn createEngine();')();
const index = new Function(read('finales') + '\nreturn endingIndex;')();
const size = 44 * 4096 * 2;
const previous = new Array(size), pending = new Uint8Array(size), dtm = new Uint8Array(size), queue = [];
const square = s => (s >> 4) * 8 + (s & 7);
const board = Array(64).fill('1');
function position(pc, strong, weak, man, defending) {
  board[strong] = 'K'; board[weak] = 'k'; board[man] = ' P  RQ'[pc];
  const rows = board.join('').match(/.{8}/g).map(row => row.replace(/1+/g, s => s.length));
  board[strong] = board[weak] = board[man] = '1';
  E.load(rows.join('/') + (defending ? ' b' : ' w') + ' - - 0 1');
}

for (const pc of [4, 5, 1]) for (let man = 0; man < 64; man++) {
  if (pc === 1 && (man < 8 || man >= 56 || (man & 4))) continue;
  for (let weak = 0; weak < 64; weak++) {
    if (weak === man || (pc !== 1 && ((weak & 7) > 3 || (weak >> 3) > (weak & 7)))) continue;
    for (let strong = 0; strong < 64; strong++) {
      if (man === strong || (Math.abs((strong & 7) - (weak & 7)) <= 1 && Math.abs((strong >> 3) - (weak >> 3)) <= 1)) continue;
      for (const defending of [false, true]) {
        position(pc, strong, weak, man, defending);
        if (!defending && E.attackedBy((weak >> 3) * 16 + (weak & 7), 1)) continue;
        const id = index(pc, strong, weak, man, defending), moves = E.legal();
        if (!moves.length && E.inCheck()) { dtm[id] = 1; queue.push(id); }
        pending[id] = moves.length;
        for (const m of moves) {
          const to = square((m >> 7) & 127), promo = (m >> 14) & 7;
          // K contra K, K+C o K+A son salidas a tablas.
          if ((defending && to === man) || promo === 2 || promo === 3) continue;
          const king = square(m & 127) === strong;
          const next = defending ? index(pc, strong, to, man, false) :
            index(promo || pc, king ? to : strong, weak, king ? man : to, true);
          (previous[next] ||= []).push(id);
        }
      }
    }
  }
}
// El atacante necesita una continuación ganadora; el defensor debe haber agotado
// todas sus salidas. La cola por distancia conserva el mate más corto contra la
// defensa más larga; lo que nunca entra en ella son tablas.
for (let i = 0; i < queue.length; i++) {
  const id = queue[i];
  for (const parent of previous[id] || []) {
    if (dtm[parent] || ((parent & 1) && --pending[parent])) continue;
    dtm[parent] = dtm[id] + 1;
    queue.push(parent);
  }
}
// Basta guardar el turno atacante: el defensor solo tiene hasta ocho respuestas.
const data = zlib.deflateSync(dtm.filter((_, i) => !(i & 1)), { level: 9 });
fs.writeFileSync(path.join(root, 'finales.dtm'), data);
console.log(queue.length, 'posiciones ganadas;', dtm[queue.at(-1)] - 1, 'medias jugadas hasta el mate más largo;', data.length, 'bytes');
