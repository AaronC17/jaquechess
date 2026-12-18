const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const createEngine = new Function(read('engine.js') + '\nreturn createEngine;')();
const catalog = read('app.js').match(/const PUZ = (\[[\s\S]*?\n\]);/);
if (!catalog) throw new Error('No se encontró el catálogo de ejercicios.');
const exercises = new Function('return ' + catalog[1])();
const E = createEngine();

function isForcedMate(mover, plies) {
  const status = E.status();
  if (status.over) return status.reason === 'mate' && status.winner === mover;
  if (!plies) return false;
  const test = move => {
    E.make(move);
    const mate = isForcedMate(mover, plies - 1);
    E.unmake();
    return mate;
  };
  return E.turn() === mover ? E.legal().some(test) : E.legal().every(test);
}

let failures = 0;
for (const { id, fen, n, title } of exercises) {
  E.load(fen);
  const mover = E.turn();
  const expected = isForcedMate(mover, 2 * n - 1);
  const shorter = n > 1 && isForcedMate(mover, 2 * n - 3);
  if (!expected || shorter) failures++;
  console.log(`${expected && !shorter ? 'OK' : 'FAIL'} ${id} · ${title} · mate en ${n}`);
}
const { openings, legalExample } = new Function(read('estudios.js') + '\nreturn { openings, legalExample };')();
if (!openings.length) throw new Error('No hay aperturas para la exhibición.');
const scores = JSON.parse(read('aperturas.json'));
for (const [key, [best, score, second]] of Object.entries(scores)) {
  E.load(E.startFen('standard'));
  for (const uci of key.split(' ').filter(Boolean)) {
    const move = E.legal().find(m => E.uci(m) === uci);
    if (!move) throw new Error(`Secuencia de apertura inválida: ${key}`);
    E.make(move);
  }
  const options = E.legal();
  if (!options.some(m => E.uci(m) === best) || !Number.isFinite(score) || (options.length > 1 && !Number.isFinite(second))) {
    throw new Error(`Evaluación de apertura incorrecta para ${key}: ${best}`);
  }
}
console.log(`OK ${Object.keys(scores).length} evaluaciones de apertura`);
for (const line of [...openings, legalExample]) {
  if (line.moves.length < 5 || line.notes.length !== line.moves.length + 1) throw new Error(`${line.title}: faltan jugadas o notas`);
  line.notes.forEach((note, ply) => {
    if (typeof note !== 'string' || !note.trim() || /[{}]/.test(note)) throw new Error(`${line.title}: nota vacía o incompatible con PGN en la posición ${ply}`);
  });
  E.load(E.startFen('standard'));
  for (const uci of line.moves) {
    const move = E.legal().find(m => E.uci(m) === uci);
    if (!move) throw new Error(`${line.title}: ${uci} no es legal en ${E.fen()}`);
    E.make(move);
  }
  const status = E.status();
  for (let ply = 0; ply <= line.moves.length; ply++) {
    if (ply === line.moves.length && status.reason === 'mate') continue;
    if (!scores[line.moves.slice(0, ply).join(' ')]) throw new Error(`${line.title}: falta evaluación en ${ply}`);
  }
  const valid = line === legalExample ? status.reason === 'mate' && status.winner === 1 : !status.over;
  if (!valid) failures++;
  console.log(`${valid ? 'OK' : 'FAIL'} ${line.title} · ${line.moves.length} medias jugadas`);
}
process.exitCode = failures || !exercises.length ? 1 : 0;
