// Ejecutar con Node si se modifican las líneas de estudios.js o el libro del bot.
// Las dos mejores evaluaciones se guardan desde el punto de vista de las blancas.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const lines = new Function(read('estudios.js') + '\nreturn [...openings, legalExample]')();
const book = new Function('return ' + read('app.js').match(/const BOOK = (\{[^]*?\n\});/)[1])();
const positions = new Set();
for (const { moves } of lines) {
  for (let i = 0; i <= moves.length; i++) positions.add(moves.slice(0, i).join(' '));
}
for (const [prefix, moves] of Object.entries(book)) {
  for (const move of moves) positions.add((prefix + ' ' + move).trim());
}
const sf = spawn(process.execPath, [path.resolve(root, '../stockfish/stockfish-19-lite-single.js')], { stdio: ['pipe', 'pipe', 'inherit'] });
const output = createInterface({ input: sf.stdout })[Symbol.asyncIterator]();
const send = command => sf.stdin.write(command + '\n');
async function until(word, onLine) {
  for (;;) {
    const { value, done } = await output.next();
    if (done) throw new Error('Stockfish se cerró durante el análisis');
    if (value.startsWith(word)) return value;
    if (onLine) onLine(value);
  }
}
async function calculate() {
  send('uci');
  await until('uciok');
  send('setoption name MultiPV value 2');
  send('isready');
  await until('readyok');
  const rows = [];
  for (const key of positions) {
    const turn = key && key.split(' ').length % 2 ? -1 : 1;
    const scores = [];
    let mate = 0;
    send('position startpos' + (key ? ' moves ' + key : ''));
    send('go depth 15');
    const best = (await until('bestmove ', line => {
      const pv = line.match(/ multipv (\d) score (cp|mate) (-?\d+) /);
      if (!pv || /bound/.test(line)) return;
      const [, index, type, value] = pv, v = Number(value);
      if (index === '1' && type === 'mate') mate = turn * v;
      else if (index === '1') mate = 0;
      scores[index] = turn * (type === 'cp' ? v : v > 0 ? 100001 - 2 * v : -100000 - 2 * v);
    })).split(' ')[1];
    // La posición de mate se resuelve directamente con las reglas del tablero.
    if (best === '(none)') continue;
    if (!Number.isFinite(scores[1])) throw new Error('Falta evaluación: ' + key);
    const row = [best, scores[1], scores[2] ?? null];
    if (mate) row.push(mate);
    rows.push(`  "${key}": ${JSON.stringify(row)}`);
  }
  fs.writeFileSync(path.join(root, 'aperturas.json'), '{\n' + rows.join(',\n') + '\n}\n');
  console.log(rows.length + ' posiciones de apertura · Stockfish 19 Lite · profundidad 15');
}
calculate().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => sf.kill());
