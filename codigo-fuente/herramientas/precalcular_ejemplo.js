const fs = require('fs');
const createEngine = new Function(fs.readFileSync(require('path').join(__dirname, '..', 'engine.js'), 'utf8') + '\nreturn createEngine;')();
const engineHandle = new Function(fs.readFileSync(require('path').join(__dirname, '..', 'handle.js'), 'utf8') + '\nreturn engineHandle;')();
const E = createEngine(), P = createEngine();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const pgn = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';
const sans = pgn.split(/\s+/).filter(t => !/^\d+\.$/.test(t));
P.load(START); const ucis = [];
for (const s of sans) { const m = P.legal().find(x => P.san(x) === s); if (!m) throw new Error('bad ' + s); ucis.push(P.uci(m)); P.make(m); }
const out = [];
for (let i = 0; i <= ucis.length; i++) {
  const r = engineHandle(E, { type: 'analyze', fen0: START, ucis: ucis.slice(0, i), time: 2500, second: true });
  const keep = {}; for (const k of ['n','chk','turn','score','mate','best','bestSan','depth','second','cap','capSq','gain','lastSac','over']) keep[k] = r[k];
  out.push(keep);
  process.stderr.write(i + ' ' + (sans[i - 1] || '-') + ' score ' + r.score + ' best ' + r.bestSan + ' d' + r.depth + ' sac ' + r.lastSac + '\n');
}
fs.writeFileSync(require('path').join(__dirname, '..', 'opera_an.json'), JSON.stringify({ ucis, an: out }));
console.log('done', ucis.length);
