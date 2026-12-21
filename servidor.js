#!/usr/bin/env node
// JaqueChess: servidor de la página y del juego en línea. Sin dependencias: solo Node.js 18 o más reciente.
//   node servidor.js            (puerto 8080)
//   PORT=3000 node servidor.js
// Sirve index.html y los archivos de la carpeta, y en /ws empareja jugadores y arbitra sus partidas:
// el servidor valida cada jugada con el motor, lleva los relojes y guarda el Elo en datos/jugadores.json.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { pipeline } = require('stream');
const gzipBuffer = require('util').promisify(zlib.gzip);

const ROOT = __dirname;
const PORT = +process.env.PORT || +process.argv[2] || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA = process.env.CASILLA_DATOS || path.join(ROOT, 'datos');

// ---------------------------------------------------------------- engine
const engineFile = [path.join(ROOT, 'codigo-fuente', 'engine.js'), path.join(ROOT, 'motor.js')].find(f => fs.existsSync(f));
if (!engineFile) { console.error('No encuentro el motor (codigo-fuente/engine.js).'); process.exit(1); }
const createEngine = new Function(fs.readFileSync(engineFile, 'utf8') + '\nreturn createEngine;')();
const E = createEngine();
const VARIANTS = E.variants;

// ------------------------------------------------------------ constants
const TCS = { '1+0': [60, 0], '2+1': [120, 1], '3+0': [180, 0], '3+2': [180, 2], '5+0': [300, 0], '5+3': [300, 3], '10+0': [600, 0], '10+5': [600, 5], '15+10': [900, 10], '30+0': [1800, 0], '30+20': [1800, 20] };
const category = tc => { const [b, i] = TCS[tc], d = b + 40 * i; return d < 180 ? 'bala' : d < 480 ? 'blitz' : d < 1500 ? 'rapida' : 'clasica'; };
const FIRST_MOVE_MS = +process.env.CASILLA_PRIMERA_MS || 30000, GONE_CLAIM_MS = +process.env.CASILLA_ABANDONO_MS || 30000, START_RATING = 1500;
// Only for automated tests: shortens every clock.
const SCALE = +process.env.CASILLA_ESCALA_RELOJ || 1;

// ------------------------------------------------------------ storage
fs.mkdirSync(DATA, { recursive: true });
const PLAYERS_FILE = path.join(DATA, 'jugadores.json'), GAMES_FILE = path.join(DATA, 'partidas.jsonl');
let DB = { players: {}, tokens: {} };
try { DB = JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8')); DB.players = DB.players || {}; DB.tokens = DB.tokens || {}; } catch (e) {}
let saveTimer = null;
function saveDB() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const tmp = PLAYERS_FILE + '.tmp';
    fs.writeFile(tmp, JSON.stringify(DB), err => { if (!err) fs.rename(tmp, PLAYERS_FILE, () => {}); });
  }, 800);
}
const hashToken = t => crypto.createHash('sha256').update('casilla:' + t).digest('hex');
const cleanName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) || 'Invitado';
const cleanCountry = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
const ratingKey = (variant, tc) => variant + ':' + category(tc);
function ratingOf(p, key) { return (p.ratings[key] || { r: START_RATING, n: 0 }); }
function publicRatings(p) { const out = {}; for (const [k, v] of Object.entries(p.ratings)) out[k] = { r: v.r, n: v.n, w: v.w || 0, l: v.l || 0, d: v.d || 0 }; return out; }

// ------------------------------------------------------------- websocket
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
class Conn {
  constructor(socket) {
    this.socket = socket; this.buf = Buffer.alloc(0); this.frags = []; this.alive = true; this.player = null;
    this.rtt = 120; this.msgs = 0; this.window = Date.now();
    socket.on('data', d => this.onData(d));
    socket.on('close', () => this.onClose());
    socket.on('error', () => this.onClose());
  }
  onData(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1], op = b0 & 15, fin = b0 & 128, masked = b1 & 128;
      let len = b1 & 127, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) return this.close();
      const need = off + (masked ? 4 : 0) + len;
      if (this.buf.length < need) return;
      let payload = this.buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) { const mk = this.buf.subarray(off, off + 4); payload = Buffer.from(payload); for (let i = 0; i < payload.length; i++) payload[i] ^= mk[i & 3]; }
      this.buf = this.buf.subarray(need);
      if (op === 8) return this.close();
      if (op === 9) { this.frame(10, payload); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        // Un mensaje troceado tampoco puede pasar de 64 KB en total: si no, se podría llenar la memoria.
        this.fragBytes = (this.fragBytes || 0) + payload.length;
        if (this.fragBytes > 65536) return this.close();
        this.frags.push(payload);
        if (fin) { const text = Buffer.concat(this.frags).toString('utf8'); this.frags = []; this.fragBytes = 0; this.onText(text); }
      }
    }
  }
  onText(text) {
    const t = Date.now();
    if (t - this.window > 1000) { this.window = t; this.msgs = 0; }
    if (++this.msgs > 30) return;
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    if (msg && typeof msg.t === 'string') handle(this, msg);
  }
  frame(op, payload) {
    if (!this.alive) return;
    const len = payload.length;
    const head = len < 126 ? Buffer.from([128 | op, len]) : len < 65536 ? Buffer.from([128 | op, 126, len >> 8, len & 255]) : null;
    if (!head) return;
    try { this.socket.write(Buffer.concat([head, payload])); } catch (e) {}
  }
  send(obj) { this.frame(1, Buffer.from(JSON.stringify(obj))); }
  close() { if (!this.alive) return; this.frame(8, Buffer.alloc(0)); this.alive = false; try { this.socket.end(); } catch (e) {} this.onClose(); }
  onClose() {
    if (this.closed) return;
    this.closed = true; this.alive = false;
    CONNS.delete(this);
    const p = this.player;
    if (p && p.conn === this) { p.conn = null; leaveQueue(p); const g = activeGame(p); if (g) playerGone(g, p); }
  }
}
const CONNS = new Set();

// ---------------------------------------------------------------- players
const ONLINE = new Map(); // id -> session { id, name, country, conn, game }
function sessionFor(id) {
  let s = ONLINE.get(id);
  if (!s) { s = { id, conn: null, game: null, seek: null }; ONLINE.set(id, s); }
  return s;
}
const activeGame = s => (s.game && !s.game.over ? s.game : null);

// Las partidas y la tabla sólo llevan una referencia corta a la miniatura.
// El cliente genera JPEG cuadrados de 192 px, sin el archivo ni el nombre originales.
const avatarFile = id => path.join(DATA, id + '.jpg');
function validThumb(buf) {
  if (buf.length < 100 || buf.readUInt16BE(0) !== 0xffd8 || buf.readUInt16BE(buf.length - 2) !== 0xffd9) return false;
  let frame = false;
  for (let i = 2; i + 4 < buf.length && buf[i] === 0xff;) {
    const tag = buf[i + 1], size = buf.readUInt16BE(i + 2);
    if (size < 2 || i + size + 2 >= buf.length) return false;
    if (tag === 0xc0 || tag === 0xc2) {
      if (frame || size !== 17 || buf[i + 4] !== 8 || buf.readUInt16BE(i + 5) !== 192 || buf.readUInt16BE(i + 7) !== 192 || buf[i + 9] !== 3) return false;
      frame = true;
    } else if (tag === 0xda) return frame && size >= 8;
    // Algunos navegadores añaden el perfil de color ICC al exportar el lienzo.
    else if (!(tag >= 0xe0 && tag <= 0xef) && ![0xdb, 0xc4, 0xdd].includes(tag)) return false;
    i += 2 + size;
  }
  return false;
}
function updatePhoto(rec, value) {
  if (typeof value !== 'string' || value.length > 32768) return;
  if (!value) {
    if (rec.pic) { delete rec.pic; fs.rmSync(avatarFile(rec.id), { force: true }); }
    return;
  }
  if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)) return;
  const buf = Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
  if (!validThumb(buf)) return;
  const pic = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
  if (rec.pic === pic && fs.existsSync(avatarFile(rec.id))) return;
  fs.writeFileSync(avatarFile(rec.id), buf);
  rec.pic = pic;
}
function hello(conn, msg) {
  let token = typeof msg.token === 'string' && /^[A-Za-z0-9_-]{16,80}$/.test(msg.token) ? msg.token : null;
  if (!token) return conn.send({ t: 'error', code: 'token', msg: 'Falta el identificador del jugador.' });
  const th = hashToken(token);
  let id = DB.tokens[th];
  if (!id || !DB.players[id]) {
    id = 'j' + crypto.randomBytes(6).toString('hex');
    DB.tokens[th] = id;
    DB.players[id] = { id, name: cleanName(msg.name), country: cleanCountry(msg.country), created: Date.now(), ratings: {} };
  }
  const rec = DB.players[id];
  if (msg.name) rec.name = cleanName(msg.name);
  if (msg.country !== undefined) rec.country = cleanCountry(msg.country);
  if (Number.isInteger(msg.av) && msg.av >= 0 && msg.av <= 6) rec.av = msg.av;
  if (Number.isInteger(msg.col) && msg.col >= 0 && msg.col < 6) rec.col = msg.col;
  try { updatePhoto(rec, msg.photo); } catch (e) { console.error('Error al guardar la foto:', e.message); }
  rec.last = Date.now();
  saveDB();
  const s = sessionFor(id);
  if (s.conn && s.conn !== conn) { s.conn.send({ t: 'error', code: 'replaced', msg: 'Abriste JaqueChess en otra pestaña o dispositivo.' }); s.conn.player = null; s.conn.close(); }
  s.conn = conn; conn.player = s;
  conn.send({ t: 'welcome', id, name: rec.name, country: rec.country, av: rec.av, col: rec.col, pic: rec.pic, ratings: publicRatings(rec), now: Date.now() });
  const g = activeGame(s);
  if (g) { playerBack(g, s); conn.send({ t: 'game', game: gameView(g, s.id) }); }
  else if (s.game && s.game.over && Date.now() - s.game.over.at < 120000) conn.send({ t: 'game', game: gameView(s.game, s.id) });
  sendLobby(conn);
}

// ------------------------------------------------------------- matchmaking
const QUEUE = new Map(); // player id -> seek
function leaveQueue(s) { if (QUEUE.delete(s.id)) { s.seek = null; } }
function seek(conn, msg) {
  const s = conn.player;
  if (!s) return;
  if (activeGame(s)) return conn.send({ t: 'error', code: 'busy', msg: 'Ya tienes una partida en curso.' });
  revokeInvites(s);
  const variant = VARIANTS.includes(msg.variant) ? msg.variant : 'standard', tc = TCS[msg.tc] ? msg.tc : '5+0', rated = msg.rated !== false;
  const rec = DB.players[s.id], key = ratingKey(variant, tc);
  s.seek = { id: s.id, variant, tc, rated, key, rating: ratingOf(rec, key).r, since: Date.now() };
  QUEUE.set(s.id, s.seek);
  conn.send({ t: 'seeking', variant, tc, rated, rating: s.seek.rating, since: s.seek.since });
  pairUp();
}
// The accepted rating gap widens the longer a player waits.
const range = wait => Math.min(1200, 100 + 50 * Math.floor(wait / 3000));
function pairUp() {
  const now = Date.now(), list = [...QUEUE.values()].sort((a, b) => a.since - b.since), used = new Set();
  for (const a of list) {
    if (used.has(a.id)) continue;
    let best = null, gap = Infinity;
    for (const b of list) {
      if (b.id === a.id || used.has(b.id) || b.variant !== a.variant || b.tc !== a.tc || b.rated !== a.rated) continue;
      const d = Math.abs(a.rating - b.rating);
      if (d <= range(now - a.since) && d <= range(now - b.since) && d < gap) { gap = d; best = b; }
    }
    if (!best) continue;
    used.add(a.id); used.add(best.id);
    const sa = ONLINE.get(a.id), sb = ONLINE.get(best.id);
    leaveQueue(sa); leaveQueue(sb);
    if (!sa.conn || !sb.conn) continue;
    const whiteFirst = Math.random() < 0.5;
    startGame({ variant: a.variant, tc: a.tc, rated: a.rated, white: whiteFirst ? sa : sb, black: whiteFirst ? sb : sa });
  }
}
setInterval(pairUp, 1000);

// Private games: a code that a friend can open.
const INVITES = new Map();
function revokeInvites(s) {
  for (const [code, inv] of INVITES) if (inv.from === s.id) INVITES.delete(code);
}
function challenge(conn, msg) {
  const s = conn.player;
  if (!s || activeGame(s)) return;
  leaveQueue(s);
  revokeInvites(s);
  const code = crypto.randomBytes(4).toString('hex');
  INVITES.set(code, { code, from: s.id, variant: VARIANTS.includes(msg.variant) ? msg.variant : 'standard', tc: TCS[msg.tc] ? msg.tc : '5+0', rated: false, color: ['w', 'b'].includes(msg.color) ? msg.color : 'r', at: Date.now() });
  conn.send({ t: 'invite', code, variant: INVITES.get(code).variant, tc: INVITES.get(code).tc });
}
function acceptInvite(conn, msg) {
  const s = conn.player, inv = INVITES.get(String(msg.code || '').toLowerCase());
  if (!s) return;
  if (!inv) return conn.send({ t: 'error', code: 'invite', msg: 'Ese reto ya no existe. Pide a tu amigo que cree otro.' });
  if (inv.from === s.id) return conn.send({ t: 'error', code: 'invite', msg: 'Ese reto es tuyo: comparte el enlace con otra persona.' });
  const host = ONLINE.get(inv.from);
  if (!host || !host.conn) return conn.send({ t: 'error', code: 'invite', msg: 'Quien te retó ya no está conectado.' });
  if (activeGame(host) || activeGame(s)) return conn.send({ t: 'error', code: 'busy', msg: 'Uno de los dos ya está jugando otra partida.' });
  INVITES.delete(inv.code);
  leaveQueue(s); leaveQueue(host);
  const hostWhite = inv.color === 'w' || (inv.color === 'r' && Math.random() < 0.5);
  startGame({ variant: inv.variant, tc: inv.tc, rated: false, white: hostWhite ? host : s, black: hostWhite ? s : host });
}
setInterval(() => { const t = Date.now(); for (const [c, inv] of INVITES) if (t - inv.at > 3600000) INVITES.delete(c); }, 60000);

// ------------------------------------------------------------------ games
const GAMES = new Map();
function playerInfo(s, key) { const rec = DB.players[s.id], r = ratingOf(rec, key); return { id: s.id, name: rec.name, country: rec.country, av: rec.av, col: rec.col, pic: rec.pic, rating: r.r, provisional: r.n < 12 }; }
function startGame({ variant, tc, rated, white, black, fen0 }) {
  for (const s of [white, black]) { leaveQueue(s); revokeInvites(s); }
  const id = 'p' + crypto.randomBytes(5).toString('hex'), key = ratingKey(variant, tc), base = TCS[tc][0] * SCALE, inc = TCS[tc][1] * SCALE;
  const g = {
    id, variant, tc, rated, key, fen0: fen0 || E.startFen(variant), moves: [], sans: [],
    players: { w: playerInfo(white, key), b: playerInfo(black, key) }, sess: { w: white, b: black },
    clock: { w: base * 1000, b: base * 1000, inc: inc * 1000 }, turnAt: Date.now(), drawOffer: null, rematch: null,
    gone: { w: 0, b: 0 }, over: null, timer: null, created: Date.now()
  };
  GAMES.set(id, g);
  white.game = g; black.game = g;
  arm(g);
  for (const c of ['w', 'b']) { const s = g.sess[c]; if (s.conn) s.conn.send({ t: 'start', game: gameView(g, s.id) }); }
  broadcastLobby();
  return g;
}
const turnOf = g => (g.moves.length % 2 === 0) === (g.fen0.split(' ')[1] !== 'b') ? 'w' : 'b';
const running = g => g.moves.length >= 2;
function remaining(g, c, now = Date.now()) { return running(g) && turnOf(g) === c && !g.over ? g.clock[c] - (now - g.turnAt) : g.clock[c]; }
function gameView(g, viewer) {
  const color = g.players.w.id === viewer ? 'w' : g.players.b.id === viewer ? 'b' : null, now = Date.now();
  const goneAt = color && g.gone[color === 'w' ? 'b' : 'w'];
  return {
    id: g.id, variant: g.variant, tc: g.tc, rated: g.rated, fen0: g.fen0, moves: g.moves.slice(), color,
    white: g.players.w, black: g.players.b,
    clock: { w: Math.max(0, remaining(g, 'w', now)), b: Math.max(0, remaining(g, 'b', now)), inc: g.clock.inc, running: running(g) && !g.over, turn: turnOf(g) },
    firstMoveMs: !running(g) && !g.over ? Math.max(0, FIRST_MOVE_MS - (now - g.turnAt)) : 0,
    drawOffer: g.drawOffer, over: g.over, oppGone: !!goneAt,
    claimMs: goneAt ? Math.max(0, goneAt + GONE_CLAIM_MS - now) : 0, now
  };
}
function send(g, obj) { for (const c of ['w', 'b']) { const s = g.sess[c]; if (s.conn && s.game === g) s.conn.send(obj); } }
function arm(g) {
  clearTimeout(g.timer);
  if (g.over) return;
  const c = turnOf(g);
  if (!running(g)) g.timer = setTimeout(() => finish(g, { reason: 'aborted', winner: 0, by: c }), Math.max(0, FIRST_MOVE_MS - (Date.now() - g.turnAt)) + 20);
  else g.timer = setTimeout(() => checkFlag(g), Math.max(0, remaining(g, c)) + 30);
}
function replay(g) {
  E.load(g.fen0, g.variant);
  for (const u of g.moves) { const m = E.legal().find(x => E.uci(x) === u); if (!m) throw new Error('replay'); E.make(m); }
}
// Lichess rule: if the side that still has time cannot possibly mate, a flag is a draw.
function canMate(g, c) {
  if (g.variant !== 'standard' && g.variant !== 'chess960') return true;
  replay(g);
  const want = c === 'w' ? 1 : -1;
  let minors = 0, other = 0;
  for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = E.piece(sq) * want; if (p === 2 || p === 3) minors++; else if (p === 1 || p === 4 || p === 5) other++; }
  return other > 0 || minors > 1;
}
function checkFlag(g) {
  if (g.over) return;
  const c = turnOf(g);
  if (remaining(g, c) > 0) return arm(g);
  g.clock[c] = 0;
  const o = c === 'w' ? 'b' : 'w';
  finish(g, canMate(g, o) ? { reason: 'time', winner: o === 'w' ? 1 : -1 } : { reason: 'time', winner: 0 });
}
function move(conn, msg) {
  const s = conn.player, g = s && GAMES.get(msg.id);
  if (!g || g.over) return conn.send({ t: 'error', code: 'gone', msg: 'Esa partida ya terminó.' });
  const c = g.sess.w === s ? 'w' : g.sess.b === s ? 'b' : null;
  if (!c) return;
  if (turnOf(g) !== c || msg.ply !== g.moves.length) return conn.send({ t: 'resync', game: gameView(g, s.id) });
  const now = Date.now();
  let san, st;
  try {
    replay(g);
    const m = E.legal().find(x => E.uci(x) === msg.uci);
    if (!m) return conn.send({ t: 'resync', game: gameView(g, s.id), msg: 'Jugada no válida.' });
    san = E.san(m); E.make(m); st = E.status();
  } catch (e) { return conn.send({ t: 'resync', game: gameView(g, s.id) }); }
  if (running(g)) {
    // A little of the network delay is not charged to the player (lag compensation).
    const spent = Math.max(0, now - g.turnAt - Math.min(300, conn.rtt / 2 + 30));
    if (g.clock[c] - spent <= 0) { g.clock[c] = 0; return checkFlag(g); }
    g.clock[c] = g.clock[c] - spent + g.clock.inc;
  }
  g.moves.push(msg.uci); g.sans.push(san); g.turnAt = now;
  if (g.drawOffer && g.drawOffer !== c) g.drawOffer = null;
  send(g, { t: 'move', id: g.id, uci: msg.uci, san, ply: g.moves.length, clock: { w: g.clock.w, b: g.clock.b, running: running(g) }, firstMoveMs: running(g) ? 0 : FIRST_MOVE_MS });
  if (st.over) return finish(g, { reason: st.reason, winner: st.winner || 0 });
  arm(g);
}
function finish(g, res) {
  if (g.over) return;
  clearTimeout(g.timer);
  const winner = res.winner || 0, result = winner > 0 ? '1-0' : winner < 0 ? '0-1' : '1/2-1/2';
  g.over = { reason: res.reason, winner, result, at: Date.now() };
  let ratings = null;
  if (g.rated && res.reason !== 'aborted') {
    const pw = DB.players[g.players.w.id], pb = DB.players[g.players.b.id];
    const rw = Object.assign({ r: START_RATING, n: 0, w: 0, l: 0, d: 0 }, pw.ratings[g.key]), rb = Object.assign({ r: START_RATING, n: 0, w: 0, l: 0, d: 0 }, pb.ratings[g.key]);
    const ew = 1 / (1 + Math.pow(10, (rb.r - rw.r) / 400)), sw = winner > 0 ? 1 : winner < 0 ? 0 : 0.5;
    const kw = rw.n < 20 ? 40 : 20, kb = rb.n < 20 ? 40 : 20;
    const dw = Math.round(kw * (sw - ew)), db = Math.round(kb * ((1 - sw) - (1 - ew)));
    ratings = { w: { before: rw.r, after: rw.r + dw, diff: dw }, b: { before: rb.r, after: rb.r + db, diff: db } };
    rw.r += dw; rb.r += db; rw.n++; rb.n++;
    if (winner > 0) { rw.w++; rb.l++; } else if (winner < 0) { rw.l++; rb.w++; } else { rw.d++; rb.d++; }
    pw.ratings[g.key] = rw; pb.ratings[g.key] = rb;
    saveDB();
  }
  g.over.ratings = ratings;
  if (res.reason !== 'aborted') {
    const line = { id: g.id, date: new Date(g.created).toISOString(), variant: g.variant, tc: g.tc, rated: g.rated, fen0: g.fen0, white: g.players.w.name, black: g.players.b.name, whiteId: g.players.w.id, blackId: g.players.b.id, result, reason: res.reason, moves: g.moves.join(' '), ratings };
    fs.appendFile(GAMES_FILE, JSON.stringify(line) + '\n', () => {});
  }
  send(g, { t: 'end', id: g.id, over: g.over, clock: { w: Math.max(0, g.clock.w), b: Math.max(0, g.clock.b), running: false } });
  for (const c of ['w', 'b']) { const s = g.sess[c]; if (s.conn) s.conn.send({ t: 'welcomeRatings', ratings: publicRatings(DB.players[s.id]) }); }
  setTimeout(() => { if (GAMES.get(g.id) === g) GAMES.delete(g.id); }, 10 * 60000);
  broadcastLobby();
}
function colorOf(g, s) { return g.sess.w === s ? 'w' : g.sess.b === s ? 'b' : null; }
function action(conn, msg) {
  const s = conn.player, g = s && GAMES.get(msg.id);
  if (!g) return;
  const c = colorOf(g, s), o = c === 'w' ? 'b' : 'w', oc = g.sess[o] && g.sess[o].conn;
  if (!c) return;
  if (msg.t === 'resign' && !g.over) return finish(g, { reason: 'resign', winner: c === 'w' ? -1 : 1 });
  if (msg.t === 'abort' && !g.over && g.moves.length < 2) return finish(g, { reason: 'aborted', winner: 0, by: c });
  if (msg.t === 'draw' && !g.over) {
    if (msg.action === 'offer') {
      if (g.drawOffer === o) return finish(g, { reason: 'agreement', winner: 0 });
      g.drawOffer = c; if (oc) oc.send({ t: 'drawOffer', id: g.id });
    } else if (msg.action === 'accept' && g.drawOffer === o) return finish(g, { reason: 'agreement', winner: 0 });
    else if (msg.action === 'decline' && g.drawOffer === o) { g.drawOffer = null; if (oc) oc.send({ t: 'drawDeclined', id: g.id }); }
    return;
  }
  if (msg.t === 'claim' && !g.over && g.gone[o] && Date.now() - g.gone[o] >= GONE_CLAIM_MS) return finish(g, { reason: 'abandon', winner: msg.draw ? 0 : c === 'w' ? 1 : -1 });
  if (msg.t === 'rematch' && g.over) {
    if (msg.action === 'decline') { g.rematch = null; if (oc) oc.send({ t: 'rematchDeclined', id: g.id }); return; }
    if (g.rematch === o) {
      if (!g.sess.w.conn || !g.sess.b.conn || activeGame(g.sess.w) || activeGame(g.sess.b)) return conn.send({ t: 'error', code: 'rematch', msg: 'Tu rival ya no está disponible.' });
      g.rematch = 'done';
      return startGame({ variant: g.variant, tc: g.tc, rated: g.rated, white: g.sess.b, black: g.sess.w, fen0: g.variant === 'chess960' ? undefined : g.fen0 });
    }
    if (g.rematch !== 'done') { g.rematch = c; if (oc) oc.send({ t: 'rematchOffer', id: g.id }); }
  }
}
function playerGone(g, s) {
  const c = colorOf(g, s);
  if (!c || g.over) return;
  g.gone[c] = Date.now();
  const o = g.sess[c === 'w' ? 'b' : 'w'];
  if (o.conn) o.conn.send({ t: 'oppGone', id: g.id, claimMs: GONE_CLAIM_MS });
}
function playerBack(g, s) {
  const c = colorOf(g, s);
  if (!c || !g.gone[c]) return;
  g.gone[c] = 0;
  const o = g.sess[c === 'w' ? 'b' : 'w'];
  if (o.conn) o.conn.send({ t: 'oppBack', id: g.id });
}

// ------------------------------------------------------------------ lobby
function lobby() {
  const pools = {};
  for (const q of QUEUE.values()) { const k = q.variant + '|' + q.tc + '|' + (q.rated ? 'r' : 'c'); pools[k] = (pools[k] || 0) + 1; }
  let games = 0;
  for (const g of GAMES.values()) if (!g.over) games++;
  let players = 0;
  for (const s of ONLINE.values()) if (s.conn) players++;
  return { t: 'lobby', players, games, pools };
}
function sendLobby(conn) { conn.send(lobby()); }
let lobbyTimer = null;
function broadcastLobby() {
  if (lobbyTimer) return;
  lobbyTimer = setTimeout(() => { lobbyTimer = null; const l = lobby(); for (const c of CONNS) if (c.player) c.send(l); }, 300);
}
setInterval(broadcastLobby, 5000);
function top(conn, msg) {
  const key = typeof msg.key === 'string' ? msg.key : 'standard:blitz';
  const list = Object.values(DB.players).filter(p => p.ratings[key] && p.ratings[key].n > 0)
    .sort((a, b) => b.ratings[key].r - a.ratings[key].r).slice(0, 25)
    .map(p => ({ id: p.id, name: p.name, country: p.country, av: p.av, col: p.col, pic: p.pic, rating: p.ratings[key].r, games: p.ratings[key].n }));
  conn.send({ t: 'top', key, list });
}

function handle(conn, msg) {
  if (msg.t === 'hello') return hello(conn, msg);
  if (msg.t === 'ping') return conn.send({ t: 'pong', at: msg.at, now: Date.now() });
  if (msg.t === 'rtt' && typeof msg.ms === 'number') { conn.rtt = Math.max(0, Math.min(2000, msg.ms)); return; }
  if (!conn.player) return conn.send({ t: 'error', code: 'hello', msg: 'Primero identifícate.' });
  switch (msg.t) {
    case 'seek': return seek(conn, msg);
    case 'cancel': leaveQueue(conn.player); revokeInvites(conn.player); return conn.send({ t: 'cancelled' });
    case 'challenge': return challenge(conn, msg);
    case 'accept': return acceptInvite(conn, msg);
    case 'move': return move(conn, msg);
    case 'resign': case 'abort': case 'draw': case 'claim': case 'rematch': return action(conn, msg);
    case 'top': return top(conn, msg);
    case 'state': { const g = activeGame(conn.player) || conn.player.game; if (g) conn.send({ t: g.over ? 'game' : 'resync', game: gameView(g, conn.player.id) }); return; }
    case 'lobby': return sendLobby(conn);
  }
}

// ------------------------------------------------------------ http server
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.woff2': 'font/woff2', '.pgn': 'application/x-chess-pgn; charset=utf-8' };
const COMPRIMIR = /\.(html|js|css|json|svg|webmanifest|txt|xml|pgn|wasm)$/i;
const GZ = new Map(), MAX_FILE = 4 * 1024 * 1024, MAX_CACHE = 8 * 1024 * 1024;
let gzipBytes = 0;

function acceptsGzip(header = '') {
  let wildcard = false;
  for (const item of header.split(',')) {
    const match = /^\s*(gzip|\*)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/i.exec(item);
    if (!match) continue;
    const allowed = match[2] === undefined || Number(match[2]) > 0;
    if (match[1] !== '*') return allowed;
    wildcard = allowed;
  }
  return wildcard;
}

// Una sola lectura y compresión por versión, incluso si llegan varias peticiones a la vez.
function compressed(file, etag) {
  const previous = GZ.get(file);
  if (previous) {
    GZ.delete(file);
    if (previous.etag === etag) {
      GZ.set(file, previous);
      return previous.promise;
    }
    gzipBytes -= previous.size;
  }
  const entry = { etag, size: 0 };
  entry.promise = fs.promises.readFile(file).then(data => gzipBuffer(data)).then(body => {
    if (GZ.get(file) === entry) {
      entry.size = body.length;
      gzipBytes += body.length;
      while (gzipBytes > MAX_CACHE) {
        const oldest = GZ.keys().next().value;
        gzipBytes -= GZ.get(oldest).size;
        GZ.delete(oldest);
      }
    }
    return body;
  }).catch(err => {
    if (GZ.get(file) === entry) GZ.delete(file);
    throw err;
  });
  GZ.set(file, entry);
  return entry.promise;
}

// The page and the service worker are always revalidated (a quick 304 when nothing changed); the rest is cached an hour.
const cacheOf = f => /\.(html|webmanifest)$/i.test(f) || path.basename(f).toLowerCase() === 'sw.js' ? 'no-cache' : 'public, max-age=3600';
async function sendFile(req, res, file, st) {
  const etag = 'W/"' + st.size.toString(16) + '-' + st.mtimeMs.toString(16) + '"';
  const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cacheOf(file), 'ETag': etag, 'Last-Modified': st.mtime.toUTCString(), 'X-Content-Type-Options': 'nosniff' };
  const gzip = COMPRIMIR.test(file) && st.size > 860;
  if (gzip) headers.Vary = 'Accept-Encoding';
  const inm = req.headers['if-none-match'], ims = req.headers['if-modified-since'];
  if (inm ? inm.split(/\s*,\s*/).some(t => t === etag || t === '*' || t.replace(/^W\//, '') === etag.replace(/^W\//, '')) : ims && Date.parse(ims) >= Math.floor(st.mtimeMs / 1000) * 1000) {
    res.writeHead(304, headers); return res.end();
  }
  const wantsGzip = gzip && acceptsGzip(req.headers['accept-encoding']);
  if (wantsGzip) headers['Content-Encoding'] = 'gzip';
  else headers['Content-Length'] = st.size;
  if (req.method === 'HEAD') {
    const cached = GZ.get(file);
    if (wantsGzip && cached && cached.etag === etag && cached.size) headers['Content-Length'] = cached.size;
    res.writeHead(200, headers);
    return res.end();
  }
  if (wantsGzip && st.size <= MAX_FILE) {
    let body;
    try { body = await compressed(file, etag); } catch (_) { return notFound(res); }
    if (res.destroyed) return;
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    return res.end(body);
  }
  // Archivos sin comprimir o demasiado grandes para la caché: enviar por bloques.
  const input = fs.createReadStream(file);
  input.once('error', () => { if (!res.headersSent) notFound(res); });
  input.once('open', () => {
    if (res.destroyed) return input.destroy();
    res.writeHead(200, headers);
    if (wantsGzip) pipeline(input, zlib.createGzip(), res, () => {});
    else pipeline(input, res, () => {});
  });
}
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (!url.startsWith('/') || /[\0\\:]/.test(url)) { res.writeHead(400); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
  const avatar = /^\/api\/avatar\/(j[a-f0-9]{12})\/([a-f0-9]{16})\.jpg$/.exec(url);
  if (avatar) {
    const [, id, pic] = avatar;
    if (DB.players[id]?.pic !== pic) return notFound(res);
    return fs.readFile(avatarFile(id), (error, file) => {
      if (error || DB.players[id]?.pic !== pic) return notFound(res);
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': file.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=300' });
      res.end(req.method === 'HEAD' ? undefined : file);
    });
  }
  if (url === '/api/estado') {
    const l = lobby();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ servidor: 'casilla', version: 1, jugadores: l.players, partidas: l.games }));
  }
  let file = path.normalize(path.join(ROOT, url === '/' ? 'index.html' : url));
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403); return res.end(); }
  const parts = path.relative(ROOT, file).split(path.sep);
  if (parts[0].toLowerCase() === 'datos' || parts.some(p => p.startsWith('.') || /[. ]$/.test(p))) return notFound(res);
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      // /en -> /en/: así las rutas relativas de la página (../iconos, manifest…) apuntan bien.
      if (!url.endsWith('/')) { const q = (req.url || '').indexOf('?'); res.writeHead(301, { Location: encodeURI(url) + '/' + (q < 0 ? '' : req.url.slice(q)) }); return res.end(); }
      file = path.join(file, 'index.html'); return fs.stat(file, (e2, st2) => e2 || !st2.isFile() ? notFound(res) : sendFile(req, res, file, st2));
    }
    if (err || !st.isFile()) return notFound(res);
    sendFile(req, res, file, st);
  });
});
function notFound(res) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); }
server.on('upgrade', (req, socket) => {
  if ((req.url || '').split('?')[0] !== '/ws' || !req.headers['sec-websocket-key']) { socket.destroy(); return; }
  // Solo la propia página puede abrir el juego en línea: otra web abierta en el navegador no.
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch (e) {} if (host !== req.headers.host) { socket.destroy(); return; } }
  // Límite de conexiones por dirección, para que un solo equipo no agote el servidor.
  const ip = socket.remoteAddress || '';
  let open = 0; for (const c of CONNS) if (c.socket.remoteAddress === ip) open++;
  if (open >= 20) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  CONNS.add(new Conn(socket));
});
setInterval(() => { for (const c of CONNS) c.frame(9, Buffer.alloc(0)); }, 25000);
server.listen(PORT, HOST, () => {
  const nets = require('os').networkInterfaces(), lan = [];
  for (const list of Object.values(nets)) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) lan.push(n.address);
  console.log('JaqueChess está lista en http://localhost:' + PORT);
  if (lan.length) console.log('En otros dispositivos de tu red: ' + lan.map(a => 'http://' + a + ':' + PORT).join('  '));
  console.log('Para cerrar, pulsa Ctrl+C en esta ventana.');
});
module.exports = { server };
