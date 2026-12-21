// ───────────── Juego en línea: emparejamiento y partidas contra personas ─────────────
// Solo funciona cuando la página la sirve servidor.js (con «Iniciar ajedrez.bat» o en un hosting).
// El servidor valida cada jugada y lleva los relojes; aquí solo se muestran.
// La búsqueda de rival y el reto con enlace viven en el panel «Jugar» (pestañas En línea y Amigo).
const NET = { ok: false, probed: false, ws: null, state: 'off', me: null, ratings: {}, lobby: null, seek: null, invite: null, rtt: 120, retry: 0, timer: 0, replaced: false, top: {}, code: '' };
const ON = { tc: TCS.some(t => t.base && t.id === S.onTc) ? S.onTc : '5+0', variant: VARS[S.onVar] ? S.onVar : 'standard', rated: S.onRated !== false, ftc: TCS.some(t => t.base && t.id === S.frTc) ? S.frTc : '10+0', fvariant: VARS[S.frVar] ? S.frVar : 'standard' };
const netReady = () => !!(NET.ws && NET.ws.readyState === 1 && NET.me);
const catOf = tc => tcCat(tcObj(tc));
// La referencia de emparejamiento no es un Elo del jugador. Un 1500 real
// (por ejemplo, tras unas tablas) se distingue por el número de partidas.
function myRating(variant, tc) {
  const r = NET.ratings[variant + ':' + catOf(tc)];
  return r?.n > 0 && Number.isFinite(r.r) ? r.r : null;
}
const onlineName = p => p.name + (p.rating == null ? '' : ' (' + p.rating + ')');
function netToken() {
  let t = load('ajz-net');
  if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{16,80}$/.test(t)) {
    const a = new Uint8Array(18);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; });
    t = Array.from(a, x => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[x & 63]).join('');
    save('ajz-net', t);
  }
  return t;
}
function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
function acceptChallenge() {
  if (!NET.code) return;
  if (NET.probed && !NET.ok) { toast(NET.none ? 'Los retos en línea todavía no están disponibles aquí.' : 'Para aceptar el reto, abre JaqueChess con su servidor («Iniciar ajedrez.bat»).'); return; }
  if (!netReady()) return;
  if (!compBusy()) netSend({ t: 'accept', code: NET.code });
  NET.code = '';
  history.replaceState(null, '', WEB_PATHS ? routeUrl('jugar') + location.search : location.pathname + location.search + '#jugar');
}
// ¿Hay servidor de partidas? En casa («Iniciar ajedrez.bat», la red local) se pregunta al abrir. En una
// dirección pública que puede ser un alojamiento estático (Vercel: /api/estado no existe y cada consulta
// deja un 404 en la consola) se pregunta solo cuando hace falta: En línea, Amigo, Clasificación, un reto o
// una partida en línea pendiente; y un 404 se recuerda un día (ajz-srv) para no volver a preguntar.
const NET_HOME = !/^https?:$/.test(location.protocol) || !!location.port || /^(localhost|\[::1\]|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|[^.]+|.+\.local)$/i.test(location.hostname);
const srvNone = () => { const t = load('ajz-srv'); return !NET_HOME && !supaOk() && typeof t === 'number' && Date.now() - t < 864e5; };
function netStart() {
  if (NET_HOME || NET.code || load('ajz-online')) netProbe();
  else if (srvNone()) { NET.none = NET.probed = true; renderNet(); }
}
function netNeed() { if (!NET.probed && !NET.probing) netProbe(); }
async function netProbe() {
  if (NET.probing) return;
  NET.probing = true;
  if (!/^https?:$/.test(location.protocol)) { NET.probed = true; renderNet(); acceptChallenge(); return; }
  // En un alojamiento estático con Supabase configurado, las partidas van por Supabase Realtime (relevo.js).
  if (!NET_HOME && supaOk()) { NET.ok = NET.relay = true; NET.probed = true; netConnect(); acceptChallenge(); renderNet(); return; }
  if (srvNone()) NET.none = true;
  else try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch('/api/estado', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    let j = null;
    try { j = await r.json(); } catch (e) {}
    // La página respondió pero no tiene servidor de partidas (por ejemplo, alojada como sitio estático).
    if (j && j.servidor === 'casilla') { NET.ok = true; netConnect(); }
    else if (supaOk()) { NET.ok = NET.relay = true; netConnect(); }
    else NET.none = true;
    if (r.status === 404 && !NET_HOME) save('ajz-srv', Date.now());
  } catch (e) {}
  NET.probed = true;
  acceptChallenge();
  renderNet();
}
function netHello() {
  netSend({ t: 'hello', token: netToken(), name: PROF?.alias || '', country: countryForNetwork(PROF?.country), av: PROF?.av, col: PROF?.col, photo: PROF?.photo });
}
function netConnect() {
  if (NET.ws || !NET.ok || NET.replaced) return;
  NET.state = 'connecting'; renderNet();
  let ws;
  try { ws = NET.relay ? relayOpen() : new WebSocket(wsUrl()); } catch (e) { netRetry(); return; }
  NET.ws = ws;
  ws.onopen = () => { NET.retry = 0; NET.state = 'online'; netHello(); netSend({ t: 'ping', at: performance.now() }); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } netOn(m); };
  ws.onclose = () => {
    NET.ws = null; NET.me = null; NET.state = 'offline'; NET.seek = null; NET.top = {};
    delete $('rkNet').dataset.asked;
    renderNet();
    if (G?.kind === 'online' && !G.over) { renderCards(); renderOnlineBar(); }
    netRetry();
  };
  ws.onerror = () => {};
}
function netRetry() { if (NET.replaced) return; clearTimeout(NET.timer); NET.timer = setTimeout(netConnect, Math.min(10000, 800 * 2 ** NET.retry++)); }
function netSend(o) { if (NET.ws && NET.ws.readyState === 1) { NET.ws.send(JSON.stringify(o)); return true; } return false; }
setInterval(() => netSend({ t: 'ping', at: performance.now() }), 5000);

function netOn(m) {
  switch (m.t) {
    case 'welcome':
      NET.me = { id: m.id, name: m.name, country: m.country, av: m.av, col: m.col, photo: m.pic ? PROF?.photo : '' };
      NET.ratings = m.ratings || {}; NET.state = 'online';
      NET.top = {}; delete $('rkNet').dataset.asked;
      acceptChallenge();
      renderNet(); renderHeaderChip();
      return;
    case 'welcomeRatings': { NET.ratings = m.ratings || {}; NET.top = {}; const t = $('rkNet'); if (t) delete t.dataset.asked; renderNet(); renderHeaderChip(); return; }
    case 'pong': { const r = performance.now() - m.at; NET.rtt = Math.round(NET.rtt * 0.6 + r * 0.4); netSend({ t: 'rtt', ms: NET.rtt }); return; }
    case 'lobby': NET.lobby = m; if (ROUTE === 'jugar' && idle() && PP.mode === 'net') renderNetPanel(); return;
    case 'seeking': NET.seek = { variant: m.variant, tc: m.tc, rated: m.rated, rating: m.rating, since: Date.now(), torneo: m.torneo || null }; renderNetPanel(); renderCards(); return;
    case 'cancelled': NET.seek = NET.invite = null; renderNetPanel(); renderCards(); if (ROUTE === 'equipos') eqPaint(); return;
    case 'invite': NET.seek = null; NET.invite = { code: m.code, url: location.origin + (WEB_PATHS ? routeUrl('jugar') : location.pathname) + '#reto=' + m.code, variant: m.variant, tc: m.tc }; renderNetPanel(); renderCards(); return;
    case 'start': NET.seek = null; NET.invite = null; closeModals(true); startOnline(m.game); return;
    case 'game': {
      // Al reconectar, el último movimiento y el resultado pueden haber llegado
      // al servidor mientras esta pestaña estaba desconectada.
      const o = m.game;
      if (o.over && !isLiveOnline(o.id) && !(idle() && load('ajz-online') === o.id && !H.some(h => h.id === 'o' + o.id))) return;
      closeModals(true);
      startOnline(o, true);
      if (o.over) onlineEnd(o);
      return;
    }
    case 'resync': if (G && G.kind === 'online' && G.online.id === m.game.id) { startOnline(m.game, true); if (m.msg) toast(m.msg); } return;
    case 'move': onlineMove(m); return;
    case 'end': onlineEnd(m); return;
    case 'drawOffer': if (isLiveOnline(m.id)) { G.online.drawOffered = true; renderOnlineBar(); sfx('check'); say(cap1(lb().opp) + ' ofrece tablas.'); } return;
    case 'drawDeclined': if (isLiveOnline(m.id)) { G.online.drawSent = false; toast(cap1(lb().opp) + ' rechazó las tablas.'); renderOnlineBar(); renderHeader(); } return;
    case 'rematchOffer': if (G && G.kind === 'online' && G.online.id === m.id) { G.online.rematchOffered = true; toast(cap1(lb().opp) + ' quiere la revancha.'); fillEnd(); renderHeader(); } return;
    case 'rematchDeclined': if (G && G.kind === 'online' && G.online.id === m.id) { G.online.rematchSent = false; toast(cap1(lb().opp) + ' no quiere la revancha.'); fillEnd(); renderHeader(); } return;
    case 'oppGone': if (isLiveOnline(m.id)) { G.online.goneAt = Date.now(); G.online.claimMs = m.claimMs || 30000; renderCards(); renderOnlineBar(); } return;
    case 'oppBack': if (isLiveOnline(m.id)) { G.online.goneAt = 0; renderCards(); renderOnlineBar(); toast(cap1(lb().opp) + ' volvió.'); } return;
    case 'top': NET.top[m.key] = m.list; renderRanked(); return;
    case 'error':
      if (m.code === 'replaced') { NET.replaced = true; toast(m.msg); renderNet(); return; }
      if (m.msg) toast(m.msg);
      if (m.code === 'gone' && G && G.kind === 'online') netSend({ t: 'state' });
      return;
  }
}
const isLiveOnline = id => !!(G && G.kind === 'online' && G.online && G.online.id === id && !G.over);

function startOnline(o, quiet) {
  const entering = !isLiveOnline(o.id);
  save('ajz-online', o.id);
  NET.seek = NET.invite = null;
  const player = p => ({ ...p, rating: p.n > 0 && Number.isFinite(p.rating) ? p.rating : null });
  const me = o.color === 'b' ? -1 : 1, opp = player(me > 0 ? o.black : o.white), mine = player(me > 0 ? o.white : o.black);
  setup(newG({ kind: 'online', mode: 'play', variant: o.variant, fen0: o.fen0, me, tc: o.tc, flip: me < 0, id: 'o' + o.id,
    online: { id: o.id, rated: o.rated, torneo: /^t[a-f0-9]{10}$/.test(o.torneo || '') ? o.torneo : null, opp, mine, drawOffered: !!o.drawOffer && o.drawOffer !== o.color, drawSent: o.drawOffer === o.color, goneAt: o.oppGone ? Date.now() : 0, claimMs: o.claimMs ?? 30000 } }), o.moves);
  G.clock = { w: o.clock.w, b: o.clock.b, inc: o.clock.inc, t0: performance.now() - Math.min(500, NET.rtt / 2), run: !!o.clock.running };
  G.online.firstUntil = o.firstMoveMs ? performance.now() + o.firstMoveMs : 0;
  setView(G.ucis.length, false);
  render(); renderOnlineBar();
  if (entering || ROUTE !== 'jugar') scrollToBoard();
  if (!quiet) {
    sfx('move');
    toast('Partida ' + (o.rated ? 'con Elo' : 'amistosa') + ' contra ' + onlineName(opp) + '. Juegas con ' + colName(me) + '.');
    say('Partida en línea contra ' + opp.name + '. Juegas con ' + colName(me) + '.');
  }
}
function syncClock(c) {
  if (!G.clock || !c) return;
  G.clock.w = c.w; G.clock.b = c.b; G.clock.run = !!c.running;
  G.clock.t0 = performance.now() - Math.min(500, NET.rtt / 2);
}
function onlineMove(m) {
  if (!isLiveOnline(m.id)) return;
  const n = G.ucis.length;
  G.online.firstUntil = m.firstMoveMs ? performance.now() + m.firstMoveMs : 0;
  if (m.ply === n && G.ucis[n - 1] === m.uci) { syncClock(m.clock); renderClocks(); renderOnlineBar(); return; }
  if (m.ply !== n + 1) { netSend({ t: 'state' }); return; }
  const mv = findUci(m.uci);
  if (!mv) { netSend({ t: 'state' }); return; }
  if (G.view !== n) G.view = n;
  G.online.drawSent = false;
  applyMove(mv);
  syncClock(m.clock); renderClocks(); renderOnlineBar();
}
function onlineEnd(m) {
  if (!G || G.kind !== 'online' || G.online.id !== m.id || G.recorded) return;
  save('ajz-online', null);
  if (PROMO) resolvePromotion(0);
  if (m.clock && G.clock) {
    // Al rendirse o pactar tablas, el servidor no descuenta el turno en curso: el reloj que corría
    // conserva el tiempo que ya mostraba en vez de volver atrás.
    const k = E.turn() > 0 ? 'w' : 'b', running = G.clock.run;
    settleClock();
    G.clock[k === 'w' ? 'b' : 'w'] = m.clock[k === 'w' ? 'b' : 'w'];
    G.clock[k] = running ? Math.min(G.clock[k], m.clock[k]) : m.clock[k];
    G.clock.run = false;
  }
  const o = m.over;
  G.online.firstUntil = 0; G.online.drawOffered = false;
  G.over = { reason: o.reason, winner: o.winner || 0 };
  if (o.reason === 'aborted') { G.recorded = true; toast('Partida anulada antes de completar la primera jugada de ambos jugadores. Tu Elo no cambia.'); render(); renderOnlineBar(); return; }
  if (G.online.rated && o.ratings) {
    const mine = o.ratings[G.me > 0 ? 'w' : 'b'], opp = o.ratings[G.me > 0 ? 'b' : 'w'];
    G.online.ratings = o.ratings;
    if (G.online.mine.rating != null) G.online.delta = mine.diff;
    G.online.mine.rating = mine.after;
    G.online.opp.rating = opp.after;
  }
  finishGame();
  // El análisis en vivo está desactivado en línea. Empezar solo al recibir el resultado oficial.
  pump();
  renderOnlineBar();
}
// Las acciones necesitan más espacio que la franja del reloj, en especial en móvil.
function renderOnlineBar() {
  const el = $('onBar');
  if (!el) return;
  const O = G && G.kind === 'online' && G.online;
  let h = '';
  if (O && !G.over) {
    if (!netReady()) h += '<p class="onWarn">' + ic('refresh') + (NET.replaced ? 'La partida continúa en la otra pestaña.' : 'Reconectando… El reloj sigue en marcha.') + '</p>';
    else if (O.goneAt && Date.now() >= O.goneAt + O.claimMs) {
      h += '<p class="onInfo">' + ic('wifi') + 'Tu rival sigue sin conexión.</p><div class="onBtns"><button type="button" class="btn sm pri" data-net="claim">Reclamar victoria</button><button type="button" class="btn sm" data-net="claimDraw">Declarar tablas</button></div>';
    }
    if (O.drawOffered) h += '<p class="onInfo">' + ic('half') + esc(cap1(lb().opp)) + ' te ofrece tablas.</p><div class="onBtns"><button type="button" class="btn sm pri" data-net="drawYes">Aceptar tablas</button><button type="button" class="btn sm" data-net="drawNo">Rechazar</button></div>';
    if (O.drawSent) h += '<p class="onInfo">' + ic('half') + 'Ofreciste tablas. Esperando respuesta…</p>';
    if (O.firstUntil) {
      const left = Math.max(0, Math.ceil((O.firstUntil - performance.now()) / 1000));
      if (left) h += '<p class="onInfo">' + ic('clock') + (E.turn() === G.me ? 'Haz tu primera jugada' : esc(cap1(lb().opp)) + ' debe hacer su primera jugada') + ' en ' + left + ' s o la partida se anula.</p>';
    }
    if (!G.ucis.length && fullAnalysis(G)) h += '<p class="onFair">' + ic('eye') + 'Las pistas y el análisis se activan al terminar.</p>';
  }
  if (el._html !== h) {
    const focused = el.contains(document.activeElement) && document.activeElement.dataset.net;
    el.innerHTML = el._html = h;
    if (focused) el.querySelector(`[data-net="${focused}"]`)?.focus({ preventScroll: true });
  }
  el.hidden = !h;
}
setInterval(() => { if (G && G.kind === 'online' && G.online && (G.online.goneAt || G.online.firstUntil) && !G.over) { renderOnlineBar(); if (G.online.goneAt) renderCards(); } }, 1000);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-net]');
  if (!b || !G || G.kind !== 'online') return;
  const id = G.online.id, a = b.dataset.net;
  if (a === 'drawYes') netSend({ t: 'draw', id, action: 'accept' });
  else if (a === 'drawNo') { netSend({ t: 'draw', id, action: 'decline' }); G.online.drawOffered = false; renderOnlineBar(); }
  else if (a === 'claim') netSend({ t: 'claim', id });
  else if (a === 'claimDraw') netSend({ t: 'claim', id, draw: true });
});

// ───── Panel «Jugar»: en línea y con un amigo
function netStatHTML() {
  const L = NET.lobby, live = netReady();
  if (!live) return '<span class="onDot"></span><span>' + (NET.replaced ? 'JaqueChess está abierta en otra pestaña o dispositivo.' : 'Conectando con el servidor…') + '</span>';
  // Sin conteo de gente conectada: mientras buscas solo se ve «Buscando rival…».
  return NET.seek ? '<span class="onDot on"></span><span>Buscando rival…</span>' : '';
}
// A los 30 segundos sin rival se ofrece un bot de tu nivel, siempre marcado como «Bot». No cuenta para tu Elo en línea.
const BOT_WAIT = 30;
const botFor = rating => RIVALS.slice().sort((a, b) => Math.abs(a.elo - rating) - Math.abs(b.elo - rating))[0];
function renderBotOffer() {
  const s = NET.seek, box = $('botOffer');
  const show = !!s && PP.mode === 'net' && Date.now() - s.since >= BOT_WAIT * 1000;
  box.hidden = !show;
  if (!show) return;
  const r = botFor(myRating(s.variant, s.tc) ?? RT?.elo ?? 800);
  setHTML('botOffer', rivAvatar(r, 'md') + '<span class="botTx"><b>' + esc(r.name) + '<i class="botTag">Bot</i><small>' + r.elo + '</small></b><span>Bot de tu nivel. No cuenta para tu Elo en línea.</span></span>' +
    '<button type="button" class="btn pri sm" data-bot="' + r.id + '">' + ic('play') + 'Jugar ya</button>');
}
function startBotGame(r, tc, variant) {
  if (!r) return;
  const me = Math.random() < 0.5 ? 1 : -1;
  closeModals();
  setup(newG({ kind: 'play', mode: 'play', me, variant, level: nearestLevel(r.elo), tc, flip: me < 0, comp: { type: 'bot', rival: { id: r.id, name: r.name, country: r.country, elo: r.elo, style: r.style }, done: false }, eng: variant === 'standard' ? engineFor(r.elo) : null }), []);
  initClock(); render(); saveGame(); pump(); scrollToBoard();
  say('Partida contra ' + r.name + ', un bot. Juegas con ' + colName(me) + '.');
  if (E.turn() !== G.me) engineTurn();
}
on('botOffer', 'click', e => {
  const b = e.target.closest('[data-bot]'), s = NET.seek;
  if (!b || !s) return;
  audioInit();
  cancelSeek();
  if (NET.seek) return;
  startBotGame(RIVALS.find(r => r.id === b.dataset.bot), s.tc, s.variant);
});
const setHTML = (id, h) => { const el = $(id); if (el._h !== h) el.innerHTML = el._h = h; };
// Ritmos en cuadrícula, como el emparejamiento rápido: cifra grande y categoría debajo.
function tcGridHTML(cur, opts, label, other) {
  const L = NET.lobby;
  const tiles = TCS.filter(t => t.base).map(t => {
    // La sala cuenta también tu propia búsqueda: muestra solo a los demás.
    const n = opts.pool && L && L.pools ? Math.max(0, (L.pools[opts.pool(t.id)] || 0) - (NET.seek && NET.seek.tc === t.id ? 1 : 0)) : 0, cat = TCAT[tcCat(t)];
    return '<button type="button" class="tcO tcT" role="radio" data-v="' + t.id + '" aria-checked="' + (cur === t.id) + '" tabindex="' + (cur === t.id ? 0 : -1) + '"' + (opts.live ? '' : ' disabled') +
      ' aria-label="' + tcShort(t.id) + ' (' + t.base / 60 + ' minutos más ' + t.inc + ' segundos por jugada, ' + cat + (n ? ', ' + n + ' esperando' : '') + ')">' +
      '<b>' + tcShort(t.id) + '</b><span>' + cat + '</span>' + (n ? '<i class="tcW" aria-hidden="true">' + n + '</i>' : '') + '</button>';
  }).join('');
  return '<div class="tcGridR" role="radiogroup" aria-labelledby="' + label + '">' + tiles + '</div>' + (other === 'friend' ?
    '<button type="button" class="tcT tcFr" data-go="friend"' + (opts.live ? '' : ' disabled') + '>' + ic('link') + '<span>Con un amigo</span></button>' :
    '<button type="button" class="tcT tcFr" data-go="net"' + (opts.live ? '' : ' disabled') + '>' + ic('globe') + '<span>Rival en línea</span></button>');
}
function tcGrid(id, cur, opts, other) {
  const grid = $(id), html = tcGridHTML(cur, opts, id + 'L', other);
  if (grid._html !== html) {
    const focused = grid.contains(document.activeElement) && document.activeElement.dataset.v;
    grid.innerHTML = grid._html = html;
    if (focused) grid.querySelector(`[data-v="${focused}"]`)?.focus({ preventScroll: true });
  }
  const tc = tcObj(cur);
  setText(id + 'D', TCAT[catOf(cur)] + ' · ' + tc.base / 60 + ' min' + (tc.inc ? ' + ' + tc.inc + ' s' : ''));
}
function netHowHTML(what) {
  if (NET.none && location.protocol !== 'file:') return '<div class="netHow">' + ic('wifi') + '<span><b>' + what + ' todavía no está disponible aquí.</b> Mientras tanto, puedes jugar contra la computadora o con los rivales de la clasificación.</span></div><button type="button" class="btn" data-go="cpu">' + ic('cpu') + 'Jugar contra la computadora</button>';
  const help = location.protocol === 'file:' ? 'Abre <b>Iniciar ajedrez.bat</b> en el computador y usa la dirección que aparece en la ventana. En el celular, conéctate a la misma red wifi.' : 'No se pudo conectar con el servidor. Vuelve a cargar la página cuando tengas conexión.';
  return '<div class="netHow">' + ic('wifi') + '<span><b>' + what + ' requiere conexión al servidor.</b> ' + help + '</span></div><button type="button" class="btn" data-go="cpu">' + ic('cpu') + 'Jugar contra la computadora</button>';
}
function netVariants(id, value, locked) {
  const el = $(id);
  if (!el.length) for (const k of VKEYS) el.add(new Option(VARS[k].name, k));
  if (el.value !== value) el.value = value;
  el.disabled = !!locked;
}
function renderNetPanel() {
  const m = PP.mode, live = netReady();
  if (!$('ppNet')) return;
  if (m !== 'cpu') netNeed();
  // En línea
  $('ppNetOff').hidden = NET.ok || !NET.probed;
  $('ppNetOn').hidden = !NET.ok;
  $('ppNetHero').hidden = !NET.ok;
  if (!NET.ok) $('ppNetOff').innerHTML = netHowHTML('Jugar en línea');
  else {
    setHTML('ppNetStat', netStatHTML());
    $('ppNetStat').hidden = !$('ppNetStat').innerHTML;
    setHTML('ppNetAv', profAvatar('lg'));
    setText('ppNetName', PROF?.alias || 'Invitado');
    tcGrid('ppNetTc', ON.tc, { live: !NET.seek, pool: id => ON.variant + '|' + id + '|' + (ON.rated ? 'r' : 'c') }, 'friend');
    netVariants('ppNetVar', ON.variant, NET.seek);
    document.querySelectorAll('#ppNetRated .opt').forEach(b => {
      const checked = (b.dataset.v === '1') === ON.rated;
      b.setAttribute('aria-checked', String(checked)); b.tabIndex = checked ? 0 : -1; b.disabled = !!NET.seek;
    });
    const score = myRating(ON.variant, ON.tc), cat = TCAT[catOf(ON.tc)];
    const label = score == null ? '<b>Sin clasificar</b> · ' + cat : '<b>' + score + '</b> Elo en ' + cat.toLowerCase();
    setHTML('ppNetMine', ON.rated ? label + (ON.variant !== 'standard' ? ' · ' + VARS[ON.variant].name : '') : 'Amistosa: tu Elo no cambia.');
  }
  // Con un amigo
  $('ppFrOff').hidden = NET.ok || !NET.probed;
  $('ppFrOn').hidden = !NET.ok;
  if (!NET.ok) $('ppFrOff').innerHTML = netHowHTML('Jugar con un amigo');
  else {
    tcGrid('ppFrTc', ON.ftc, { live: !NET.invite }, 'net');
    netVariants('ppFrVar', ON.fvariant, NET.invite);
    $('onInv').hidden = !NET.invite;
    if (NET.invite) { $('onInvUrl').value = NET.invite.url; $('onInvT').textContent = 'Reto amistoso · ' + tcShort(NET.invite.tc) + (NET.invite.variant !== 'standard' ? ' · ' + VARS[NET.invite.variant].name : ''); }
  }
  // Primary buttons
  $('bOnSeek').hidden = m !== 'net';
  $('bOnFriend').hidden = m !== 'friend';
  $('bOnSeek').disabled = NET.ok ? !live : true;
  $('bOnFriend').disabled = NET.ok ? !live : true;
  if (!NET.ok) { $('bOnSeek').hidden = $('bOnFriend').hidden = true; }
  const s = NET.seek, info = $('seekInfo');
  if (m === 'net' && s) {
    renderSeekTime(s);
    $('bOnSeek').classList.add('searching');
    $('bOnSeek').querySelector('use').setAttribute('href', '#i-close');
    info.hidden = false;
  } else {
    $('seekText').textContent = 'Buscar rival';
    $('bOnSeek').classList.remove('searching');
    $('bOnSeek').querySelector('use').setAttribute('href', '#i-bolt');
    info.hidden = !(m === 'net' && NET.ok && !live);
    if (!info.hidden) info.textContent = NET.replaced ? 'JaqueChess está abierta en otra pestaña.' : 'Conectando con el servidor…';
  }
  $('friendText').textContent = NET.invite ? navigator.share && isPhone() ? 'Compartir enlace' : 'Copiar enlace' : 'Crear enlace';
  $('bOnFriend').querySelector('use').setAttribute('href', NET.invite ? '#i-copy' : '#i-link');
  renderBotOffer();
  const dot = $('ppDot'); if (dot) dot.classList.toggle('on', live);
}
function renderSeekTime(s) {
  const secs = Math.floor((Date.now() - s.since) / 1000), rangeElo = Math.min(1200, 100 + 50 * Math.floor(secs / 3));
  const k = s.variant + '|' + s.tc + '|' + (s.rated ? 'r' : 'c'), others = Math.max(0, (NET.lobby?.pools?.[k] || 1) - 1);
  setText('seekText', 'Buscando rival · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + ' · Cancelar');
  const score = myRating(s.variant, s.tc);
  const range = score == null ? '' : ' · rivales entre ' + (score - rangeElo) + ' y ' + (score + rangeElo) + ' de Elo';
  setText('seekInfo', tcShort(s.tc) + ' ' + TCAT[catOf(s.tc)] + (s.variant !== 'standard' ? ' · ' + VARS[s.variant].name : '') + range + (others ? ' · ' + others + ' más ' + (others === 1 ? 'busca' : 'buscan') + ' este ritmo' : ''));
}
setInterval(() => { if (NET.seek && idle() && PP.mode === 'net' && ROUTE === 'jugar' && !document.hidden) { renderSeekTime(NET.seek); renderBotOffer(); } }, 1000);
// The server keeps the name it got in "hello": refresh it before seeking.
function netSyncName() {
  if (!NET.me || !PROF) return;
  const profile = { name: PROF.alias, country: countryForNetwork(PROF.country), av: PROF.av, col: PROF.col, photo: PROF.photo };
  if (Object.keys(profile).some(k => NET.me[k] !== profile[k])) {
    netHello();
    Object.assign(NET.me, profile);
  }
}
function startSeek() {
  if (compBusy()) return false;
  netSyncName();
  if (netSend({ t: 'seek', tc: ON.tc, variant: ON.variant, rated: ON.rated })) { NET.invite = null; NET.seek = { variant: ON.variant, tc: ON.tc, rated: ON.rated, rating: myRating(ON.variant, ON.tc), since: Date.now() }; renderNetPanel(); renderCards(); return true; }
  toast('Sin conexión con el servidor de JaqueChess.'); return false;
}
function cancelSeek() {
  if (!NET.seek && !NET.invite) return;
  if (!netSend({ t: 'cancel' })) { toast('Espera a que vuelva la conexión para cancelar.'); return; }
  NET.seek = NET.invite = null;
  renderNetPanel(); renderCards();
}
// Start searching from anywhere (Inicio, quick play): asks for a profile first.
function seekNow() {
  if (!NET.ok) { openNew('net'); return; }
  if (G && G.kind === 'online' && !G.over) { toast('Ya estás jugando una partida en línea.'); return; }
  if (NET.seek) return;
  if (!PROF) { openProf(() => { openNew('net'); startSeek(); }); return; }
  startSeek();
}
function saveOn() { S.onTc = ON.tc; S.onVar = ON.variant; S.onRated = ON.rated; S.frTc = ON.ftc; S.frVar = ON.fvariant; save('ajz-set', S); }
on('bOnSeek', 'click', () => { audioInit(); if (NET.seek) cancelSeek(); else seekNow(); });
on('bOnFriend', 'click', () => {
  audioInit();
  if (compBusy()) return;
  if (NET.invite) { copyInvite(true); return; }
  const send = () => { netSyncName(); netSend({ t: "challenge", tc: ON.ftc, variant: ON.fvariant, color: "r" }); };
  if (!PROF) openProf(() => { openNew("friend"); send(); }); else send();
});
function copyInvite(share = false) {
  const i = $('onInvUrl');
  if (share && navigator.share && isPhone()) { navigator.share({ title: 'JaqueChess', text: 'Te reto a una partida de ajedrez en JaqueChess.', url: i.value }).catch(e => { if (e.name !== 'AbortError') copyInvite(); }); return; }
  i.select();
  try { navigator.clipboard.writeText(i.value).then(() => toast('Enlace copiado. Envíalo a tu amigo.'), () => toast('Selecciona el enlace y cópialo.')); } catch (e) { try { document.execCommand('copy'); toast('Enlace copiado.'); } catch (x) {} }
}
on('bOnCopy', 'click', () => copyInvite());
on('bOnCancel', 'click', cancelSeek);
on('ppNetTc', 'click', e => { const b = e.target.closest('.tcO'); if (!b || b.disabled) return; ON.tc = b.dataset.v; saveOn(); renderNetPanel(); renderCards(); $('ppNetTc').querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); });
for (const id of ['ppNetTc', 'ppFrTc']) on(id, 'keydown', e => {
  // Flechas: izquierda y derecha recorren la fila; arriba y abajo saltan de fila (3 columnas).
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key], list = [...$(id).querySelectorAll('.tcO:enabled')];
  const i = list.indexOf(e.target);
  if (!step || i < 0) return;
  e.preventDefault();
  const b = list[Math.max(0, Math.min(list.length - 1, i + step))];
  b.click();
});
on('ppFrTc', 'click', e => { const b = e.target.closest('.tcO'); if (!b || b.disabled) return; ON.ftc = b.dataset.v; saveOn(); renderNetPanel(); renderCards(); $('ppFrTc').querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); });
on('ppNetVar', 'change', e => { ON.variant = e.target.value; saveOn(); renderNetPanel(); renderCards(); });
on('ppFrVar', 'change', e => { ON.fvariant = e.target.value; saveOn(); renderNetPanel(); renderCards(); });
on('ppNetRated', 'click', e => { const b = e.target.closest('.opt'); if (b && !b.disabled) { ON.rated = b.dataset.v === '1'; saveOn(); renderNetPanel(); renderCards(); } });

function renderNet() {
  const dot = $('ppDot'); if (dot) dot.classList.toggle('on', netReady());
  renderNetPanel();
  if (ROUTE === 'equipos') eqPaint();
  if (ROUTE === 'clasificacion' || ROUTE === 'progreso') renderRanked();
  if (ROUTE === 'inicio') renderHome();
  if (G && idle()) renderCards();
}
