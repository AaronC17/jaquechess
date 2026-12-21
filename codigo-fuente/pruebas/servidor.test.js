// Prueba del servidor con dos jugadores reales conectados por WebSocket:
//   node pruebas/servidor.test.js     (arranca su propio servidor en un puerto libre)
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const PORT = 18000 + Math.floor(Math.random() * 1000);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'casilla-'));
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const srv = spawn(process.execPath, [path.join(ROOT, 'servidor.js')], { env: Object.assign({}, process.env, { HOST: '127.0.0.1', PORT: String(PORT), CASILLA_DATOS: DATA, CASILLA_PRIMERA_MS: '1500', CASILLA_ABANDONO_MS: '800', CASILLA_ESCALA_RELOJ: '0.02' }), stdio: ['ignore', 'pipe', 'inherit'] });

// Probar la política offline del código fuente sin navegador ni una compilación previa del worker.
async function testOffline() {
  const scope = 'https://ejemplo.test/ajedrez/', handlers = {}, files = new Map();
  const key = req => new URL(req.url || req, scope).href;
  const cache = {
    async addAll(requests) {
      ok(requests.filter(r => /\/(index\.html)?$/.test(r.url)).length === 1, 'instala una sola copia del HTML');
      ok(requests.some(r => r.url.endsWith('/icono-maskable-512.png')), 'incluye el icono adaptable');
      for (const r of requests) files.set(key(r), new Response('inicial'));
    },
    async match(req) { return files.get(key(req))?.clone(); },
    async put(req, res) { files.set(key(req), res); }
  };
  const self = { registration: { scope }, location: new URL(scope), skipWaiting() {}, addEventListener(type, fn) { handlers[type] = fn; } };
  let online = true, status = 200;
  async function network(req) {
    if (!online) throw new Error('sin conexión');
    const type = req.url.endsWith('.wasm') ? 'application/wasm' : 'text/html';
    return new Response(status === 200 ? 'nueva' : 'error', { status, headers: { 'Content-Type': type } });
  }
  require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'codigo-fuente/pwa/sw.js'), 'utf8'), {
    self, caches: { open: async () => cache }, URL, Request, AbortController, setTimeout, clearTimeout, fetch: network
  });
  async function load(name, mode = 'navigate') {
    const pending = [];
    let response;
    handlers.fetch({
      request: { url: key(name), method: 'GET', mode, headers: new Headers() },
      respondWith(p) { response = p; }, waitUntil(p) { pending.push(p); }
    });
    const res = await response;
    if (online && name.endsWith('.wasm')) ok(pending.length > 0, 'mantiene vivo el worker mientras guarda Stockfish');
    await Promise.all(pending);
    return res?.text();
  }
  await new Promise((resolve, reject) => handlers.install({ waitUntil: p => p.then(resolve, reject) }));
  ok(await load('./?reto=abc') === 'nueva', 'una recarga obtiene la actualización sin esperar otro arranque');
  status = 503;
  ok(await load('./') === 'nueva', 'ante un fallo temporal del servidor usa la copia válida');
  status = 200;
  online = false;
  ok(await load('index.html') === 'nueva', 'sin conexión abre el último HTML válido');
  ok(await load('iconos/icono-maskable-512.png', 'cors') === 'inicial', 'icono disponible sin conexión');
  for (const name of ['api/estado', 'ws', 'datos/jugadores.json', 'otro.js']) {
    ok(await load(name) === undefined, 'no intercepta ' + name);
  }
  online = true;
  const motor = 'stockfish/motor.wasm';
  await load(motor, 'cors');
  online = false;
  ok(await load(motor, 'cors') === 'nueva', 'Stockfish queda disponible sin conexión tras el primer uso');
  online = true;
  cache.put = async () => { throw new Error('cuota agotada'); };
  ok(await load('stockfish/otro.wasm', 'cors') === 'nueva', 'sin espacio para caché todavía se puede usar el motor');
  cache.match = async () => { throw new Error('almacenamiento no disponible'); };
  ok(await load('./') === 'nueva', 'una caché inaccesible no impide abrir la app en línea');
}

function client(name) {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws'), inbox = [], waiters = [];
  const c = { ws, inbox, name, token: 'tok_' + name + '_' + Math.random().toString(36).slice(2, 12).padEnd(10, 'x'), game: null };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'start' || m.t === 'game') c.game = m.game;
    inbox.push(m);
    for (const w of waiters.slice()) if (w.f(m)) { waiters.splice(waiters.indexOf(w), 1); w.r(m); }
  };
  c.open = new Promise(r => { ws.onopen = r; });
  c.send = o => ws.send(JSON.stringify(o));
  c.next = (t, f = () => true, ms = 4000) => {
    const i = inbox.findIndex(m => m.t === t && f(m));
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((r, j) => {
      const w = { f: m => m.t === t && f(m), r: m => { inbox.splice(inbox.indexOf(m), 1); r(m); } };
      waiters.push(w);
      setTimeout(() => { if (waiters.includes(w)) { waiters.splice(waiters.indexOf(w), 1); j(new Error(name + ' esperaba ' + t)); } }, ms);
    });
  };
  return c;
}
const pairOf = (a, b) => (a.game.color === 'w' ? [a, b] : [b, a]);
async function play(w, b, ucis) {
  for (let i = 0; i < ucis.length; i++) {
    const p = i % 2 === 0 ? w : b;
    p.send({ t: 'move', id: p.game.id, uci: ucis[i], ply: i });
    await w.next('move', m => m.ply === i + 1); await b.next('move', m => m.ply === i + 1);
  }
}

(async () => {
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.once('exit', code => reject(new Error('El servidor terminó antes de iniciar: ' + code)));
    srv.stdout.on('data', d => { if (String(d).includes('lista')) resolve(); });
  });
  await testOffline();
  const st = await (await fetch('http://127.0.0.1:' + PORT + '/api/estado')).json();
  ok(st.servidor === 'casilla', 'estado del servidor');
  const base = 'http://127.0.0.1:' + PORT;
  ok((await fetch(base + '/datos/jugadores.json')).status === 404, 'no expone los datos');
  ok((await fetch(base + '/%00')).status === 400, 'rechaza rutas con caracteres nulos sin detener el servidor');
  ok((await fetch(base + '/api/estado', { method: 'POST' })).status === 405, 'estado solo admite lectura');
  // Compression, validators and the installable-app files.
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const page = await fetch(base + '/', { headers: { 'Accept-Encoding': 'gzip;q=0, *;q=1' } });
  ok(page.status === 200 && !page.headers.has('content-encoding') && await page.text() === html, 'gzip;q=0 tiene prioridad sobre el comodín');
  const head = await fetch(base + '/', { method: 'HEAD', headers: { 'Accept-Encoding': 'identity' } });
  ok(head.status === 200 && +head.headers.get('content-length') === Buffer.byteLength(html) && !(await head.text()), 'HEAD indica el tamaño original sin enviar el cuerpo');
  const [gz, other] = await Promise.all(['/', '/index.html'].map(url => fetch(base + url, { headers: { 'Accept-Encoding': 'GZip' } })));
  const etag = gz.headers.get('etag');
  ok(gz.headers.get('content-encoding') === 'gzip' && await gz.text() === html && await other.text() === html, 'peticiones simultáneas reciben el HTML completo con gzip');
  ok(!!etag && !!gz.headers.get('last-modified') && gz.headers.get('cache-control') === 'no-cache', 'ETag, Last-Modified y no-cache en la página');
  const unchanged = await fetch(base + '/', { headers: { 'If-None-Match': etag } });
  ok(unchanged.status === 304 && unchanged.headers.get('vary') === 'Accept-Encoding' && !(await unchanged.text()), '304 sin cuerpo conserva Vary');
  const compressedHead = await fetch(base + '/', { method: 'HEAD', headers: { 'Accept-Encoding': 'gzip' } });
  ok(compressedHead.headers.get('content-length') === gz.headers.get('content-length'), 'HEAD aprovecha el tamaño comprimido ya disponible');
  const man = await fetch(base + '/manifest.webmanifest');
  ok(man.status === 200 && /manifest\+json/.test(man.headers.get('content-type')) && (await man.json()).short_name === 'JaqueChess', 'manifiesto de la app');
  const sw = await fetch(base + '/sw.js');
  ok(sw.status === 200 && sw.headers.get('cache-control') === 'no-cache' && !(await sw.text()).includes('__VERSION__'), 'service worker versionado y revalidable');
  ok((await fetch(base + '/iconos/icono-512.png')).headers.get('content-type') === 'image/png', 'iconos de la app');
  ok((await fetch(base + '/', { method: 'POST' })).status === 405, 'rechaza POST en archivos');
  // Versión en inglés: /en redirige a /en/ (las rutas relativas dependen de la barra final).
  if (fs.existsSync(path.join(ROOT, 'en', 'index.html'))) {
    const moved = await fetch(base + '/en?x=1', { redirect: 'manual' });
    ok(moved.status === 301 && moved.headers.get('location') === '/en/?x=1', '/en redirige a /en/ conservando la consulta');
    const en = await fetch(base + '/en/');
    ok(en.status === 200 && /<html lang="en"/.test(await en.text()), 'sirve la página en inglés');
    const manEn = await fetch(base + '/en/manifest.webmanifest');
    ok(manEn.status === 200 && (await manEn.json()).lang === 'en', 'manifiesto en inglés');
  }

  const a = client('Ana'), b = client('Beto');
  await a.open; await b.open;
  // JPEG de 192 × 192 con segmento de color ICC, como el que genera el lienzo de Chrome.
  const thumb = require('node:zlib').inflateSync(Buffer.from('eJz7f+P/AwYBLzdPNwZGRgYGRiBk+P+IQdrT2Tk+IMjfzdPHFShRklpcElCUn5aZk/r/NoMzAwcbGzsbKwc7OzsnJwcXjwgvDzc3j6SQML+IrJS8nKyUjIyCip66gpKOsoyMhrmmjoGhiYmJvLqlrYWRjZ6xiRHIEEZOTk4ebh4JXl4JI0UZRSOSwf8DDIIcDAcYDjAzKjEwCTIyCzL+P8IgCvYHCmAFCosIoIsyAEXFGBnRVbOygVQLYqq+xcDDzAi0h1mQwZ5hErPJLnQVwwPw/78JAMFSNgk=', 'base64'));
  const photo = 'data:image/jpeg;base64,' + thumb.toString('base64');
  a.send({ t: 'hello', token: a.token, name: 'Ana', country: 'México', av: 4, col: 3, photo });
  b.send({ t: 'hello', token: b.token, name: 'Beto', country: 'Chile', av: 60, col: 'azul', photo: 'data:image/jpeg;base64,/9j/AAAA' });
  const wa = await a.next('welcome'); await b.next('welcome');
  ok(wa.name === 'Ana', 'bienvenida');
  ok(!Object.keys(wa.ratings).length, 'crear el jugador no asigna Elo');
  const avatarURL = base + '/api/avatar/' + wa.id + '/' + wa.pic + '.jpg';
  const image = await fetch(avatarURL);
  ok(image.headers.get('content-type') === 'image/jpeg' && Buffer.from(await image.arrayBuffer()).equals(thumb), 'sirve el recorte JPEG del perfil');
  a.send({ t: 'hello', token: a.token, photo: photo + 'A'.repeat(32768) });
  ok((await a.next('welcome')).pic === wa.pic, 'una foto demasiado grande no reemplaza la actual');

  // 1. Quick pairing in the same pool, server-side validation, checkmate and rating change.
  a.send({ t: 'seek', tc: '3+2', variant: 'standard', rated: true });
  await a.next('seeking');
  b.send({ t: 'seek', tc: '5+0', variant: 'standard', rated: true });
  await b.next('seeking');
  await wait(400);
  ok(!a.inbox.some(m => m.t === 'start'), 'no empareja ritmos distintos');
  b.send({ t: 'seek', tc: '3+2', variant: 'standard', rated: true });
  await a.next('start'); await b.next('start');
  ok(a.game.id === b.game.id && a.game.color !== b.game.color, 'emparejados en la misma partida con colores distintos');
  ok([a.game.white, a.game.black].every(p => p.n === 0 && p.rating === null), 'ambos empiezan sin Elo hasta terminar la primera partida');
  const rival = b.game.color === 'w' ? b.game.black : b.game.white;
  const invalidAvatar = a.game.color === 'w' ? a.game.black : a.game.white;
  ok(rival.av === 4 && rival.col === 3, 'el contrincante recibe la pieza y el color');
  ok(rival.pic === wa.pic && !rival.photo, 'la partida solo envía la referencia a la foto');
  ok(invalidAvatar.av === undefined && invalidAvatar.col === undefined && !invalidAvatar.pic, 'se ignoran opciones de avatar no válidas');
  let [W, B] = pairOf(a, b);
  B.send({ t: 'move', id: B.game.id, uci: 'e7e5', ply: 0 });
  ok((await B.next('resync')).game.moves.length === 0, 'rechaza jugar fuera de turno');
  W.send({ t: 'move', id: W.game.id, uci: 'e2e5', ply: 0 });
  ok((await W.next('resync')).msg, 'rechaza una jugada ilegal');
  await play(W, B, ['f2f3', 'e7e5', 'g2g4']);
  B.send({ t: 'move', id: B.game.id, uci: 'd8h4', ply: 3 });
  const endW = await W.next('end'), endB = await B.next('end');
  ok(endW.over.reason === 'mate' && endW.over.winner === -1 && endB.over.result === '0-1', 'mate del loco termina 0-1');
  ok(endW.over.ratings && endW.over.ratings.b.diff > 0 && endW.over.ratings.w.diff < 0, 'el Elo cambia: ' + JSON.stringify(endW.over.ratings));

  // 2. Rematch swaps colours.
  W.send({ t: 'rematch', id: W.game.id, action: 'offer' });
  await B.next('rematchOffer');
  B.send({ t: 'rematch', id: B.game.id, action: 'offer' });
  await a.next('start'); await b.next('start');
  const [W2, B2] = pairOf(a, b);
  ok(W2 === B && B2 === W, 'la revancha cambia los colores');
  ok(W2.game.white.n === 1 && W2.game.white.rating === endW.over.ratings.b.after && W2.game.black.rating === endW.over.ratings.w.after, 'la revancha muestra los dos primeros Elo');

  // 3. Draw offer and agreement.
  await play(W2, B2, ['e2e4', 'e7e5']);
  W2.send({ t: 'draw', id: W2.game.id, action: 'offer' });
  await B2.next('drawOffer');
  B2.send({ t: 'draw', id: B2.game.id, action: 'accept' });
  ok((await W2.next('end')).over.reason === 'agreement', 'tablas de mutuo acuerdo');
  await B2.next('end');
  a.send({ t: 'hello', token: a.token, photo: '' });
  ok(!(await a.next('welcome')).pic && (await fetch(avatarURL)).status === 404, 'al quitar la foto deja de estar disponible');

  // 4. Clocks: with a shortened 1+0 clock, the side to move loses on time.
  a.send({ t: 'seek', tc: '1+0', variant: 'standard', rated: false });
  b.send({ t: 'seek', tc: '1+0', variant: 'standard', rated: false });
  await a.next('start'); await b.next('start');
  [W, B] = pairOf(a, b);
  ok(W.game.white.rating === null && W.game.black.rating === null, 'el Elo de relámpago no se usa al jugar bala');
  await play(W, B, ['e2e4', 'e7e5', 'g1f3']);
  const flag = await W.next('end', () => true, 5000);
  ok(flag.over.reason === 'time' && flag.over.winner === 1, 'pierde por tiempo quien no mueve: ' + JSON.stringify(flag.over));
  await B.next('end');

  // 5. First move not played in time aborts the game.
  a.send({ t: 'seek', tc: '3+0', variant: 'atomic', rated: true });
  b.send({ t: 'seek', tc: '3+0', variant: 'atomic', rated: true });
  await a.next('start'); await b.next('start');
  ok(a.game.variant === 'atomic', 'emparejado en atómico');
  const ab = await a.next('end', () => true, 4000); await b.next('end');
  ok(ab.over.reason === 'aborted' && !ab.over.ratings, 'se anula si nadie mueve');
  a.send({ t: 'hello', token: a.token });
  ok(Object.keys((await a.next('welcome')).ratings).join() === 'standard:blitz', 'las amistosas y las anuladas no asignan Elo');

  // 6. Private challenge with a code, variant rules checked by the server, reconnection and claiming the win.
  a.send({ t: 'challenge', tc: '10+0', variant: 'standard' });
  const cancelled = await a.next('invite');
  a.send({ t: 'cancel' });
  await a.next('cancelled');
  b.send({ t: 'accept', code: cancelled.code });
  ok((await b.next('error')).code === 'invite', 'el enlace cancelado ya no abre una partida');
  a.send({ t: 'challenge', tc: '10+0', variant: 'crazyhouse', color: 'w' });
  const inv = await a.next('invite');
  b.send({ t: 'accept', code: inv.code });
  await a.next('start'); await b.next('start');
  ok(a.game.color === 'w' && a.game.variant === 'crazyhouse', 'reto privado con color elegido');
  await play(a, b, ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
  a.send({ t: 'move', id: a.game.id, uci: 'P@e6', ply: 4 });
  ok((await b.next('move', m => m.ply === 5)).san === 'P@e6', 'el servidor acepta soltar piezas en crazyhouse');
  await a.next('move', m => m.ply === 5);
  const gid = a.game.id;
  b.ws.close();
  await a.next('oppGone');
  const b2 = client('Beto'); b2.token = b.token; await b2.open;
  b2.send({ t: 'hello', token: b.token, name: 'Beto' });
  const back = await b2.next('game');
  ok(back.game.id === gid && back.game.moves.length === 5, 'al volver recupera la partida en curso');
  await a.next('oppBack');
  b2.ws.close();
  await a.next('oppGone');
  await wait(900);
  a.send({ t: 'state' });
  const synced = await a.next('resync');
  ok(synced.game.oppGone && synced.game.claimMs === 0, 'sincronizar no reinicia el plazo para reclamar');
  a.send({ t: 'claim', id: gid });
  ok((await a.next('end')).over.reason === 'abandon', 'reclamar la victoria si el rival abandona');
  const b3 = client('Beto'); await b3.open;
  b3.send({ t: 'hello', token: b.token, name: 'Beto' });
  const final = (await b3.next('game')).game;
  ok(final.id === gid && final.moves.length === 5 && final.over.reason === 'abandon' && !final.clock.running, 'recupera el resultado tras desconectarse antes del final');
  b3.ws.close();

  // 7. Ratings are saved to disk.
  await wait(1200);
  const db = JSON.parse(fs.readFileSync(path.join(DATA, 'jugadores.json'), 'utf8'));
  ok(Object.values(db.players).some(p => p.name === 'Ana' && p.ratings['standard:blitz']), 'el Elo se guarda por variante y ritmo');
  ok(!JSON.stringify(db).includes(a.token), 'no guarda los identificadores en claro');
  ok(fs.readFileSync(path.join(DATA, 'partidas.jsonl'), 'utf8').trim().split('\n').length >= 3, 'registra las partidas');

  console.log(checks + ' comprobaciones');
  console.log(fails ? fails + ' FALLOS' : 'ALL OK');
  srv.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message); srv.kill(); process.exit(1); });
