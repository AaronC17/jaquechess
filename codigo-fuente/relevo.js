// ───────────── Juego en línea sin servidor propio (Supabase Realtime) ─────────────
// En Vercel la página es estática y no puede mantener abierta una conexión en vivo. Cuando existe
// supabase-web.json, el «servidor» de partidas corre aquí, en el navegador de cada jugador, y habla con
// el del rival a través de Supabase Realtime (canales con mensajes y presencia). Habla el mismo idioma
// que servidor.js, así que enlinea.js no distingue uno del otro. El Elo y la clasificación se guardan en
// la base de datos de Supabase con las funciones de herramientas/supabase.sql.
const SUPA = /*SUPABASE_WEB*/ null;
const supaOk = () => !!(SUPA && /^https:\/\/[a-z0-9.-]+$/i.test(SUPA.url || '') && typeof SUPA.anonKey === 'string' && SUPA.anonKey.length > 20) || !!(SUPA && SUPA.prueba);

// La clave publicable (sb_publishable_…) va solo como apikey; la clave «anon» antigua es un JWT y va también como Bearer.
const jwtKey = () => /^eyJ/.test(SUPA.anonKey);

// ───── Cliente mínimo del protocolo de Supabase Realtime (Phoenix 1.0.0)
function supaSocket(onState) {
  const base = SUPA.url.replace(/\/+$/, '').replace(/^http/, 'ws');
  const url = base + '/realtime/v1/websocket?apikey=' + encodeURIComponent(SUPA.anonKey) + '&vsn=1.0.0';
  const S = { open: false, chans: new Map() };
  let ws = null, ref = 0, hb = 0, retry = 0, closed = false;
  const raw = o => { if (S.open && ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; };
  function join(ch) {
    ch.joined = false; ch.joinRef = String(++ref);
    raw({ topic: ch.topic, event: 'phx_join', ref: ch.joinRef, join_ref: ch.joinRef, payload: { config: { broadcast: { self: false, ack: false }, presence: { key: ch.key, enabled: true }, private: false }, ...(jwtKey() ? { access_token: SUPA.anonKey } : {}) } });
  }
  function connect() {
    if (closed) return;
    try { ws = new WebSocket(url); } catch (e) { later(); return; }
    ws.onopen = () => {
      S.open = true; retry = 0;
      clearInterval(hb); hb = setInterval(() => raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) }), 25000);
      for (const ch of S.chans.values()) join(ch);
      onState(true);
    };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } const ch = S.chans.get(m.topic); if (ch) ch.msg(m); };
    ws.onclose = () => {
      const was = S.open; S.open = false; ws = null; clearInterval(hb);
      for (const ch of S.chans.values()) { ch.joined = false; ch.presence = {}; }
      if (was) onState(false);
      later();
    };
    ws.onerror = () => {};
  }
  function later() { if (!closed) setTimeout(connect, Math.min(10000, 800 * 2 ** retry++)); }
  S.connect = connect;
  S.close = () => { closed = true; clearInterval(hb); try { ws && ws.close(); } catch (e) {} };
  // Un canal: send() manda a los demás; track() publica lo que este jugador muestra en la presencia.
  S.channel = (name, key, handlers) => {
    const ch = { topic: 'realtime:' + name, key, joined: false, joinRef: null, presence: {}, meta: null, h: handlers || {} };
    ch.msg = m => {
      if (m.event === 'phx_reply' && m.ref === ch.joinRef) {
        if (m.payload && m.payload.status === 'ok') {
          ch.joined = true;
          if (ch.meta) raw({ topic: ch.topic, event: 'presence', ref: String(++ref), join_ref: ch.joinRef, payload: { type: 'presence', event: 'track', payload: ch.meta } });
          ch.h.joined && ch.h.joined();
        } else setTimeout(() => S.chans.get(ch.topic) === ch && S.open && join(ch), 2000);
        return;
      }
      if (m.event === 'broadcast' && m.payload) { const f = ch.h[m.payload.event]; if (f) f(m.payload.payload || {}); return; }
      if (m.event === 'presence_state') { ch.presence = {}; mergePresence(ch.presence, m.payload, true); ch.h.presence && ch.h.presence(); return; }
      if (m.event === 'presence_diff' && m.payload) {
        mergePresence(ch.presence, m.payload.joins || {}, true);
        mergePresence(ch.presence, m.payload.leaves || {}, false);
        ch.h.presence && ch.h.presence();
        return;
      }
      if ((m.event === 'phx_error' || m.event === 'phx_close') && S.chans.get(ch.topic) === ch) { ch.joined = false; setTimeout(() => S.chans.get(ch.topic) === ch && S.open && join(ch), 1500); }
    };
    ch.send = (event, payload) => ch.joined && raw({ topic: ch.topic, event: 'broadcast', ref: String(++ref), join_ref: ch.joinRef, payload: { type: 'broadcast', event, payload } });
    ch.track = meta => { ch.meta = meta; if (ch.joined) raw({ topic: ch.topic, event: 'presence', ref: String(++ref), join_ref: ch.joinRef, payload: { type: 'presence', event: 'track', payload: meta } }); };
    // Quién está, con su último dato publicado.
    ch.who = () => { const out = {}; for (const [k, metas] of Object.entries(ch.presence)) if (metas.length) out[k] = metas[metas.length - 1]; return out; };
    ch.leave = () => { if (ch.joined) raw({ topic: ch.topic, event: 'phx_leave', ref: String(++ref), join_ref: ch.joinRef, payload: {} }); S.chans.delete(ch.topic); };
    S.chans.set(ch.topic, ch);
    if (S.open) join(ch);
    return ch;
  };
  return S;
}
function mergePresence(into, part, add) {
  for (const [key, v] of Object.entries(part || {})) {
    const metas = (v && v.metas) || [];
    if (add) into[key] = (into[key] || []).filter(m => !metas.some(n => n.phx_ref === m.phx_ref)).concat(metas);
    else { into[key] = (into[key] || []).filter(m => !metas.some(n => n.phx_ref === m.phx_ref)); if (!into[key].length) delete into[key]; }
  }
}
// Funciones de la base de datos (herramientas/supabase.sql). Sin respuesta, la partida sigue igual.
async function supaRpc(fn, args) {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(SUPA.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST', signal: ctl.signal, cache: 'no-store',
      headers: Object.assign({ apikey: SUPA.anonKey, 'Content-Type': 'application/json' }, jwtKey() ? { Authorization: 'Bearer ' + SUPA.anonKey } : {}),
      body: JSON.stringify(args)
    });
    clearTimeout(t);
    return r.ok ? await r.json() : null;
  } catch (e) { return null; }
}

// ───── El «servidor» del navegador: mismos mensajes que servidor.js
const R_TCS = Object.fromEntries(TCS.filter(t => t.base).map(t => [t.id, [t.base, t.inc]]));
const R_FIRST_MS = 30000, R_GONE_MS = 30000, R_START = 1500;
const rKey = (variant, tc) => variant + ':' + tcCat(tcObj(tc));
const rid = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, x => x.toString(16).padStart(2, '0')).join(''); };
// Mismo Elo que servidor.js (y que jc_resultado en la base de datos): K 40 en las 20 primeras partidas.
function rElo(w, b, winner) {
  const ew = 1 / (1 + Math.pow(10, (b.rating - w.rating) / 400)), sw = winner > 0 ? 1 : winner < 0 ? 0 : 0.5;
  const dw = Math.round((w.n < 20 ? 40 : 20) * (sw - ew)), db = Math.round((b.n < 20 ? 40 : 20) * ((1 - sw) - (1 - ew)));
  return { w: { before: w.rating, after: w.rating + dw, diff: dw }, b: { before: b.rating, after: b.rating + db, diff: db } };
}

function relayOpen() {
  const RE = createEngine();
  const sock = { readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null };
  const out = o => setTimeout(() => sock.onmessage && sock.onmessage({ data: JSON.stringify(o) }), 0);
  let rt = null, lobby = null, me = null, seek = null, invite = null, pending = null, g = null, gch = null, lobbyTimer = 0, pairTimer = 0, joinWait = null;
  // Torneos de equipos (equipos.js): último rival en cada torneo, para no repetirlo enseguida.
  const lastOpp = {};
  const token = netToken();

  // Partida guardada: al volver a abrir la página se retoma desde aquí y del rival.
  const keep = () => { if (g) save('ajz-onlg', Object.assign({}, g, { timer: 0 })); };
  const kept = () => { const o = load('ajz-onlg'); return o && typeof o.id === 'string' && Array.isArray(o.moves) && Date.now() - o.created < 6 * 3600e3 ? o : null; };

  const turnOf = x => (x.moves.length % 2 === 0) === (x.fen0.split(' ')[1] !== 'b') ? 'w' : 'b';
  const running = x => x.moves.length >= 2;
  const remaining = (x, c, now = Date.now()) => running(x) && turnOf(x) === c && !x.over ? x.clock[c] - (now - x.turnAt) : x.clock[c];
  const opp = c => c === 'w' ? 'b' : 'w';
  function view(x) {
    const now = Date.now(), o = opp(x.color), goneAt = x.gone[o];
    return {
      id: x.id, variant: x.variant, tc: x.tc, rated: x.rated, torneo: x.torneo || null, fen0: x.fen0, moves: x.moves.slice(), color: x.color,
      white: x.players.w, black: x.players.b,
      clock: { w: Math.max(0, remaining(x, 'w', now)), b: Math.max(0, remaining(x, 'b', now)), inc: x.clock.inc, running: running(x) && !x.over, turn: turnOf(x) },
      firstMoveMs: !running(x) && !x.over ? Math.max(0, R_FIRST_MS - (now - x.turnAt)) : 0,
      drawOffer: x.drawOffer, over: x.over, oppGone: !!goneAt, claimMs: goneAt ? Math.max(0, goneAt + R_GONE_MS - now) : 0, now
    };
  }
  function replay(x, moves = x.moves) {
    RE.load(x.fen0, x.variant);
    for (const u of moves) { const m = RE.legal().find(y => RE.uci(y) === u); if (!m) return false; RE.make(m); }
    return true;
  }
  function canMate(x, c) {
    if (x.variant !== 'standard' && x.variant !== 'chess960') return true;
    replay(x);
    const want = c === 'w' ? 1 : -1;
    let minors = 0, other = 0;
    for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = RE.piece(sq) * want; if (p === 2 || p === 3) minors++; else if (p === 1 || p === 4 || p === 5) other++; }
    return other > 0 || minors > 1;
  }

  // ── Conexión e identidad
  function hello(msg) {
    me = me || {};
    Object.assign(me, { name: String(msg.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20) || 'Invitado', country: String(msg.country || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 28), av: msg.av, col: msg.col });
    supaRpc('jc_hola', { p_token: token, p_nombre: me.name, p_pais: me.country, p_av: Number.isInteger(me.av) ? me.av : null, p_col: Number.isInteger(me.col) ? me.col : null }).then(r => {
      const first = !me.id;
      if (r && /^j[a-f0-9]{12}$/.test(r.id)) { me.id = r.id; me.ratings = r.ratings || {}; me.db = true; }
      else if (!me.id) { me.id = 'j' + (load('ajz-netid') || (save('ajz-netid', rid(6)), load('ajz-netid'))); me.ratings = me.ratings || {}; me.db = false; }
      if (first) startRealtime();
      else { trackLobby(); out({ t: 'welcomeRatings', ratings: me.ratings }); }
    });
  }
  function startRealtime() {
    // Si se corta, se cierra como un WebSocket: enlinea.js vuelve a conectar y la partida guardada se retoma.
    rt = supaSocket(up => { if (!up && sock.readyState === 1) { sock.readyState = 3; rt.close(); clearTimeout(g && g._t); sock.onclose && sock.onclose(); } });
    lobby = rt.channel('jc-lobby', me.id, {
      joined: () => {
        trackLobby();
        out({ t: 'welcome', id: me.id, name: me.name, country: me.country, av: me.av, col: me.col, ratings: me.ratings, now: Date.now() });
        lobbySoon(); resumeKept();
      },
      presence: () => { lobbySoon(); if (seek) pairSoon(); if (joinWait) tryJoin(); },
      match: onMatch, matchOk: onMatchOk, matchNo: onMatchNo, join: onJoin
    });
    rt.connect();
  }
  function trackLobby() {
    if (!lobby) return;
    lobby.track({ id: me.id, seek: seek ? { variant: seek.variant, tc: seek.tc, rated: seek.rated, rating: seek.rating, since: seek.since, torneo: seek.torneo, eq: seek.eq, last: seek.last } : null, inv: invite ? { code: invite.code, variant: invite.variant, tc: invite.tc } : null, game: g && !g.over ? g.id : null, at: Date.now() });
  }
  function lobbyMsg() {
    const who = lobby ? lobby.who() : {}, pools = {}, games = new Set();
    for (const p of Object.values(who)) {
      if (p.seek) { const k = p.seek.variant + '|' + p.seek.tc + '|' + (p.seek.rated ? 'r' : 'c'); pools[k] = (pools[k] || 0) + 1; }
      if (p.game) games.add(p.game);
    }
    return { t: 'lobby', players: Math.max(1, Object.keys(who).length), games: games.size, pools };
  }
  function lobbySoon() { if (lobbyTimer) return; lobbyTimer = setTimeout(() => { lobbyTimer = 0; out(lobbyMsg()); }, 300); }
  const info = (variant, tc) => { const r = me.ratings[rKey(variant, tc)] || { r: R_START, n: 0 }; return { id: me.id, name: me.name, country: me.country, av: me.av, col: me.col, rating: r.r, n: r.n }; };

  // ── Emparejamiento: cada navegador ve la misma lista y propone solo quien tiene el id menor.
  const range = wait => Math.min(1200, 100 + 50 * Math.floor(wait / 3000));
  function pairSoon() { if (!pairTimer) pairTimer = setTimeout(() => { pairTimer = 0; pairUp(); }, 150); }
  const pairIv = setInterval(() => { if (sock.readyState === 3) clearInterval(pairIv); else if (seek) pairUp(); }, 1000);
  function pairUp() {
    if (!seek || pending || (g && !g.over) || !lobby) return;
    const now = Date.now(), who = lobby.who();
    const list = Object.values(who).filter(p => p.seek && !p.game).map(p => Object.assign({ id: p.id }, p.seek)).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
    const used = new Set();
    for (const a of list) {
      if (used.has(a.id)) continue;
      let best = null, gap = Infinity;
      for (const b of list) {
        if (b.id === a.id || used.has(b.id) || b.variant !== a.variant || b.tc !== a.tc || b.rated !== a.rated) continue;
        if ((a.torneo || null) !== (b.torneo || null) || (a.torneo && (!a.eq || a.eq === b.eq))) continue;
        const d = Math.abs(a.rating - b.rating);
        if (a.torneo) {
          const again = a.last === b.id || b.last === a.id;
          if (again && Math.min(now - a.since, now - b.since) < 20000) continue;
          if (d + (again ? 5000 : 0) < gap) { gap = d + (again ? 5000 : 0); best = b; }
          continue;
        }
        if (d <= range(now - a.since) && d <= range(now - b.since) && d < gap) { gap = d; best = b; }
      }
      if (!best) continue;
      used.add(a.id); used.add(best.id);
      const other = a.id === me.id ? best.id : best.id === me.id ? a.id : null;
      if (other && me.id < other) propose(other);
      if (other) return;
    }
  }
  function newGame({ id, variant, tc, rated, torneo, white, black, fen0 }) {
    const [base, inc] = R_TCS[tc];
    return { id, variant, tc, rated, torneo: /^t[a-f0-9]{10}$/.test(torneo || '') ? torneo : null, key: rKey(variant, tc), fen0: fen0 || RE.startFen(variant), moves: [], players: { w: white, b: black },
      clock: { w: base * 1000, b: base * 1000, inc: inc * 1000 }, turnAt: Date.now(), drawOffer: null, rematch: null, gone: { w: 0, b: 0 }, over: null, created: Date.now(), color: white.id === me.id ? 'w' : 'b' };
  }
  function propose(other) {
    const s = seek, mine = info(s.variant, s.tc);
    const offer = { id: 'p' + rid(5), variant: s.variant, tc: s.tc, rated: s.rated, torneo: s.torneo || null, eq: s.eq || null, me: mine, whiteFirst: Math.random() < 0.5 };
    pending = { to: other, offer, until: Date.now() + 4000 };
    lobby.send('match', { to: other, from: me.id, offer });
    setTimeout(() => { if (pending && pending.offer === offer) { pending = null; pairSoon(); } }, 4000);
  }
  function onMatch(p) {
    if (p.to !== me.id) return;
    const o = p.offer || {};
    // Reto con enlace: quien lo creó manda la partida ya armada.
    if (o.invite && joinWait && joinWait.code === o.invite) { joinWait = null; return begin(o.game); }
    if (!seek || pending || (g && !g.over) || o.variant !== seek.variant || o.tc !== seek.tc || o.rated !== seek.rated || !R_TCS[o.tc] || !VARS[o.variant] ||
      (o.torneo || null) !== (seek.torneo || null) || (seek.torneo && (!o.eq || o.eq === seek.eq))) { lobby.send('matchNo', { to: p.from, id: o.id }); return; }
    const mine = info(o.variant, o.tc), x = { id: o.id, variant: o.variant, tc: o.tc, rated: o.rated, torneo: seek.torneo || null, white: o.whiteFirst ? o.me : mine, black: o.whiteFirst ? mine : o.me, fen0: RE.startFen(o.variant) };
    lobby.send('matchOk', { to: p.from, game: x });
    begin(x);
  }
  function onMatchOk(p) {
    if (p.to !== me.id || !pending || !p.game || p.game.id !== pending.offer.id) return;
    pending = null;
    begin(p.game);
  }
  function onMatchNo(p) { if (p.to === me.id && pending && pending.offer.id === p.id) { pending = null; setTimeout(pairSoon, 500 + Math.random() * 800); } }

  // ── Retos con enlace
  function challenge(msg) {
    if (g && !g.over) return;
    seek = null;
    invite = { code: rid(4), variant: VARS[msg.variant] ? msg.variant : 'standard', tc: R_TCS[msg.tc] ? msg.tc : '5+0', at: Date.now() };
    trackLobby();
    out({ t: 'invite', code: invite.code, variant: invite.variant, tc: invite.tc });
  }
  function acceptInvite(msg) {
    joinWait = { code: String(msg.code || '').toLowerCase(), until: Date.now() + 5000 };
    tryJoin();
    setTimeout(() => { if (joinWait && Date.now() >= joinWait.until) { joinWait = null; out({ t: 'error', code: 'invite', msg: 'Quien te retó ya no está conectado.' }); } }, 5200);
  }
  function tryJoin() {
    if (!joinWait || !lobby || !lobby.joined) return;
    const host = Object.values(lobby.who()).find(p => p.inv && p.inv.code === joinWait.code);
    if (!host) return;
    if (host.id === me.id) { joinWait = null; out({ t: 'error', code: 'invite', msg: 'Ese reto es tuyo: comparte el enlace con otra persona.' }); return; }
    if (joinWait.sent) return;
    joinWait.sent = true;
    const { variant, tc } = host.inv;
    const guest = VARS[variant] && R_TCS[tc] ? info(variant, tc) : { ...info('standard', '5+0'), n: 0 };
    lobby.send('join', { to: host.id, from: me.id, code: joinWait.code, me: guest });
  }
  function onJoin(p) {
    if (p.to !== me.id || !invite || p.code !== invite.code) return;
    if (g && !g.over) return;
    const guest = Object.assign({}, p.me), mine = info(invite.variant, invite.tc), hostWhite = Math.random() < 0.5;
    const x = { id: 'p' + rid(5), variant: invite.variant, tc: invite.tc, rated: false, white: hostWhite ? mine : guest, black: hostWhite ? guest : mine, fen0: RE.startFen(invite.variant) };
    lobby.send('match', { to: p.from, from: me.id, offer: { invite: invite.code, game: x } });
    invite = null;
    begin(x);
  }

  // ── Partida
  function begin(x, resumed) {
    if (!x || !R_TCS[x.tc] || !VARS[x.variant] || !(resumed ? x.players : x.white && x.black)) return;
    seek = null; invite = null; pending = null;
    if (gch) gch.leave();
    g = resumed ? x : newGame(x);
    g.seen = false;
    keep();
    trackLobby();
    if (!resumed && me.db) {
      const id = g.id, tor = g.torneo;
      supaRpc('jc_iniciar', { p_token: token, p_id: id, p_variante: g.variant, p_ritmo: g.tc, p_con_elo: g.rated, p_blancas: g.players.w.id, p_negras: g.players.b.id })
        .then(ok => { if (ok && tor) supaRpc('jc_torneo_partida', { p_token: token, p_partida: id, p_torneo: tor }); });
    }
    if (g.torneo) lastOpp[g.torneo] = g.players[opp(g.color)].id;
    gch = rt.channel('jc-g-' + g.id, me.id, {
      mv: onMove, act: onAct, end: onEnd, sync: onSync, ask: () => syncTo(),
      presence: onGamePresence, joined: () => { gch.track({ id: me.id, at: Date.now() }); syncTo(); const id = g.id; setTimeout(() => g && g.id === id && onGamePresence(true), 15000); }
    });
    arm();
    out({ t: resumed ? 'game' : 'start', game: view(g) });
    if (resumed && g.over) out({ t: 'end', id: g.id, over: g.over, clock: { w: g.clock.w, b: g.clock.b, running: false } });
  }
  function resumeKept() {
    if (g) { out({ t: 'game', game: view(g) }); return; }
    const k = kept();
    if (k && !k.over && (k.players.w.id === me.id || k.players.b.id === me.id)) begin(k, true);
  }
  const fromOpp = p => g && p && p.id === g.id && p.from === g.players[opp(g.color)].id;
  function syncTo() { if (gch && g) gch.send('sync', { id: g.id, from: me.id, moves: g.moves, clock: { w: remaining(g, 'w'), b: remaining(g, 'b') }, over: g.over, drawOffer: g.drawOffer, rematch: g.rematch }); }
  function onSync(p) {
    if (!fromOpp(p) || !Array.isArray(p.moves)) return;
    let changed = false;
    // Gana la lista más larga si es válida y continúa la nuestra.
    if (p.moves.length > g.moves.length && p.moves.slice(0, g.moves.length).every((u, i) => u === g.moves[i]) && replay(g, p.moves)) {
      g.moves = p.moves.slice(); g.turnAt = Date.now(); changed = true;
      const o = opp(g.color);
      if (typeof p.clock?.[o] === 'number') g.clock[o] = Math.max(0, p.clock[o]);
      if (typeof p.clock?.[g.color] === 'number') g.clock[g.color] = Math.max(0, p.clock[g.color]);
    }
    if (p.over && !g.over && okEnd(p.over)) { g.over = p.over; changed = true; }
    if (p.drawOffer === opp(g.color) && g.drawOffer !== p.drawOffer && !g.over) { g.drawOffer = p.drawOffer; out({ t: 'drawOffer', id: g.id }); }
    if (changed) {
      keep(); arm();
      out({ t: 'resync', game: view(g) });
      if (g.over) out({ t: 'end', id: g.id, over: g.over, clock: { w: g.clock.w, b: g.clock.b, running: false } });
    } else if (p.moves.length < g.moves.length) syncTo();
  }
  // El rival cuenta como ido solo después de haberlo visto en la partida (o si no aparece en 15 s).
  function onGamePresence(force) {
    if (!g || !gch) return;
    const o = opp(g.color), here = !!gch.who()[g.players[o].id];
    if (here) g.seen = true;
    if (!here && !g.gone[o] && !g.over && (g.seen || force === true)) { g.gone[o] = Date.now(); keep(); out({ t: 'oppGone', id: g.id, claimMs: R_GONE_MS }); }
    else if (here && g.gone[o]) { g.gone[o] = 0; keep(); out({ t: 'oppBack', id: g.id }); syncTo(); }
  }
  function arm() {
    clearTimeout(g._t);
    if (g.over) return;
    const c = turnOf(g);
    if (!running(g)) g._t = setTimeout(() => !g.over && !running(g) && finish({ reason: 'aborted', winner: 0, by: c }), Math.max(0, R_FIRST_MS - (Date.now() - g.turnAt)) + 300);
    // El reloj del rival se da por terminado con un pequeño margen por la demora de la red.
    else g._t = setTimeout(checkFlag, Math.max(0, remaining(g, c)) + (c === g.color ? 30 : 800));
  }
  function checkFlag() {
    if (!g || g.over) return;
    const c = turnOf(g), slack = c === g.color ? 0 : 750;
    if (remaining(g, c) + slack > 0) return arm();
    g.clock[c] = 0;
    const o = opp(c);
    finish(canMate(g, o) ? { reason: 'time', winner: o === 'w' ? 1 : -1 } : { reason: 'time', winner: 0 });
  }
  function myMove(msg) {
    if (!g || g.over || msg.id !== g.id) return out({ t: 'error', code: 'gone', msg: 'Esa partida ya terminó.' });
    const c = g.color;
    if (turnOf(g) !== c || msg.ply !== g.moves.length) return out({ t: 'resync', game: view(g) });
    const now = Date.now();
    let st;
    if (!replay(g)) return out({ t: 'resync', game: view(g) });
    const m = RE.legal().find(x => RE.uci(x) === msg.uci);
    if (!m) return out({ t: 'resync', game: view(g), msg: 'Jugada no válida.' });
    const san = RE.san(m); RE.make(m); st = RE.status();
    if (running(g)) {
      const spent = Math.max(0, now - g.turnAt);
      if (g.clock[c] - spent <= 0) { g.clock[c] = 0; return checkFlag(); }
      g.clock[c] = g.clock[c] - spent + g.clock.inc;
    }
    g.moves.push(msg.uci); g.turnAt = now;
    if (g.drawOffer && g.drawOffer !== c) g.drawOffer = null;
    keep();
    const mv = { t: 'move', id: g.id, uci: msg.uci, san, ply: g.moves.length, clock: { w: g.clock.w, b: g.clock.b, running: running(g) }, firstMoveMs: running(g) ? 0 : R_FIRST_MS };
    gch.send('mv', { id: g.id, from: me.id, uci: msg.uci, ply: g.moves.length, clock: { w: g.clock.w, b: g.clock.b } });
    out(mv);
    if (st.over) return finish({ reason: st.reason, winner: st.winner || 0 });
    arm();
  }
  function onMove(p) {
    if (!fromOpp(p) || g.over) return;
    const c = opp(g.color);
    if (p.ply === g.moves.length && g.moves[g.moves.length - 1] === p.uci) return;
    if (p.ply !== g.moves.length + 1 || turnOf(g) !== c) { gch.send('ask', { id: g.id, from: me.id }); return; }
    if (!replay(g)) return;
    const m = RE.legal().find(x => RE.uci(x) === p.uci);
    if (!m) { gch.send('ask', { id: g.id, from: me.id }); return; }
    const san = RE.san(m); RE.make(m); const st = RE.status();
    if (running(g) && typeof p.clock?.[c] === 'number') {
      // El rival cuenta su propio tiempo; no puede quedar con más del que tenía más el incremento.
      g.clock[c] = Math.max(0, Math.min(p.clock[c], g.clock[c] + g.clock.inc));
    }
    g.moves.push(p.uci); g.turnAt = Date.now();
    if (g.drawOffer && g.drawOffer !== c) g.drawOffer = null;
    if (g.gone[c]) { g.gone[c] = 0; out({ t: 'oppBack', id: g.id }); }
    keep();
    out({ t: 'move', id: g.id, uci: p.uci, san, ply: g.moves.length, clock: { w: g.clock.w, b: g.clock.b, running: running(g) }, firstMoveMs: running(g) ? 0 : R_FIRST_MS });
    if (st.over) return finish({ reason: st.reason, winner: st.winner || 0 }, true);
    arm();
  }
  // ¿Es creíble el final que anuncia el rival? Un final que nos perjudica se comprueba aquí.
  function okEnd(o) {
    if (!o || typeof o.reason !== 'string') return false;
    const mine = g.color === 'w' ? 1 : -1, against = (o.winner || 0) === -mine;
    if (o.reason === 'resign') return o.winner === mine;
    if (o.reason === 'aborted') return !running(g) || g.moves.length < 2;
    if (o.reason === 'agreement') return !o.winner && g.drawOffer === g.color;
    if (o.reason === 'time') return !against || remaining(g, g.color) < 2500;
    if (o.reason === 'abandon') return !against;
    if (!replay(g)) return false;
    const st = RE.status();
    return !!st.over && st.reason === o.reason && (st.winner || 0) === (o.winner || 0);
  }
  function onEnd(p) {
    if (!fromOpp(p) || g.over || !p.over) return;
    if (!okEnd(p.over)) { syncTo(); return; }
    if (p.over.reason === 'time' && typeof p.clock?.[opp(g.color)] === 'number') g.clock[opp(g.color)] = p.clock[opp(g.color)];
    finish({ reason: p.over.reason, winner: p.over.winner || 0, by: p.over.by }, true);
  }
  function finish(res, quiet) {
    if (!g || g.over) return;
    clearTimeout(g._t);
    for (const c of ['w', 'b']) g.clock[c] = Math.max(0, remaining(g, c));
    const winner = res.winner || 0, result = winner > 0 ? '1-0' : winner < 0 ? '0-1' : '1/2-1/2';
    g.over = { reason: res.reason, winner, result, at: Date.now() };
    if (res.by) g.over.by = res.by;
    g.over.ratings = g.rated && res.reason !== 'aborted' ? rElo(g.players.w, g.players.b, winner) : null;
    keep();
    trackLobby();
    const clock = { w: g.clock.w, b: g.clock.b, running: false };
    if (!quiet) gch.send('end', { id: g.id, from: me.id, over: g.over, clock });
    out({ t: 'end', id: g.id, over: g.over, clock });
    if (me.db && res.reason !== 'aborted') {
      supaRpc('jc_resultado', { p_token: token, p_id: g.id, p_resultado: result, p_motivo: res.reason, p_jugadas: g.moves.join(' ') }).then(r => {
        if (r && r.ratings && typeof r.ratings === 'object') { me.ratings = r.ratings; out({ t: 'welcomeRatings', ratings: me.ratings }); }
        // El Elo cambia cuando los dos avisan: se vuelve a preguntar al rato.
        setTimeout(() => supaRpc('jc_hola', { p_token: token, p_nombre: me.name, p_pais: me.country, p_av: Number.isInteger(me.av) ? me.av : null, p_col: Number.isInteger(me.col) ? me.col : null })
          .then(h => { if (h && h.ratings && sock.readyState === 1) { me.ratings = h.ratings; out({ t: 'welcomeRatings', ratings: me.ratings }); } }), 6000);
      });
    } else if (g.over.ratings) {
      // Sin base de datos el Elo se lleva solo en este navegador.
      const k = g.key, mine = g.over.ratings[g.color], r = Object.assign({ r: R_START, n: 0, w: 0, l: 0, d: 0 }, me.ratings[k]);
      r.r = mine.after; r.n++; const s = g.color === 'w' ? winner : -winner; if (s > 0) r.w++; else if (s < 0) r.l++; else r.d++;
      me.ratings[k] = r; out({ t: 'welcomeRatings', ratings: me.ratings });
    }
  }
  function action(msg) {
    if (!g || msg.id !== g.id) return;
    const c = g.color, o = opp(c);
    if (msg.t === 'resign' && !g.over) return finish({ reason: 'resign', winner: c === 'w' ? -1 : 1 });
    if (msg.t === 'abort' && !g.over && g.moves.length < 2) return finish({ reason: 'aborted', winner: 0, by: c });
    if (msg.t === 'draw' && !g.over) {
      if (msg.action === 'offer') {
        if (g.drawOffer === o) return finish({ reason: 'agreement', winner: 0 });
        g.drawOffer = c; keep(); gch.send('act', { id: g.id, from: me.id, t: 'drawOffer' });
      } else if (msg.action === 'accept' && g.drawOffer === o) { g.drawOffer = c; return finish({ reason: 'agreement', winner: 0 }); }
      else if (msg.action === 'decline' && g.drawOffer === o) { g.drawOffer = null; keep(); gch.send('act', { id: g.id, from: me.id, t: 'drawDeclined' }); }
      return;
    }
    if (msg.t === 'claim' && !g.over && g.gone[o] && Date.now() - g.gone[o] >= R_GONE_MS) return finish({ reason: 'abandon', winner: msg.draw ? 0 : c === 'w' ? 1 : -1 });
    if (msg.t === 'rematch' && g.over) {
      if (msg.action === 'decline') { g.rematch = null; gch.send('act', { id: g.id, from: me.id, t: 'rematchDeclined' }); return; }
      if (g.rematch === o) {
        if (g.gone[o]) return out({ t: 'error', code: 'rematch', msg: 'Tu rival ya no está disponible.' });
        g.rematch = 'done';
        // La revancha puede empezar antes de que llegue la actualización de Supabase.
        const player = side => {
          const p = g.players[side], score = g.over.ratings?.[side];
          return score ? { ...p, rating: score.after, n: p.n + 1 } : p;
        };
        const x = { id: 'p' + rid(5), variant: g.variant, tc: g.tc, rated: g.rated, white: player('b'), black: player('w'), fen0: g.variant === 'chess960' ? RE.startFen(g.variant) : g.fen0 };
        gch.send('act', { id: g.id, from: me.id, t: 'rematchGo', game: x });
        return begin(x);
      }
      if (g.rematch !== 'done') { g.rematch = c; gch.send('act', { id: g.id, from: me.id, t: 'rematchOffer' }); }
    }
  }
  function onAct(p) {
    if (!fromOpp(p)) return;
    const o = opp(g.color);
    if (p.t === 'drawOffer' && !g.over) {
      if (g.drawOffer === g.color) { g.drawOffer = o; return finish({ reason: 'agreement', winner: 0 }); }
      g.drawOffer = o; keep(); out({ t: 'drawOffer', id: g.id });
    } else if (p.t === 'drawDeclined' && g.drawOffer === g.color) { g.drawOffer = null; keep(); out({ t: 'drawDeclined', id: g.id }); }
    else if (p.t === 'rematchOffer' && g.over && g.rematch !== 'done') { g.rematch = o; out({ t: 'rematchOffer', id: g.id }); }
    else if (p.t === 'rematchDeclined' && g.over) { g.rematch = null; out({ t: 'rematchDeclined', id: g.id }); }
    else if (p.t === 'rematchGo' && g.over && g.rematch === g.color && p.game) { g.rematch = 'done'; begin(p.game); }
  }
  function top(msg) {
    const key = typeof msg.key === 'string' ? msg.key : 'standard:blitz';
    if (!me.db) return out({ t: 'top', key, list: [] });
    supaRpc('jc_top', { p_clave: key }).then(list => out({ t: 'top', key, list: Array.isArray(list) ? list : [] }));
  }

  function handle(msg) {
    if (msg.t === 'hello') return hello(msg);
    if (msg.t === 'ping') return out({ t: 'pong', at: msg.at, now: Date.now() });
    if (msg.t === 'rtt') return;
    if (!me || !me.id) return;
    switch (msg.t) {
      case 'seek':
        if (g && !g.over) return out({ t: 'error', code: 'busy', msg: 'Ya tienes una partida en curso.' });
        invite = null;
        { const variant = VARS[msg.variant] ? msg.variant : 'standard', tc = R_TCS[msg.tc] ? msg.tc : '5+0';
          // Partida de un torneo de equipos: siempre con Elo, y solo contra otro equipo del mismo torneo.
          const torneo = /^t[a-f0-9]{10}$/.test(msg.torneo || '') && /^e[a-f0-9]{10}$/.test(msg.equipo || '') ? msg.torneo : null, rated = torneo ? true : msg.rated !== false;
          seek = { variant, tc, rated, rating: info(variant, tc).rating, since: Date.now(), torneo, eq: torneo ? msg.equipo : null, last: torneo ? lastOpp[torneo] || null : null };
          trackLobby(); out({ t: 'seeking', variant, tc, rated, rating: seek.rating, since: seek.since, torneo }); pairSoon(); }
        return;
      case 'cancel': seek = null; invite = null; pending = null; trackLobby(); return out({ t: 'cancelled' });
      case 'challenge': return challenge(msg);
      case 'accept': return acceptInvite(msg);
      case 'move': return myMove(msg);
      case 'resign': case 'abort': case 'draw': case 'claim': case 'rematch': return action(msg);
      case 'top': return top(msg);
      case 'state': if (g) out({ t: g.over ? 'game' : 'resync', game: view(g) }); return;
      case 'lobby': return out(lobbyMsg());
    }
  }
  sock.send = s => { let m; try { m = JSON.parse(s); } catch (e) { return; } handle(m); };
  sock.close = () => { if (rt) rt.close(); sock.readyState = 3; };
  // Abre como un WebSocket: enlinea.js manda «hello» en onopen y espera «welcome», que llega cuando
  // Realtime ya está dentro de la sala.
  setTimeout(() => { sock.readyState = 1; sock.onopen && sock.onopen(); }, 0);
  return sock;
}
