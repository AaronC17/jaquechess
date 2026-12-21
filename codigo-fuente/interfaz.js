// ═════════════════════════════════════════════════════════════════════════════
// Interfaz: rutas y vistas, menú, panel de juego, formulario único «Jugar», Inicio,
// páginas secundarias, tarjeta de fin, coronación, barra de partida del celular y hojas.
// build.py lo inserta en app.js donde está /*INTERFAZ*/ (comparte su ámbito).
// ═════════════════════════════════════════════════════════════════════════════
const ROUTES = ['inicio', 'jugar', 'ejercicios', 'aprender', 'analizar', 'clasificacion', 'equipos', 'progreso'];
const ROUTE_ALIAS = { '': 'inicio', analisis: 'analizar', importar: 'analizar', ranking: 'clasificacion', equipo: 'equipos', teams: 'equipos', estadisticas: 'progreso', tablero: 'jugar', partida: 'jugar' };
// Cada vista tiene su propia dirección (/ejercicios/, /en/puzzles/…) y su título, para que los buscadores
// la indexen por separado: build.py pone los de este idioma desde paginas.json. Sin servidor (file:) o
// en las páginas de prueba (*.html) las vistas siguen en el # de la dirección.
const PAGINAS = /*PAGINAS*/{};
const WEB_PATHS = !!(window.jcSitio && jcSitio.web && PAGINAS.slugs);
const routeUrl = r => (PAGINAS.base || '/') + (r !== 'inicio' && PAGINAS.slugs?.[r] ? PAGINAS.slugs[r] + '/' : '');
function pathRoute(p) {
  const base = PAGINAS.base || '/';
  if (!PAGINAS.slugs || !p.startsWith(base)) return null;
  const seg = p.slice(base.length).split('/')[0];
  return !seg ? 'inicio' : Object.keys(PAGINAS.slugs).find(k => PAGINAS.slugs[k] === seg) || null;
}
// Archivos de la app (manifiesto, service worker, Stockfish) desde la raíz de su idioma, en cualquier sección.
const siteUrl = p => window.jcSitio ? jcSitio.url(p) : p;
// En Inicio se mantiene el título de la página (el que leen los buscadores, en su idioma).
const HOME_TITLE = PAGINAS.titulos?.inicio || document.title;
const TITLES = { inicio: 'Inicio', jugar: 'Jugar', ejercicios: 'Ejercicios', aprender: 'Aprender', analizar: 'Analizar', clasificacion: 'Clasificación', equipos: 'Equipos', progreso: 'Progreso' };
const LV_ELO = { principiante: 500, facil: 850, medio: 1250, dificil: 1750, maestro: 2200 };
let ROUTE = '', FIRST_ROUTE = true;
const SCROLLS = {};
// La posición guardada por el navegador puede pertenecer a otra vista o al tablero anterior.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const isPhone = () => window.innerWidth < 768;
// Al girar un teléfono el ancho puede superar el punto de corte del menú de escritorio.
const compactMatch = () => innerWidth < 880 || (innerWidth <= 1024 && (innerHeight <= 550 || innerHeight >= innerWidth || matchMedia('(pointer: coarse)').matches));
const tcShort = id => { const t = tcObj(id); return t.base ? (t.base / 60) + ' | ' + t.inc : 'Sin reloj'; };
const tcCatName = id => { const t = tcObj(id); return t.base ? TCAT[tcCat(t)] : 'Sin reloj'; };
const figHTML = s => esc(String(s || '')).replace(/[KQRBN]/g, c => '<span class="fg">' + FIG[c] + VS + '</span>');
const sanEs = s => String(s || '').replace(/[KQRBN]/g, c => ({ K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' })[c]);
const liveGame = () => !!(G && !idle() && G.mode === 'play' && !G.over);

// ───── Rutas
function parseRoute() {
  let h;
  try { h = decodeURIComponent(location.hash.slice(1)); } catch { h = WEB_PATHS ? '' : null; }
  if (h === null) return { r: 'inicio' };
  if (/^reto=/.test(h)) return { r: 'jugar', reto: h.slice(5) };
  const k = h.split(/[?&/]/)[0].toLowerCase();
  if (WEB_PATHS) {
    // Las direcciones viejas con # (/#ejercicios, /#importar…) abren su vista en su página.
    if (k && (ROUTES.includes(k) || Object.hasOwn(ROUTE_ALIAS, k))) return { r: ROUTES.includes(k) ? k : ROUTE_ALIAS[k], alias: k };
    const r = pathRoute(location.pathname.toLowerCase());
    return r ? { r } : { r: 'inicio', fix: true };
  }
  if (ROUTES.includes(k)) return { r: k };
  if (Object.hasOwn(ROUTE_ALIAS, k)) return { r: ROUTE_ALIAS[k], alias: k };
  return { r: 'inicio' };
}
function go(r, opts) {
  if (WEB_PATHS) {
    const url = routeUrl(r);
    if (location.pathname === url && !location.hash) { showRoute(r, opts || {}); return; }
    NAVOPTS = opts || null;
    history.pushState(null, '', url + (r === ROUTE ? location.search : ''));
    onRoute();
    return;
  }
  if (location.hash === '#' + r) { showRoute(r, opts || {}); return; }
  NAVOPTS = opts || null;
  location.hash = r;
}
// Un mismo cambio puede avisar dos veces (popstate y hashchange): se atiende una.
let NAVOPTS = null, ROUTE_AT = '';
function onRoute() {
  const here = location.pathname + location.search + location.hash;
  if (here === ROUTE_AT && !NAVOPTS) return;
  const p = parseRoute(), opts = NAVOPTS || {};
  NAVOPTS = null;
  // Al salir de la partida terminada se cierra su tarjeta de fin.
  if (endState && p.r !== 'jugar') closeEnd(false);
  if (p.alias || p.fix) {
    history.replaceState(null, '', WEB_PATHS ? routeUrl(p.r) + location.search : location.pathname + location.search + '#' + p.r);
    if (p.alias === 'importar') opts.focus = 'importCard';
  }
  ROUTE_AT = location.pathname + location.search + location.hash;
  // Un enlace pegado en esta misma pestaña solo cambia el hash.
  NET.code = p.reto || '';
  showRoute(p.r, opts);
  if (p.reto !== undefined) {
    if (!/^[a-f0-9]{8}$/i.test(NET.code)) {
      NET.code = '';
      toast('El enlace está incompleto. Pide a tu amigo que vuelva a enviarlo.');
      return;
    }
    PP.mode = 'friend';
    if (!liveGame()) { toLobby(); PANEL.tab = 'jugar'; render(); }
    acceptChallenge();
  }
}
// La sección marcada en el menú y en las pestañas. Un ejercicio se resuelve en el tablero de Jugar,
// pero pertenece a Ejercicios: mientras dura, queda marcada esa pestaña.
let NAVCUR = '';
function markNav() {
  const r = ROUTE === 'jugar' && G?.mode === 'puzzle' && !G.puz?.retry ? 'ejercicios' : ROUTE;
  if (r === NAVCUR) return;
  NAVCUR = r;
  document.querySelectorAll('a[data-route]').forEach(a => { if (a.dataset.route === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const inMore = !!$('mMore').querySelector('[aria-current=page]');
  for (const id of ['bMore', 'bRailMore']) $(id).classList.toggle('current', inMore);
}
function showRoute(r, opts) {
  const prev = ROUTE;
  if (prev && prev !== r) SCROLLS[prev] = window.scrollY;
  ROUTE = r;
  if (prev === 'inicio' && r !== prev) syncDemo();
  if (prev !== r) {
    if (prev === 'jugar' && PROMO) resolvePromotion(0);
    syncLocalPlay();
  }
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== r; });
  $('main').dataset.route = r;
  markNav();
  document.title = PAGINAS.titulos?.[r] || (r === 'inicio' ? HOME_TITLE : TITLES[r] + ' · JaqueChess');
  if (WEB_PATHS) setCanonical(r);
  if (!$('mMore').hidden || (prev !== r && document.querySelector('.modal:not([hidden])'))) closeModals(true);
  updateChrome();
  enterView(r, opts);
  if (prev !== r) window.scrollTo(0, opts.keepScroll ? window.scrollY : r === 'jugar' ? 0 : SCROLLS[r] || 0);
  if (opts.setup) {
    $('ppScroll').scrollTop = $('paneJugar').scrollTop = 0;
    if (idle()) window.scrollTo(0, 0);
  }
  if (opts.setup && !idle()) requestAnimationFrame(() => {
    if (ROUTE !== 'jugar' || PANEL.tab !== 'jugar' || LAY === 'side') return;
    $('panel').scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  });
  if (opts.focus && $(opts.focus)) $(opts.focus).focus({ preventScroll: false });
  else if (!FIRST_ROUTE && prev !== r && !opts.noFocus) { const h = document.querySelector('.view[data-view="' + r + '"] h1'); if (h) h.focus({ preventScroll: true }); }
  FIRST_ROUTE = false;
}
function enterView(r, opts) {
  // Stockfish se prepara al entrar a jugar o a analizar: la primera nota llega sin esperar a que cargue.
  if (r === 'jugar' || r === 'analizar') setTimeout(sfInit, 400);
  if (r === 'inicio') renderHome();
  else if (r === 'jugar') {
    sizeBoard();
    if (G.analysisPending) {
      G.analysisPending = false; activeList = null;
      renderBadges(); renderWin(); renderCoach(); renderAnalysis();
    }
    if (!idle()) { renderSheet(); scheduleGraph(); pump(); }
  }
  else if (r === 'ejercicios') renderPuzzles();
  else if (r === 'aprender' && !$('pgrid').firstChild) renderLearn();
  else if (r === 'analizar') renderAnaPage(opts.focus === 'importCard');
  else if (r === 'clasificacion') { netNeed(); renderRanked(); requestAnimationFrame(drawEloChart); }
  else if (r === 'equipos') { netNeed(); renderEquipos(); }
  else if (r === 'progreso') renderStats();
}
// Dirección canónica y descripción de la vista abierta (al compartir la página se usa la canónica).
function setCanonical(r) {
  const c = document.querySelector('link[rel=canonical]'), d = document.querySelector('meta[name=description]');
  if (c && PAGINAS.sitio) c.href = PAGINAS.sitio + routeUrl(r);
  if (d && PAGINAS.descripciones?.[r]) d.content = PAGINAS.descripciones[r];
}
// Ruta de un enlace propio: «/ejercicios/», «/en/puzzles/» o el «#ejercicios» de antes.
function linkRoute(a) {
  const h = a.getAttribute('href') || '';
  if (h[0] === '#') { const k = h.slice(1).toLowerCase(); return ROUTES.includes(k) ? k : k && Object.hasOwn(ROUTE_ALIAS, k) ? ROUTE_ALIAS[k] : null; }
  return h[0] === '/' && h[1] !== '/' ? pathRoute(h.split(/[?#]/)[0].toLowerCase()) : null;
}
// En el celular, durante una partida en vivo no hay barra superior ni pestañas: solo la barra de la partida.
function updateChrome() {
  // Evitar que la barra de navegación empuje el tablero en plena última jugada.
  const ending = G?.over && G.mode === 'play' && $('shell').classList.contains('live') && (!G.recorded || moveRemaining() || !$('mEnd').hidden || G.endPending);
  // Revisión en el celular (partida terminada, importada o un estudio): la misma pantalla que al jugar,
  // con el tablero, el entrenador y Atrás/Adelante a la vista sin desplazarse.
  const review = !!G && !idle() && G.mode !== 'puzzle' && !liveGame() && !ending && G.ucis.length > 0;
  const lv = ROUTE === 'jugar' && compactMatch() && (liveGame() || !!ending || review);
  if (!$('mGame').hidden && (!lv || (!liveGame() && !review))) closeModals(true);
  $('shell').classList.toggle('live', lv);
  $('shell').classList.toggle('review', lv && review);
  $('gamebar').hidden = !lv;
  markNav();
  coachAvatar();
}

// ───── Menú lateral, perfil y apariencia
function railState() {
  renderRailSolved();
  document.querySelectorAll('.rail [data-tip]:not([aria-label])').forEach(el => el.setAttribute('aria-label', el.dataset.tip));
  const mini = !!S.rail;
  document.documentElement.dataset.rail = mini ? 'mini' : 'full';
  const b = $('bCollapse');
  b.setAttribute('aria-expanded', String(!mini));
  b.querySelector('span').textContent = mini ? 'Desplegar menú' : 'Plegar menú';
  b.dataset.tip = mini ? 'Desplegar menú' : 'Plegar menú';
  b.setAttribute('aria-label', b.dataset.tip);
  b.querySelector('use').setAttribute('href', mini ? '#i-expand' : '#i-collapse');
}
function renderRailSolved() {
  const badge = $('railSolved'), link = badge.parentElement;
  badge.hidden = !PZ.size;
  badge.textContent = PZ.size + '/' + PUZ.length;
  link.dataset.tip = PZ.size ? 'Ejercicios · ' + badge.textContent : 'Ejercicios';
  link.setAttribute('aria-label', link.dataset.tip);
}
function themeNow() { return S.appearance === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : S.appearance; }
function renderThemeBtn() {
  const dark = themeNow() === 'dark', label = dark ? 'Apariencia clara' : 'Apariencia oscura';
  $('bTheme').querySelector('use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
  $('bThemeL').textContent = label; $('bTheme').dataset.tip = label; $('bTheme').setAttribute('aria-label', label);
  $('bMoreThemeL').textContent = 'Apariencia';
  $('bMoreThemeV').textContent = S.appearance === 'system' ? 'Sistema' : dark ? 'Oscura' : 'Clara';
  $('bMoreTheme').querySelector('use').setAttribute('href', dark ? '#i-moon' : '#i-sun');
}
function toggleTheme() { S.appearance = themeNow() === 'dark' ? 'light' : 'dark'; save('ajz-set', S); applyAppearance(); }
function renderHeaderChip() {
  const nr = netBestRating();
  const name = PROF ? PROF.alias : 'Invitado';
  const action = PROF ? 'Editar perfil' : 'Crear perfil';
  const sub = nr ? 'En línea ' + nr.r : RT ? 'Elo vs. CPU ' + eloTx(RT) : PROF && NET.me ? 'Sin clasificar' : action;
  $('bProf').innerHTML = profAvatar('xs') + '<span class="pcT"><b>' + esc(name) + '</b> <small>' + esc(sub) + '</small></span>';
  $('bProf').setAttribute('aria-label', name + (sub === action ? '' : ' ' + sub) + '. ' + action);
  $('bProf').dataset.tip = action;
  $('bProfTop').innerHTML = profAvatar('xs');
  $('bProfTop').setAttribute('aria-label', name + '. ' + action);
}
function netBestRating() {
  if (!NET.me) return null;
  let best = null;
  for (const k in NET.ratings) { const r = NET.ratings[k]; if (r && r.n && (!best || r.n > best.n)) best = r; }
  return best;
}

// ───── Hojas y ventanas: en el celular se cierran deslizando hacia abajo.
function sheetDrag(box) {
  const head = box.querySelector('.mHead'), grab = box.querySelector('.grab');
  let y0 = 0, dy = 0, on = false, pid = 0;
  const start = e => { if (!isPhone() || e.target.closest('button, a, input, select')) return; on = true; y0 = e.clientY; dy = 0; pid = e.pointerId; try { e.currentTarget.setPointerCapture(pid); } catch (x) {} box.style.transition = 'none'; };
  const move = e => { if (!on) return; dy = Math.max(0, e.clientY - y0); box.style.transform = 'translateY(' + dy + 'px)'; };
  const end = () => { if (!on) return; on = false; box.style.transition = ''; box.style.transform = ''; if (dy > 80) { if (box.closest('#mEnd')) closeEnd(); else closeModals(); } };
  for (const el of [head, grab]) if (el) { el.addEventListener('pointerdown', start); el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); }
}
let LASTFOCUS = null;
function modalBackground() { return [$('shell'), $('skip')]; }
function openModal(id) {
  if (PROMO) resolvePromotion(0);
  if ((!$('mGame').hidden && id !== 'mGame') || (!$('mProf').hidden && id !== 'mProf')) closeModals(true);
  if (!$('mOpts').hidden) resetSheetConfirm();
  if (!document.querySelector('.modal:not([hidden])')) LASTFOCUS = document.activeElement;
  document.querySelectorAll('.modal').forEach(m => { m.hidden = m.id !== id; });
  if (id !== 'mProf') modalBackground().forEach(el => { el.inert = true; });
  const dialog = $(id);
  if (id === 'mProf') watchProfileViewport(true);
  const body = dialog.querySelector('.mBody');
  if (body) body.scrollTop = 0;
  const f = id === 'mGame' ? $('tabPartida') : id === 'mProf' ? (isPhone() || PROF ? $('pfSteps').firstElementChild : $('pfAlias')) :
    [...dialog.querySelectorAll('[aria-checked=true], .opt[aria-pressed=true]')].find(el => !el.disabled && el.getClientRects().length) ||
    dialog.querySelector('.mBody button, .mBody input, .mBody select, .mBody a') || dialog.querySelector('button');
  f?.focus({ preventScroll: true });
  if (id === 'mProf') {
    // El fondo ya queda cubierto y Tab se limita al diálogo. Evita propagar
    // inert por todas las piezas y diagramas al abrir el perfil.
    modalBackground().forEach(el => el.setAttribute('aria-hidden', 'true'));
  }
}
document.addEventListener('focusin', e => {
  if (!$('mProf').hidden && !e.target.closest('#mProf')) {
    const target = $('pfCountryPicker').hidden ? $('mProf').querySelector('.mact:not([hidden]) button') : $('pfCountrySearch');
    target?.focus({ preventScroll: true });
  }
});
function closeModals(quiet) {
  const shown = document.querySelector('.modal:not([hidden])');
  if (!$('mEnd').hidden && !shown) { closeEnd(); return; }
  if (!shown) return;
  if (shown.id === 'mOpts') resetSheetConfirm();
  if (shown.id === 'mProf') {
    watchProfileViewport(false);
    closeCountryPicker();
    PF.resize?.cancel();
    PFNEXT = null;
    modalBackground().forEach(el => el.removeAttribute('aria-hidden'));
    resetPhotoEditor();
  }
  shown.hidden = true;
  modalBackground().forEach(el => { el.inert = false; });
  if (shown.id === 'mGame') {
    $('app').insertBefore($('panel'), $('gamebar'));
    PANEL.tab = 'partida';
    renderPanel();
    renderSheet();
  }
  if (quiet) { LASTFOCUS = null; return; }
  if (LASTFOCUS?.isConnected && !LASTFOCUS.closest('[hidden]')) LASTFOCUS.focus({ preventScroll: true });
  LASTFOCUS = null;
}
function keepDialogFocus(e, dialog) {
  if (e.key !== 'Tab') return;
  const items = Array.from(dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex]')).filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
  const index = items.indexOf(document.activeElement), next = index + (e.shiftKey ? -1 : 1);
  if (index >= 0 && next >= 0 && next < items.length) return;
  e.preventDefault();
  items[e.shiftKey ? items.length - 1 : 0]?.focus();
}
document.querySelectorAll('.modal').forEach(m => {
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) closeModals(); });
  sheetDrag(m.querySelector('.mbox'));
});

// ───── Formulario único «Jugar»: computadora, en línea o con un amigo.
const PP = { mode: ['cpu', 'net', 'friend'].includes(S.mode) ? S.mode : 'cpu', tcOpen: {} };
function tcPickHTML(kind, cur, opts) {
  opts = opts || {};
  const live = opts.live !== false, L = NET.lobby;
  const rows = [['bala', 'Bala'], ['blitz', TCAT.blitz], ['rapida', 'Rápida'], ['clasica', 'Clásica']];
  let h = '';
  for (const [cat, name] of rows) {
    const list = TCS.filter(t => t.base && tcCat(t) === cat);
    h += '<div class="tcRow"><span class="tcCat">' + name + '</span><div class="tcChips">' + list.map(t => {
      const n = opts.pool && L && L.pools ? L.pools[opts.pool(t.id)] || 0 : 0;
      return '<button type="button" class="tcO" role="radio" data-v="' + t.id + '" aria-checked="' + (cur === t.id) + '"' + (live ? '' : ' disabled') + ' aria-label="' + tcShort(t.id) + ' (' + t.base / 60 + ' minutos más ' + t.inc + ' segundos por jugada, ' + name + (n ? ', ' + n + ' esperando' : '') + ')">' + tcShort(t.id) + (n ? '<small>' + n + ' esperando</small>' : '') + '</button>';
    }).join('') + '</div></div>';
  }
  if (opts.none) h += '<div class="tcRow"><span class="tcCat">Sin reloj</span><div class="tcChips"><button type="button" class="tcO" role="radio" data-v="none" aria-checked="' + (cur === 'none') + '" aria-label="Sin reloj">∞</button></div></div>';
  return h;
}
function tcPick(el, kind, cur, opts) {
  // Collapsed by default: one row with the current pace; tap to see every pace.
  const open = !!PP.tcOpen[kind];
  let sum = el.querySelector('.tcSum');
  if (!sum) {
    el.innerHTML = '<button type="button" class="tcSum" data-sum="' + kind + '" aria-controls="' + el.id + 'Options"><b></b> <span></span><svg class="i" aria-hidden="true"><use href="#i-chevron"/></svg></button><div id="' + el.id + 'Options" class="tcChoices" role="radiogroup" aria-label="Ritmo"></div>';
    sum = el.firstElementChild;
  }
  sum.setAttribute('aria-expanded', String(open));
  const tc = tcObj(cur);
  sum.querySelector('b').textContent = tc.base && kind === 'cpu' && !open ? (tc.inc ? tc.name : tc.base / 60 + ' min') : tcShort(cur);
  const detail = tc.base ? tcCatName(cur) + ' · ' + tc.base / 60 + ' min' + (tc.inc ? ' + ' + tc.inc + ' s por jugada' : '') : '';
  sum.querySelector('span').textContent = detail;
  sum.title = detail;
  // El nombre accesible repite lo que se ve en el botón (cifras y detalle) después de «Ritmo:».
  sum.setAttribute('aria-label', 'Ritmo: ' + sum.querySelector('b').textContent + (detail ? ', ' + detail : ''));
  const choices = sum.nextElementSibling;
  choices.hidden = !open;
  if (open) {
    const html = tcPickHTML(kind, cur, opts);
    if (choices._html !== html) {
      const focused = choices.contains(document.activeElement) && document.activeElement.dataset.v;
      choices.innerHTML = choices._html = html;
      if (focused) choices.querySelector(`[data-v="${focused}"]`)?.focus({ preventScroll: true });
    }
  }
}
function renderLevels() {
  const list = $('ppLevel');
  if (!list.childElementCount) list.innerHTML = LKEYS.map((k, i) =>
    '<button type="button" class="lvO" role="radio" data-v="' + k + '">' +
    '<span class="mp w" aria-hidden="true">' + glyph(i + 1) + '</span><span class="sug" hidden></span><span class="lvE">' + (k === 'principiante' ? 'Inicial' : LEVELS[k].name) + '</span></button>').join('');
  for (const b of list.children) {
    const k = b.dataset.v, selected = S.level === k, suggested = !selected && SUG === k;
    b.setAttribute('aria-checked', String(selected));
    b.tabIndex = selected ? 0 : -1;
    b.title = LEVELS[k].name + (suggested ? ' · Nivel sugerido' : '');
    b.setAttribute('aria-label', b.title + ', Elo aproximado ' + LV_ELO[k]);
    b.querySelector('.sug').hidden = !suggested;
  }
  const desc = $('ppLevelDesc'), text = LEVELS[S.level].desc;
  $('ppLevelName').textContent = LEVELS[S.level].name;
  $('ppLevelElo').textContent = '≈ ' + LV_ELO[S.level] + ' Elo';
  if (desc.textContent !== text) desc.textContent = text;
}
function renderPlayPanel() {
  const m = PP.mode, ss = idle() ? savedSession : parkedGame();
  for (const [id, k] of [['ppTabCpu', 'cpu'], ['ppTabNet', 'net'], ['ppTabFriend', 'friend']]) { $(id).setAttribute('aria-selected', String(m === k)); $(id).tabIndex = m === k ? 0 : -1; }
  $('ppCpu').hidden = m !== 'cpu'; $('ppNet').hidden = m !== 'net'; $('ppFriend').hidden = m !== 'friend';
  // Resume card: an unfinished game, review or puzzle.
  $('ppResume').hidden = !ss;
  if (ss) {
    const open = ss.mode === 'play' && !ss.over;
    $('ppResumeT').textContent = ss.mode === 'review' ? 'Volver al análisis' : ss.mode === 'puzzle' ? ss.puz.solved ? 'Ver ejercicio resuelto' : 'Continuar ejercicio' : open ? 'Continuar partida' : 'Ver última partida';
    $('ppResumeS').textContent = sessionLine(ss);
    $('ppResumeW').hidden = !open || m !== 'cpu';
    $('ppResumeW').textContent = ratedStarted(ss) ? 'Si empiezas otra partida, el reto contará como derrota.' : 'Una partida nueva reemplazará la actual.';
    $('ppResMini').innerHTML = sessionMini(ss);
  }
  // Computer
  renderLevels();
  tcPick($('ppTc'), 'cpu', S.tc, { none: true });
  document.querySelectorAll('#ppColor .opt').forEach(x => {
    x.setAttribute('aria-checked', String(x.dataset.v === S.color));
    x.tabIndex = x.dataset.v === S.color ? 0 : -1;
  });
  if (!$('ppVar').length) for (const k of VKEYS) if (k !== 'atomic') $('ppVar').add(new Option(VARS[k].name, k));
  $('ppVar').value = S.variant;
  $('ppVarHelp').hidden = S.variant === 'standard';
  $('ppVarHelp').textContent = VARS[S.variant].desc;
  $('ppAids').hidden = !fullAnalysis(S);
  $('ppAidCoach').checked = !!S.learn;
  $('ppAidEval').checked = !!(S.live && S.bar);
  // Footer: one primary button for the chosen mode.
  const gameOn = !idle() && G.mode === 'play' && !G.over;
  const warn = gameOn && m === 'cpu' ? (G.comp ? (G.comp.type === 'placement' ? 'La nivelación quedará sin terminar. Podrás repetirla cuando quieras.' : ratedStarted(G) ? 'Si empiezas otra partida, el reto contará como derrota.' : 'El reto actual se anulará.') : G.ucis.length ? 'La partida actual quedará sin terminar y no contará en tus estadísticas.' : '') : '';
  $('newWarn').hidden = !warn; $('newWarn').textContent = warn;
  $('bQuickStart').hidden = m !== 'cpu';
  const start = gameOn || (ss?.mode === 'play' && !ss.over) ? 'Empezar otra partida' : 'Jugar';
  $('startText').textContent = start === 'Jugar' ? 'Jugar · ' + LEVELS[S.level].name : start;
  // El nombre accesible empieza por el texto visible («Jugar · Fácil»), así funciona también al dictar.
  $('bQuickStart').setAttribute('aria-label', (start === 'Jugar' ? 'Jugar · ' : start + ' · ') + LEVELS[S.level].name + ' contra la computadora: ' + (S.tc === 'none' ? 'sin reloj' : tcShort(S.tc)) + ', ' + (S.color === 'w' ? 'blancas' : S.color === 'b' ? 'negras' : 'color al azar') + ', ' + VARS[S.variant].name);
  renderNetPanel();
}
function sessionLine(s) {
  if (!s) return '';
  if (s.mode === 'puzzle') return s.puz && s.puz.retry ? 'Practica tus errores' : 'Ejercicio · ' + (s.puz ? s.puz.title : '');
  if (s.mode === 'review' && s.title) return s.kind === 'import' ? s.title : 'Contra ' + s.title;
  const who = s.kind === 'import' ? 'Partida importada' : s.kind === 'online' ? 'En línea' : s.comp ? (s.comp.type === 'placement' ? 'Partida de nivelación' : s.comp.type === 'bot' ? 'Bot · ' + s.comp.rival.name : 'Reto contra ' + s.comp.rival.name) : 'Computadora · ' + (LEVELS[s.level] || LEVELS.medio).name;
  const n = Math.ceil((s.ucis || []).length / 2);
  return [who, s.tc && s.tc !== 'none' && s.tc, s.variant !== 'standard' && VARS[s.variant]?.name, n && n + (n === 1 ? '\u00a0jugada' : '\u00a0jugadas')].filter(Boolean).join(' · ');
}
const MINIS = new Map();
let diagramEngine;
// La reconstrucción usa un motor aparte. Solo el visor necesita las posiciones intermedias.
function replaySession(s, frames) {
  const r = diagramEngine ||= createEngine();
  r.load(s.fen0 || START, s.variant || 'standard');
  const moves = Array.isArray(s.ucis) ? s.ucis : String(s.ucis || '').split(' ').filter(Boolean);
  let number;
  if (frames) {
    const fen = r.fen();
    number = parseInt(fen.split(' ').at(-1), 10);
    frames.push({ fen, label: 'Inicio' });
  }
  for (const u of moves) {
    const m = r.legal().find(x => r.uci(x) === u);
    if (!m) throw new Error('Jugada no válida');
    const label = frames && number + (r.turn() === 1 ? '. ' : '… ') + sanEs(r.san(m));
    r.make(m);
    if (frames) {
      frames.push({ fen: r.fen(), label, u });
      if (r.turn() === 1) number++;
    }
  }
  return r.fen();
}
function fenOfSession(s) {
  const key = (s.fen0 || START) + '|' + (s.variant || 'standard') + '|' + (Array.isArray(s.ucis) ? s.ucis.join(' ') : s.ucis);
  if (MINIS.has(key)) return MINIS.get(key);
  let fen = s.fen0 || START;
  try { fen = replaySession(s); } catch (e) {}
  if (MINIS.size >= 64) MINIS.delete(MINIS.keys().next().value);
  MINIS.set(key, fen);
  return fen;
}
function sessionMini(s) { return miniBoard(fenOfSession(s), s.me === -1); }
function setMode(m) {
  PP.mode = m; S.mode = m; save('ajz-set', S);
  renderPlayPanel(); syncLobby();
}
// Sin partida, el tablero adelanta la que se va a jugar: contra la computadora se ve desde tu color;
// en línea y con un amigo el color se sortea, así que se ve desde las blancas.
const lobbyMe = () => PP.mode === 'cpu' && S.color === 'b' ? -1 : 1;
function syncLobby() {
  if (!idle()) return;
  const me = lobbyMe();
  if (G.me !== me) { G.me = me; G.flip = me < 0; render(); } else renderCards();
}
// El formulario «Jugar» solo se muestra sin partida en el tablero. Una partida local sin terminar
// queda aparcada (setup la guarda) y el formulario ofrece continuarla; si había una partida terminada,
// una revisión o un ejercicio, se ofrece volver a ella.
function toLobby() {
  if (!G || idle()) return;
  const prev = !G.study && !G.puz?.retry && !(G.kind === 'online' && !G.over) ? savedGame(serialize()) : null;
  setup(newG({ mode: 'idle', me: lobbyMe() }), []);
  if (prev && !parkedGame()) savedSession = prev;
}
// «Nueva partida». Con una partida en línea o un reto con Elo en marcha no hay formulario:
// compBusy lo explica y lleva a esa partida.
function openNew(mode) {
  if (liveGame() && compBusy()) return;
  if (mode) PP.mode = mode;
  toLobby();
  PANEL.tab = 'jugar';
  go('jugar', { setup: true });
  render();
}
// La partida en curso, en la pestaña Partida y en la última jugada.
function goGame() {
  PANEL.tab = 'partida';
  if (G.view !== G.ucis.length) setView(G.ucis.length, false);
  if (ROUTE === 'jugar') { renderPanel(); window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
  else go('jugar', { noFocus: true });
}
// «Jugar» del menú y de la barra inferior: vuelve a la partida que esté en curso o pendiente;
// si no hay ninguna, abre el formulario.
function playButton() {
  audioInit();
  if (liveGame()) { goGame(); return; }
  if (idle() && parkedGame()) { go('jugar', { noFocus: true }); resumeGame(); return; }
  openNew();
}
function openOnline() {
  if (!NET.seek) {
    const cat = ($('rkNet').dataset.key || 'standard:blitz').split(':')[1];
    ON.variant = 'standard';
    ON.rated = true;
    if (catOf(ON.tc) !== cat) ON.tc = { bala: '1+0', blitz: '5+0', rapida: '10+0', clasica: '30+0' }[cat];
    saveOn();
  }
  openNew('net');
}

// ───── Panel de juego: pestañas Jugar · Partida · Análisis
const PANEL = { tab: 'jugar', key: '' };
// Sin partida: solo el formulario «Jugar». Con una partida (en curso o terminada), una revisión o
// un ejercicio: «Partida» y «Análisis» (los ejercicios no tienen análisis).
function panelEnabled() {
  const none = idle();
  return { jugar: none, partida: !none, analisis: !none && G.mode !== 'puzzle' };
}
function renderPanel() {
  // Al empezar una partida se abre «Partida»; al terminar, también, para ver el resultado.
  const key = idle() ? 'idle' : G.id + ':' + G.mode + (G.mode === 'play' && G.over ? ':fin' : '');
  if (key !== PANEL.key) { PANEL.key = key; PANEL.tab = idle() ? 'jugar' : 'partida'; }
  const en = panelEnabled();
  if (!en[PANEL.tab]) PANEL.tab = ['partida', 'jugar', 'analisis'].find(t => en[t]) || 'jugar';
  let count = 0;
  for (const [t, tab, pane] of [['jugar', 'tabJugar', 'paneJugar'], ['partida', 'tabPartida', 'panePartida'], ['analisis', 'tabAnalisis', 'paneAnalisis']]) {
    const on = PANEL.tab === t;
    $(tab).setAttribute('aria-selected', String(on)); $(tab).tabIndex = on ? 0 : -1; $(tab).disabled = $(tab).hidden = !en[t];
    $(pane).hidden = !on;
    if (en[t]) count++;
  }
  $('gtabs').hidden = count < 2;
  $('setupHead').hidden = !idle();
  $('v-jugar').classList.toggle('guided', !!G.study && PANEL.tab === 'analisis');
  if (PANEL.tab === 'jugar') renderPlayPanel();
}
function setTab(t, focus) {
  if (!panelEnabled()[t]) return;
  PANEL.tab = t; renderPanel();
  if (t === 'jugar') $('ppScroll').scrollTop = $('paneJugar').scrollTop = 0;
  if (t === 'partida') { renderSheet(); scheduleCenter(); }
  if (t === 'analisis') renderAnalysis();
  if (focus) $({ jugar: 'tabJugar', partida: 'tabPartida', analisis: 'tabAnalisis' }[t]).focus();
}

// ───── Barras de los jugadores
function avatarFor(color) {
  if (G.study) return '<div class="av studyPlayer"><span class="mp ' + (color === 1 ? 'w' : 'k') + '">' + glyph(6 * color) + '</span></div>';
  const isMe = color === G.me, R = G.comp && G.comp.rival, O = G.kind === 'online' && G.online;
  if (isMe) return profAvatar('card');
  if (R) return rivAvatar(R, 'card');
  if (O) return playerAvatar(O.opp, 'card');
  if (G.mode === 'review' && G.kind === 'play' && G.title) {
    const match = H.find(h => h.id === G.id);
    const rival = (match?.cmp === 'rated' || match?.cmp === 'bot') && RIVALS.find(r => r.name === match.riv);
    return rival ? rivAvatar(rival, 'card') : playerAvatar({ name: G.title, ...match?.avatar }, 'card');
  }
  return '<div class="av cpu">' + ic(G.kind === 'play' ? 'cpu' : 'board') + '</div>';
}
// Sin partida, las barras adelantan la que se va a jugar con lo elegido en el formulario:
// rival, nivel o Elo, tu color (o «Color al azar») y los dos relojes con el ritmo (nada si es sin reloj).
function idleBarHTML(top) {
  const m = PP.mode, tc = m === 'cpu' ? S.tc : m === 'net' ? ON.tc : ON.ftc, base = tcObj(tc).base;
  const clock = base ? '<div class="clock idle" title="Ritmo ' + tcObj(tc).name + '">' + fmtClock(base * 1000) + '</div>' : '';
  const variant = m === 'cpu' ? S.variant : m === 'net' ? ON.variant : ON.fvariant;
  if (!top) {
    const rating = m === 'cpu' ? (RT ? eloTx(RT) : '') : m === 'net' && NET.me ? myRating(ON.variant, ON.tc) : '';
    const side = m === 'cpu' && S.color !== 'r' ? 'Juegas con ' + (S.color === 'b' ? 'negras' : 'blancas') : 'Color al azar';
    return profAvatar('card') + '<div class="pinfo"><div class="pname"><span class="nm">' + esc(PROF ? PROF.alias : 'Tú') + '</span>' + (rating ? '<span class="prt">' + rating + '</span>' : '') + '</div><div class="pcap">' + side + '</div></div>' + clock;
  }
  const extra = variant !== 'standard' ? ' · ' + VARS[variant].name : '';
  if (m === 'cpu') return '<div class="av cpu">' + ic('cpu') + '</div><div class="pinfo"><div class="pname"><span class="nm">Computadora</span><span class="prt">≈ ' + LV_ELO[S.level] + '</span></div><div class="pcap">Nivel ' + LEVELS[S.level].name + extra + '</div></div>' + clock;
  const cap = m === 'friend' ? (NET.invite ? 'Esperando a que abra tu enlace' : 'Recibe tu enlace') : NET.seek ? 'Buscando rival…' : (ON.rated ? 'Con Elo' : 'Amistosa') + extra;
  return '<div class="av">' + ic(m === 'friend' ? 'users' : 'globe') + '</div><div class="pinfo"><div class="pname"><span class="nm">' + (m === 'friend' ? 'Tu amigo' : 'Rival en línea') + '</span></div><div class="pcap">' + cap + '</div></div>' + clock;
}
function updateCard(bar, color) {
  if (idle()) {
    const h = idleBarHTML(color !== G.me);
    if (bar._html !== h) bar.innerHTML = bar._html = h;
    return;
  }
  const sn = G.snaps[G.view], isMe = color === G.me, L = lb();
  const R = G.comp && G.comp.rival, O = G.kind === 'online' && G.online;
  let rating = '';
  if (O) rating = String((isMe ? O.mine : O.opp).rating ?? '');
  else if (isMe && RT && G.kind === 'play' && G.comp && G.comp.type !== 'bot') rating = eloTx(RT);
  else if (R) rating = String(R.elo);
  else if (!isMe && G.kind === 'play' && !G.comp && G.mode !== 'review') rating = '≈ ' + LV_ELO[G.level];
  const diff = material(sn.b) * color;
  let line = (G.variant === 'crazyhouse' ? pocketHTML(sn.pk, color) : G.fen0 === START && G.variant !== 'atomic' ? capturedHTML(sn.b, color) : '') + (G.variant === 'threecheck' ? '<span class="ckc" title="Jaques dados">' + (sn.ck ? sn.ck[color > 0 ? 0 : 1] : 0) + ' de 3 jaques</span>' : '') + (diff > 0 ? '<span class="pdiff">+' + diff + '</span>' : '');
  if (!line && G.study) line = sn.t === color && !(G.over && live()) ? '<span>Juegan ahora</span>' : '';
  else if (!line && !isMe && !O && !G.comp && G.kind === 'play' && !G.title) {
    line = '<span class="cpuLevel"><span>Nivel </span>' + LEVELS[G.level].name + '<span> · ' + colName(color) + '</span></span>';
  } else if (!line) line = '<span>' + esc(isMe ? (G.mode === 'puzzle' ? 'Juegas con ' + colName(color) : cap1(colName(color))) : O ? (countryName(O.opp.country) || cap1(colName(color))) : R ? countryName(R.country) + ' · Computadora' : G.comp ? 'Nivelación · ' + colName(color) : cap1(colName(color))) + '</span>';
  if (!isMe && O && O.goneAt && !G.over) {
    const left = Math.max(0, Math.ceil((O.goneAt + O.claimMs - Date.now()) / 1000));
    line = '<span class="pnote">' + (left ? 'Sin conexión · ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Sin conexión') + '</span>';
  }
  const dot = O && !isMe ? '<span class="net' + (O.goneAt ? ' off' : '') + '" title="' + (O.goneAt ? 'Sin conexión' : 'Conectado') + '"></span>' : '';
  let ck = '';
  if (G.clock) ck = '<div class="clock" data-c="' + (color > 0 ? 'w' : 'b') + '" role="timer" aria-label="Reloj de ' + esc(isMe ? 'tu lado' : L.oppCard) + '"></div>';
  else if ((G.mode === 'play' && !G.over) || (G.mode === 'puzzle' && !G.puz.solved)) ck = '<div class="clock turn"></div>';
  // El retrato o la foto no se vuelven a cargar al cambiar el turno o capturar.
  const h = avatarFor(color) + '<div class="pinfo"><div class="pname"><span class="nm">' + esc(isMe ? L.meCard : L.oppCard) + '</span>' + (!isMe && R ? '<i class="botTag">Bot</i>' : '') + (rating ? '<span class="prt">' + esc(rating) + '</span>' : '') + dot + '</div><div class="pcap"></div></div>' + ck;
  if (bar._html !== h) bar.innerHTML = bar._html = h;
  const info = bar.querySelector('.pcap');
  if (info._html !== line) info.innerHTML = info._html = line;
  if (ck && !G.clock) {
    const turn = live() && E.turn() === color;
    const el = bar.lastElementChild, text = turn ? (isMe ? 'Tu turno' : O ? 'Su turno' : 'Pensando…') : '';
    el.classList.toggle('on', turn);
    if (el.textContent !== text) el.textContent = text;
  }
}
function renderCards() {
  if (!G) return;
  const top = G.flip ? 1 : -1;
  for (const [id, color] of [['cardTop', top], ['cardBot', -top]]) {
    const bar = $(id), side = color === 1 ? 'w' : 'b';
    updateCard(bar, color);
    if (bar.dataset.side !== side) bar.dataset.side = side;
    bar.classList.toggle('active', !idle() && !G.over && live() && G.mode !== 'review' && !G.puz?.solved && E.turn() === color);
  }
  syncWinBars();
  renderClocks();
}
let LOWWARN = '';
function renderClocks() {
  scheduleClock();
  if (!G || !G.clock) return;
  const run = clockRunning(), side = E.turn();
  const mine = G.me > 0 ? 'w' : 'b', key = G.id + mine;
  for (const id of ['cardTop', 'cardBot']) {
    const el = $(id).lastElementChild, k = el?.dataset.c;
    if (!k) continue;
    const ms = G.clock[k], text = fmtClock(ms);
    if (el.textContent !== text) el.textContent = text;
    if (k === mine && !$('mGame').hidden && $('myTime').textContent !== text) $('myTime').textContent = text;
    el.classList.toggle('on', run && (k === 'w') === (side > 0));
    el.classList.toggle('low', ms <= 20000 && G.mode === 'play' && !G.over);
  }
  // One short warning when my own clock reaches 20 s.
  if (run && G.clock[mine] <= 20000 && G.clock[mine] > 0 && LOWWARN !== key && (side > 0) === (G.me > 0)) {
    LOWWARN = key; sfx('low');
    try { if (navigator.vibrate) navigator.vibrate(120); } catch (e) {}
  }
}
const fmtClock = ms => { ms = Math.max(0, ms); if (ms < 10000) return (Math.floor(ms / 100) / 10).toFixed(1); const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ───── Evaluación: fila «Ahora» y barra junto al tablero (con su número).
function renderWin() {
  const hidden = idle() || liveHidden() || !fullAnalysis(G) || !S.bar || G.mode === 'puzzle', ev = $('evW');
  $('evbar').classList.toggle('off', hidden);
  if ($('winc').hidden !== hidden) $('winc').hidden = hidden;
  const { a, stale } = hidden ? {} : curAn(), me = G.me, L = lb();
  const failed = G.an[G.view]?.failed;
  const prev = ev._last;
  if (prev && prev.a === a && prev.failed === failed && prev.stale === stale && prev.flip === G.flip &&
    prev.me === me && prev.game === G.snaps[0] && prev.mine === L.meCard && prev.opp === L.oppCard && prev.hidden === hidden) return;
  ev._last = { a, failed, stale, flip: G.flip, me, game: G.snaps[0], mine: L.meCard, opp: L.oppCard, hidden };
  setText('wMeL', L.meCard); setText('wOppL', L.oppCard);
  ev.style.transformOrigin = G.flip ? 'top' : 'bottom';
  const num = $('evNum');
  if (hidden || !a) {
    ev.style.transform = 'scaleY(.5)'; $('wFill').style.transform = 'scaleX(.5)'; num.textContent = ''; num.className = 'evNum';
    $('evbar').setAttribute('aria-label', 'Probabilidad de ganar de las blancas: calculando'); $('evbar').title = 'Probabilidad de ganar de las blancas: calculando';
    $('wMe').textContent = '…'; $('wOpp').textContent = '…';
    $('wEval').textContent = failed ? 'Sin datos' : '…';
    $('wNote').textContent = failed ? 'Puedes reintentar desde la pestaña Análisis.' : 'El motor está evaluando esta posición.';
    return;
  }
  const wpW = winPct(a.score), mine = me > 0 ? wpW : 100 - wpW;
  $('wMe').textContent = Math.round(mine) + ' %';
  $('wOpp').textContent = Math.round(100 - mine) + ' %';
  $('wFill').style.transform = 'scaleX(' + mine / 100 + ')';
  ev.style.transform = 'scaleY(' + wpW / 100 + ')';
  const lead = wpW >= 50 ? 'w' : 'b', leadV = Math.round(Math.max(wpW, 100 - wpW));
  // La cifra va en el extremo del que gana y con el color que contrasta con su parte de la barra (también con el tablero girado).
  num.textContent = leadV; num.className = 'evNum ' + lead + (G.flip ? ' flip' : '') + (String(leadV).length > 2 ? ' long' : '');
  const lbl = 'Probabilidad de ganar de las blancas: ' + Math.round(wpW) + ' %';
  $('evbar').setAttribute('aria-label', lbl); $('evbar').title = lbl;
  let e, note;
  if (a.over === 'mate') { e = 'Mate'; note = a.turn === me ? 'Jaque mate: gana ' + L.opp + '.' : 'Jaque mate: ganas tú.'; }
  else if (a.over) { e = '0.0'; note = 'Tablas ' + reasonText({ reason: a.over }) + '.'; }
  else if (a.mate) { const forMe = Math.sign(a.mate) === me; e = (forMe ? '+M' : '−M') + Math.abs(a.mate); note = (forMe ? 'Tienes mate en ' : cap1(L.opp) + ' tiene mate en ') + Math.abs(a.mate) + '.'; }
  else {
    const v = a.score * me / 100;
    e = (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
    note = mine >= 85 ? 'Posición ganadora para ti.' : mine >= 65 ? 'Ventaja clara para ti.' : mine >= 55 ? 'Ligera ventaja para ti.' : mine > 45 ? 'Posición equilibrada.' : mine > 35 ? 'Ligera ventaja para ' + L.opp + '.' : mine > 15 ? 'Ventaja clara para ' + L.opp + '.' : 'Posición ganadora para ' + L.opp + '.';
  }
  $('wEval').textContent = stale ? '…' : e;
  if (G.study) note = a.over === 'mate' ? 'Jaque mate. Ganan las ' + colName(-a.turn) + '.' : a.mate ? 'Mate en ' + Math.abs(a.mate) + ' para las ' + colName(a.mate) + '.' : mine > 45 && mine < 55 ? 'Posición equilibrada.' : 'Ventaja de las ' + (mine >= 55 ? 'blancas' : 'negras') + '.';
  $('wNote').textContent = stale ? 'Actualizando tras la última jugada…' : note;
}

// ───── Planilla de jugadas: tabla (escritorio) y tira horizontal (celular).
// Deja la jugada actual a la vista en la planilla (también al volver a la pestaña Partida).
function centerSheet() {
  const el = $('sheet'), cur = el.querySelector('.mv.cur');
  if (cur) { const cr = cur.getBoundingClientRect(), er = el.getBoundingClientRect(); if (er.height) el.scrollTop = Math.max(0, el.scrollTop + cr.top - er.top - el.clientHeight / 2 + cr.height / 2); }
  else if (G && G.view === G.ucis.length) el.scrollTop = el.scrollHeight;
}
function centerStrip() {
  const strip = $('mstrip'), sc = strip.querySelector('.mv.cur');
  if (!strip.clientWidth) return;
  strip.scrollLeft = sc ? Math.max(0, sc.offsetLeft - (strip.clientWidth - sc.offsetWidth) / 2) : 0;
  stripFade();
}
// Si la franja de jugadas sigue a un lado, la jugada que queda cortada en ese borde se desvanece.
function stripFade() {
  const strip = $('mstrip'), left = strip.scrollLeft > 1, right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
  if (strip.classList.contains('fadeL') !== left) strip.classList.toggle('fadeL', left);
  if (strip.classList.contains('fadeR') !== right) strip.classList.toggle('fadeR', right);
}
new ResizeObserver(centerStrip).observe($('mstrip'));
$('mstrip').addEventListener('scroll', stripFade, { passive: true });
let centerFrame = 0, activeList = null;
function scheduleCenter() {
  if (centerFrame) return;
  centerFrame = requestAnimationFrame(() => {
    centerFrame = 0;
    if (ROUTE !== 'jugar' || idle()) return;
    if (activeList === $('mstrip')) centerStrip();
    else if (PANEL.tab === 'partida') centerSheet();
  });
}
function paintMove(button, i) {
  const r = shownCls(i), pending = !r && !liveHidden() && fullAnalysis(G) && G.mode !== 'puzzle';
  const mark = r ? gradeId(r) : pending ? 'pend' : '';
  if (button._mark === mark) return false;
  button._mark = mark;
  button.setAttribute('aria-label', moveLabelEs(i) + (r ? ', ' + clsLabel(r) : ''));
  const badge = r ? gradeMark(r) : pending ? '<b class="mb pend skel" title="Analizando"></b>' : '';
  button.innerHTML = '<span>' + figHTML(G.sans[i]) + '</span>' + badge;
  return true;
}
// La tira y la tabla tienen vidas independientes. Una jugada añade un botón;
// una evaluación solo puede cambiar las dos notas contiguas a esa posición.
function renderSheet(analyzed = -1) {
  if (idle() || ROUTE !== 'jugar') return;
  const n = G.ucis.length, strip = LAY === 'phone' || (LAY === 'match' && $('mGame').hidden);
  const el = $(strip ? 'mstrip' : 'sheet'), switched = activeList !== el;
  activeList = el;
  let list = el._list;
  if (!list || list.start !== G.snaps[0]) {
    list = el._list = { start: G.snaps[0], buttons: [], current: -1 };
    el.replaceChildren();
  }
  const buttons = list.buttons;
  if (!n) {
    const msg = G.mode === 'play' ? (E.turn() === G.me ? 'Tu primera jugada aparecerá aquí.' : cap1(lb().opp) + ' abre la partida…') : G.mode === 'puzzle' ? 'Tus jugadas del ejercicio aparecerán aquí.' : 'Sin jugadas.';
    if (list.empty !== msg) {
      list.empty = msg; list.current = -1; buttons.length = 0;
      el.innerHTML = strip ? '<span class="sEmpty">' + esc(msg) + '</span>' : '<div class="sheetEmpty">' + ic('list') + '<p class="empty">' + esc(msg) + '</p></div>';
      if (!strip) $('shOp').textContent = '';
    }
    return;
  }
  // Al deshacer y volver a jugar mientras la otra vista estaba oculta,
  // conservar el prefijo que todavía corresponde a la misma partida.
  while (buttons.length && buttons.at(-1)._position !== G.snaps[buttons.length]) {
    const b = buttons.pop();
    if (strip) {
      if (b.previousElementSibling?.classList.contains('sn')) b.previousElementSibling.remove();
      b.remove();
    } else if (b.parentNode.cellIndex === 1 || !buttons.length) b.closest('tr').remove();
    else b.remove();
    if (list.current >= buttons.length) list.current = -1;
  }
  if (!buttons.length) {
    list.empty = '';
    el.innerHTML = strip ? '' : '<table class="sh"><thead class="sr-only"><tr><th>Jugada</th><th>Blancas</th><th>Negras</th></tr></thead><tbody></tbody></table>';
  }
  const hidden = liveHidden();
  if (switched || list.hidden !== hidden) {
    list.hidden = hidden;
    buttons.forEach(paintMove);
  } else if (analyzed >= 0) {
    for (const i of [analyzed - 1, analyzed]) if (buttons[i] && paintMove(buttons[i], i) && live()) scheduleCenter();
  }
  if (!strip && list.last !== G.snaps[n]) $('shOp').textContent = G.mode === 'puzzle' ? '' : openingName();
  list.last = G.snaps[n];
  for (let i = buttons.length; i < n; i++) {
    const b = document.createElement('button'), black = G.snaps[i].t < 0;
    b.type = 'button'; b.className = 'mv'; b.dataset.i = i; b._position = G.snaps[i + 1];
    paintMove(b, i);
    const num = G.full0 + Math.floor((i + (G.snaps[0].t < 0 ? 1 : 0)) / 2);
    if (strip) {
      if (!black || !i) el.insertAdjacentHTML('beforeend', '<span class="sn">' + num + (black ? '…' : '.') + '</span>');
      el.append(b);
    } else {
      const body = el.firstChild.tBodies[0];
      if (!black || !i) body.insertRow().innerHTML = '<td class="n">' + num + '</td>' + (black ? '<td class="dots">…</td>' : '<td></td>') + '<td></td>';
      body.lastChild.cells[black ? 2 : 1].append(b);
    }
    buttons.push(b);
  }
  const current = G.view - 1;
  if (current !== list.current || switched) {
    const old = buttons[list.current], next = buttons[current];
    if (old) { old.classList.remove('cur'); old.removeAttribute('aria-current'); }
    if (next) { next.classList.add('cur'); next.setAttribute('aria-current', 'step'); }
    list.current = current;
    scheduleCenter();
  }
}
function moveLabelEs(i) { return sanEs(moveLabel(i)); }

// ───── Cabecera de la partida y controles
function renderHeader() {
  if (idle()) return;
  let mode, sub;
  const tc = G.tc !== 'none' ? tcShort(G.tc) + ' ' + tcCatName(G.tc) : '';
  const vr = G.variant !== 'standard' ? VARS[G.variant].name : '';
  if (G.kind === 'online') { mode = 'En línea · ' + (G.online.rated ? 'Con Elo' : 'Amistosa'); sub = [tc, vr, 'contra ' + onlineName(G.online.opp)].filter(Boolean).join(' · '); }
  else if (G.comp?.type === 'bot') { mode = 'Contra un bot · ' + G.comp.rival.name; sub = [tc, vr, 'Elo ' + G.comp.rival.elo, 'No cuenta para tu Elo'].filter(Boolean).join(' · '); }
  else if (G.comp) { mode = G.comp.type === 'placement' ? 'Partida de nivelación' : 'Reto con Elo contra ' + G.comp.rival.name; sub = G.comp.type === 'placement' ? 'Al terminar estimamos tu Elo' : [tc, 'Elo ' + G.comp.rival.elo].filter(Boolean).join(' · '); }
  else if (G.kind === 'import') { mode = G.title || 'Partida importada'; sub = 'Revisión'; }
  else if (G.mode === 'puzzle' && G.puz.retry) { mode = 'Practica tus errores'; sub = PRACTICE ? 'Error ' + (PRACTICE.pos + 1) + ' de ' + PRACTICE.list.length : ''; }
  else if (G.mode === 'puzzle') { mode = 'Ejercicio ' + (PUZ.findIndex(p => p.id === G.puz.id) + 1) + ' de ' + PUZ.length; sub = G.puz.title; }
  else if (G.mode === 'review') { mode = 'Revisión'; sub = G.title ? 'Contra ' + G.title : 'Contra la computadora · ' + LEVELS[G.level].name; }
  else { mode = 'Contra la computadora · ' + LEVELS[G.level].name; sub = [tc || 'Sin reloj', vr].filter(Boolean).join(' · '); }
  $('sessionMode').textContent = mode; $('hdSub').textContent = sub;
  const playing = G.mode === 'play' && !G.over, onl = G.kind === 'online';
  $('shFt').hidden = !playing;
  $('bDraw').hidden = $('bResign').hidden = !playing;
  $('bSummary').disabled = G.over?.reason === 'aborted';
  if (!RESIGNT) $('bResign').innerHTML = ic('flag') + '<span>' + (onl && G.ucis.length < 2 ? 'Anular partida' : 'Rendirse') + '</span>';
  $('bDraw').disabled = onl && !!G.online.drawSent;
  $('bUndo').hidden = !((G.mode === 'play' && !G.over && !G.comp && !onl) || (G.mode === 'puzzle' && !(G.puz.retry && G.puz.solved)));
  $('bHint').hidden = (!!G.comp && playing) || (G.mode === 'puzzle' && !!G.puz.retry) || !fullAnalysis(G) || (onl && !G.over);
  $('bUndoL').textContent = G.mode === 'puzzle' ? 'Reiniciar' : 'Deshacer';
  $('bUndo').title = $('bUndoL').textContent;
  $('bThreat').hidden = G.mode === 'puzzle' || (!!G.comp && playing) || !fullAnalysis(G) || (onl && !G.over);
  $('bResumeBoard').hidden = live() || !((G.mode === 'play' && !G.over) || (G.mode === 'puzzle' && !G.puz.solved));
  const after = G.mode === 'play' && !!G.over;
  $('afterGame').hidden = !after;
  if (after) {
    const r = !G.over.winner ? 'd' : G.over.winner === G.me ? 'w' : 'l';
    $('agRes').innerHTML = G.over.reason === 'aborted' ? 'Partida anulada' : esc(r === 'w' ? 'Ganaste' : r === 'l' ? 'Ganó ' + lb().opp : 'Tablas') + ' <small>' + esc(reasonText(G.over)) + '</small>';
    $('bAfterRev').hidden = !G.ucis.length;
    const ag = againInfo();
    $('bAfterAgain').innerHTML = ag.html; $('bAfterAgain').disabled = ag.disabled; $('bAfterAgain').hidden = !ag.show;
    $('bAfterNew').innerHTML = ic('plus') + (onl ? 'Buscar otro rival' : 'Nueva partida');
  }
  renderGameBar();
}
function renderGameBar() {
  if (!G || idle()) return;
  const k = G.view, n = G.ucis.length, past = k < n;
  const hintOk = !$('bHint').hidden;
  $('gbHint').disabled = !hintOk;
  $('gbHint').hidden = past || !hintOk;
  // En una partida terminada, «Inicio» lleva a la posición inicial; «Girar» sigue en Opciones.
  const first = !!G.over && k > 0;
  $('gbFirst').hidden = !first;
  $('gbFlip').hidden = past || hintOk || first;
  $('gbNow').hidden = !past;
  setText('mGameT', G.over || G.mode === 'review' || G.study ? (past ? 'Revisando jugadas' : 'Revisión') : past ? 'Revisando jugadas' : E.turn() === G.me ? 'Tu turno' : 'Turno del rival');
  $('myTime').hidden = !G.clock;
  const onl = G.kind === 'online';
  if (!$('oResign').classList.contains('confirm')) setText('oResignL', onl && G.ucis.length < 2 ? 'Anular partida' : 'Rendirse');
  $('oDraw').hidden = $('oResign').hidden = !(G.mode === 'play' && !G.over);
  $('oDraw').disabled = onl && !!G.online.drawSent;
  $('oThreat').hidden = $('bThreat').hidden; $('oUndo').hidden = $('bUndo').hidden;
  $('oUndo').disabled = !n || (n === 1 && G.snaps[0].t !== G.me);
  setText('oUndoL', G.mode === 'puzzle' ? 'Reiniciar ejercicio' : 'Deshacer jugada');
  setText('oHomeV', !G.over && (onl || G.comp && G.clock) ? 'El reloj sigue en marcha' : G.clock ? 'Se guarda y se pausa el reloj' : 'La partida queda guardada');
  // Al revisar una partida terminada, desde Opciones también se empieza otra.
  const after = G.mode === 'play' && !!G.over;
  $('oNew').hidden = !after; $('oAgain').hidden = !after || $('bAfterAgain').hidden;
  if (after) {
    setText('oNewL', $('bAfterNew').textContent.trim());
    setText('oAgainL', $('bAfterAgain').textContent.trim());
    $('oAgain').disabled = $('bAfterAgain').disabled;
  }
}
// ───── Entrenador animado (revisión en el celular): pone cara según la nota de la jugada (desde tu
// lado: un error del rival le alegra) y mueve la boca mientras aparece el comentario. Es decorativo:
// el comentario sigue siendo el texto de siempre.
let AVA_SAID = '', AVA_T = 0;
// Usar la nota del comentario, que puede corresponder a la jugada anterior.
// La cara va desde tu lado: un error del rival le alegra y su buena jugada o su mate lo preocupan.
function setCoachMood(grade, mine = true, mate = false) {
  const ava = $('cAva'), c = grade?.c;
  const mood = !c ? 'neutro' : !mine ? (mate ? 'mal' : c === 'malo' ? 'feliz' : c === 'impreciso' ? 'bien' : c === 'maestra' || c === 'excelente' ? 'duda' : 'neutro')
    : c === 'maestra' || c === 'excelente' ? 'feliz'
    : c === 'muybueno' || c === 'bueno' ? 'bien' : c === 'impreciso' ? 'duda' : c === 'malo' ? 'mal' : 'neutro';
  if (!ava.classList.contains('m-' + mood)) {
    ava.classList.remove('m-neutro', 'm-bien', 'm-feliz', 'm-duda', 'm-mal');
    ava.classList.add('m-' + mood);
  }
}
function coachAvatar() {
  fitBubble();
  const ava = $('cAva');
  if (!ava || !G || idle() || !$('shell').classList.contains('review')) return;
  const said = $('cT').textContent + '|' + $('cTx').textContent, bubble = $('coach').querySelector('.cBubble');
  if (said !== AVA_SAID && bubble) bubble.scrollTop = 0;
  bubbleFade();
  if (said === AVA_SAID) return;
  AVA_SAID = said;
  if (reducedMotion()) return;
  clearTimeout(AVA_T);
  ava.classList.remove('nuevo');
  void ava.offsetWidth;
  ava.classList.add('nuevo');
  AVA_T = setTimeout(() => ava.classList.remove('nuevo'), 600);
}
// Si el comentario no cabe, el bocadillo se desliza; un degradado abajo avisa de que hay más.
function bubbleFade() {
  const b = $('coach').querySelector('.cBubble');
  if (b) b.classList.toggle('ovf', $('shell').classList.contains('review') && b.scrollTop + b.clientHeight < b.scrollHeight - 2);
}
// Si no cabe, primero se compacta por pasos (data-fit 1–3: menos relleno, letra más pequeña); solo si
// aun así no cabe queda deslizable. Safari deja menos alto visible que otros navegadores.
function fitBubble() {
  const b = $('coach').querySelector('.cBubble');
  if (!b) return;
  delete b.dataset.fit;
  if ($('shell').classList.contains('review'))
    for (let f = 1; f <= 3 && b.scrollHeight > b.clientHeight + 1; f++) b.dataset.fit = f;
  bubbleFade();
}
$('coach').querySelector('.cBubble').addEventListener('scroll', bubbleFade, { passive: true });
new ResizeObserver(bubbleFade).observe($('coach').querySelector('.cBubble'));
new ResizeObserver(() => fitBubble()).observe($('coach'));
document.fonts?.ready.then(() => fitBubble());
// En la revisión del celular, la probabilidad de ganar de cada lado va en su barra, a la derecha, como
// un marcador (la fila de evaluación se oculta y su sitio es para el entrenador).
function syncWinBars() {
  if (!G || idle()) return;
  const top = G.flip ? 1 : -1;
  for (const [id, color] of [['cardTop', top], ['cardBot', -top]]) {
    const bar = $(id), v = $(color === G.me ? 'wMe' : 'wOpp').textContent, lead = parseInt(v, 10) > 50;
    if (bar.dataset.win !== v) bar.dataset.win = v;
    bar.classList.toggle('lead', lead);
  }
}
new MutationObserver(syncWinBars).observe($('winc'), { subtree: true, childList: true, characterData: true });
new MutationObserver(() => coachAvatar()).observe($('coach'), { subtree: true, childList: true, characterData: true });

// ───── Área de juego: modo, ayudas del tablero, resultado sobre los reyes
function renderWorkspace() {
  const waiting = idle();
  $('v-jugar').dataset.mode = G.mode;
  // Ejercicio resuelto o «Practica tus errores»: en el celular cambian los botones bajo el tablero.
  $('v-jugar').classList.toggle('solved', G.mode === 'puzzle' && !!G.puz?.solved);
  $('v-jugar').classList.toggle('practice', G.mode === 'puzzle' && !!G.puz?.retry);
  $('boardHelp').textContent = waiting ? 'Posición inicial. Elige cómo quieres jugar en el panel «Jugar» y pulsa el botón de abajo.' : 'Usa las flechas para recorrer las casillas y Enter o Espacio para seleccionar y mover. Escape cancela la selección.';
  $('phoneSlot').hidden = waiting;
  renderPanel();
}
function renderKings() {
  const el = $('kingL');
  if (!G || idle() || !G.over || !live() || G.over.reason === 'aborted') { el.innerHTML = ''; return; }
  const key = G.id + ':' + G.view + ':' + G.flip;
  if (el.firstChild && el.dataset.result === key) return;
  el.dataset.result = key;
  const sn = G.snaps[G.view], h = [];
  for (const c of [1, -1]) {
    let sq = -1;
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } if (sn.b[s] === 6 * c) { sq = s; break; } }
    if (sq < 0) continue;
    const [row, col] = rc(sq), res = !G.over.winner ? 'd' : G.over.winner === c ? 'w' : 'l';
    const inner = res === 'w' ? '<svg class="kbCrown" viewBox="0 0 24 24"><path d="M3 8.2l5 3.9L12 4.6l4 7.5 5-3.9-1.6 9.3H4.6z"/><path d="M4.8 19h14.4v2.2H4.8z"/><circle cx="3" cy="7.6" r="1.5"/><circle cx="12" cy="4" r="1.5"/><circle cx="21" cy="7.6" r="1.5"/></svg>' : res === 'd' ? '½' : G.over.reason === 'mate' ? '<svg viewBox="0 0 24 24"><path d="M10 4.5 8.5 19.5M16 4.5l-1.5 15M5 9.5h14.5M4.5 14.5H19"/></svg>' : G.over.reason === 'time' ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 1.5"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M6 21V4M6 4.5h11l-2.4 4L17 13H6"/></svg>';
    const title = res === 'w' ? 'Gana' : res === 'd' ? 'Tablas' : 'Pierde';
    h.push('<span class="kb ' + res + '" title="' + title + '" style="left:min(calc(var(--fp) + var(--sq) * ' + (col + 1) + ' - var(--bz) * .75), calc(var(--fp) * 2 + var(--sq) * 8 - var(--bz)));top:max(calc(var(--fp) + var(--sq) * ' + row + ' - var(--bz) * .25), 0px)">' + inner + '</span>');
  }
  el.style.setProperty('--impact', moveRemaining() + 'ms');
  el.innerHTML = h.join('');
}

// ───── Línea de tiempo y botones de navegación
function renderTimeline() {
  if (idle()) return;
  const n = G.ucis.length, k = G.view, range = $('moveRange');
  const label = k ? fig(moveLabel(k - 1)) : 'Posición inicial';
  if (+range.max !== n) range.max = n;
  range.value = k;
  range.setAttribute('aria-valuetext', (k ? moveLabelEs(k - 1) : 'Posición inicial') + ' · ' + k + ' de ' + n);
  $('movePosition').textContent = label;
  $('moveCount').textContent = k + ' / ' + n;
  $('timeline').hidden = !n;
  $('bTlFirst').disabled = !G.view;
  const active = document.activeElement;
  for (const [id, disabled] of [['bFirst', !k], ['bPrev', !k], ['bNext', k === n], ['bLast', k === n]]) {
    const el = $(id);
    if (el.getAttribute('aria-disabled') !== String(disabled)) el.setAttribute('aria-disabled', String(disabled));
    if (el !== active && el.disabled !== disabled) el.disabled = disabled;
  }
  $('gbPrev').disabled = !k; $('gbNext').disabled = k === n;
}

// ───── Análisis (pestaña del panel)
function renderAnalysis() {
  if (idle()) return;
  if (ROUTE === 'ejercicios') renderPracticeCard();
  if (PANEL.tab !== 'analisis') return;
  $('study').hidden = !G.study;
  $('anaFind').hidden = !!G.study;
  if (G.study) renderStudy();
  const n = G.ucis.length, L = lb();
  const variant = !fullAnalysis(G);
  $('anaNA').hidden = !variant;
  $('analysisGrid').hidden = variant;
  if (variant) {
    $('anaFind').textContent = VARS[G.variant].name + ': ' + VARS[G.variant].desc;
    $('anaNA').innerHTML = '<b>El análisis no está disponible en variantes.</b><span>El entrenador, las notas y la probabilidad de ganar funcionan en ajedrez normal y en Chess960.</span>';
    return;
  }
  let done = 0, failed = 0;
  const engines = new Set();
  for (let i = 0; i <= n; i++) {
    const p = G.an[i];
    if (p?.failed) failed++;
    else if (p) { done++; engines.add(p.tb ? 'tablas de finales' : p.sf ? 'Stockfish' : 'motor propio'); }
  }
  const hide = liveHidden();
  $('gProg').innerHTML = hide ? 'Disponible al terminar la partida' : failed ? done + ' de ' + (n + 1) + ' posiciones evaluadas' : !n ? '' : done < n + 1 ? '<span class="spin" aria-hidden="true"></span> Analizando ' + done + ' de ' + (n + 1) + '…' : 'Análisis completo';
  $('bRetryAnalysis').hidden = hide || !failed;
  $('gBar').style.transform = 'scaleX(' + (n ? done / (n + 1) : 0) + ')';
  $('gBarW').hidden = hide || !n || done + failed >= n + 1;
  $('gTitle').textContent = G.study ? 'Ventaja de las blancas' : 'Tu probabilidad de ganar';
  const sm = statsFor(G.me), so = statsFor(-G.me);
  $('accMe').textContent = hide || sm.acc == null ? '–' : Math.round(sm.acc) + ' %';
  $('accOpp').textContent = hide || so.acc == null ? '–' : Math.round(so.acc) + ' %';
  $('accMeL').textContent = G.study ? 'Precisión de las blancas' : 'Tu precisión';
  $('accOppL').textContent = 'Precisión ' + L.de;
  $('counts').innerHTML = '<thead><tr><th scope="col">Nota</th><th scope="col" title="' + esc(L.meCard) + '">' + esc(L.meCard) + '</th><th scope="col" title="' + esc(L.oppCard) + '">' + esc(L.oppCard) + '</th></tr></thead><tbody>' + CORDER.map(c => '<tr><td><span class="lab">' + gradeMark({ c }) + CLS[c].label + '</span></td><td>' + (hide ? '–' : sm.cnt[c]) + '</td><td>' + (hide ? '–' : so.cnt[c]) + '</td></tr>').join('') + '</tbody>';
  const km = keyMoments();
  // Con la partida decidida la probabilidad apenas cambia: entonces se dice qué pasó (material o mate).
  const what = (r, mine) => r.mat === 'hang' ? (mine ? 'regalas material' : 'regala material') : r.mat === 'miss' ? (mine ? 'no tomas material gratis' : 'no toma material gratis') : r.why === 'missed' ? (mine ? 'se te pasó un mate' : 'se le pasó un mate') : '';
  $('keys').innerHTML = km.length ? km.map(([i, r]) => {
    const mine = r.mover === G.me, d = Math.round(r.wloss), w = d >= 8 ? '' : what(r, mine);
    const desc = r.c === 'maestra' ? (mine ? 'Tu jugada brillante' : 'Jugada brillante ' + L.de) : mine ? clsLabel(r) + (d >= 8 ? ' · −' + d + ' puntos para ti' : w ? ' · ' + w : '') : clsLabel(r) + ' ' + L.de + (d >= 8 ? ' · +' + d + ' para ti' : w ? ' · ' + w : '');
    return '<button type="button" class="km" data-v="' + (i + 1) + '">' + gradeMark(r) + '<span class="kmT">' + figHTML(moveLabel(i)) + '</span><span class="kmD">' + esc(desc) + '</span><span class="kmGo">Ver</span></button>';
  }).join('') : '<p class="empty">' + (hide ? 'Aparecerán al terminar la partida.' : n && done < n + 1 ? 'Aparecerán cuando termine el análisis.' : n ? 'Sin errores graves ni jugadas brillantes.' : 'Juega unas jugadas para ver aquí tus aciertos y errores más importantes.') + '</p>';
  $('bNextKey').hidden = !km.length;
  let find = 'Juega o importa una partida para revisar tus decisiones jugada a jugada.';
  if (n && !hide) {
    // Primero el error que más cambió la partida; si ninguno la cambió (ya estaba decidida), el más claro.
    const errs = km.filter(x => x[1].c === 'malo' && x[1].mover === G.me), worst = errs.filter(x => x[1].wloss >= 8).sort((x, y) => y[1].wloss - x[1].wloss)[0] || errs.sort((x, y) => y[1].loss - x[1].loss)[0];
    const mae = sm.cnt.maestra;
    if (G.mode === 'puzzle') find = 'En los ejercicios cuenta encontrar el mate.';
    else if (worst && worst[1].wloss >= 8) find = 'Tras ' + fig(moveLabel(worst[0])) + ', tu probabilidad de ganar bajó del ' + Math.round(worst[1].before) + '\u00a0% al ' + Math.round(worst[1].after) + '\u00a0%.';
    else if (worst) find = 'Tu error más claro fue ' + fig(moveLabel(worst[0])) + (worst[1].mat === 'hang' ? ': regalaste material.' : worst[1].mat === 'miss' ? ': no tomaste material gratis.' : worst[1].why === 'missed' ? ': se te pasó un mate.' : '.');
    else if (mae) find = 'Encontraste ' + mae + (mae === 1 ? ' jugada brillante.' : ' jugadas brillantes.');
    else if (done >= n + 1) find = 'Una partida sin errores graves de tu parte.';
    else find = 'Analizando la partida jugada a jugada…';
  } else if (hide) find = 'Partida en vivo: las notas y el análisis se muestran al terminar.';
  $('anaFind').textContent = find;
  renderLessons();
  const pm = hide ? null : perfFor(G.me), po = hide ? null : perfFor(-G.me);
  $('perfMe').textContent = pm ? 'Nivel de juego ≈\u00a0' + pm : '';
  $('perfOpp').textContent = po ? 'Nivel de juego ≈\u00a0' + po : '';
  $('engName').textContent = engines.size ? Array.from(engines).join(' y ') : SF.ok ? 'Stockfish' : 'motor propio';
  $('aiCard').hidden = !SAMPLE || hide || !!G.study;
  $('keyCard').hidden = !!G.study;
  scheduleGraph();
}
function nextKeyMoment() {
  const km = keyMoments();
  if (!km.length) return;
  const nx = km.find(([i]) => i + 1 > G.view) || km[0];
  setView(nx[0] + 1, false);
}

function render(anim) {
  if (!G) return;
  renderWorkspace();
  renderHeader();
  renderTimeline();
  renderWin();
  renderCards();
  updateChrome();
  sizeBoard();
  if (!idle()) { renderCoach(); renderSheet(); }
  renderBoard(anim);
  renderKings();
  renderAnalysis();
  if (ROUTE === 'inicio') renderHome();
}

// Mover o recorrer una partida no cambia el tamaño del tablero ni la pestaña.
// La geometría se mide al entrar, girar la pantalla o cambiar los ajustes.
function renderPosition(anim, navigating = false) {
  if ((!navigating && G.over) || ROUTE !== 'jugar') { render(anim); return; }
  $('bResumeBoard').hidden = live() || !((G.mode === 'play' && !G.over) || (G.mode === 'puzzle' && !G.puz.solved));
  if (G.kind === 'online' && G.ucis.length <= 2) renderHeader();
  else if (LAY === 'match') renderGameBar();
  renderTimeline();
  renderCards();
  renderWin();
  renderCoach();
  renderSheet();
  renderBoard(anim);
  if (G.over) renderKings();
  if (!navigating) renderAnalysis();
  else if (PANEL.tab === 'analisis') {
    if (G.study) renderStudy();
    scheduleGraph(false);
  }
}

// ───── Tamaño del tablero según la ventana y las barras de navegación.
let LAY = '';
function sizeBoard() {
  const view = $('v-jugar'), app = $('app');
  if (!view || view.hidden || !G) return;
  // Ancho real de la página: sin el canal reservado de la barra (scrollbar-gutter) aunque no haya barra,
  // y sin crecer en el celular si algo sobresale.
  const w = document.documentElement.getBoundingClientRect().width || document.documentElement.clientWidth || window.innerWidth, h = window.innerHeight, phone = isPhone();
  app.classList.toggle('noev', !S.bar);
  const cs = getComputedStyle(view), px = n => parseFloat(cs.getPropertyValue(n)) || 0;
  const barH = px('--barH') || 56, gap = px('--gap'), pw = px('--pw') || 360, colGap = px('--colGap') || 24;
  const evw = S.bar && !phone ? px('--evw') + px('--evgap') : 0;
  const pad = phone ? 0 : parseFloat(cs.paddingLeft) || 0;
  const railW = Math.max(0, $('main').getBoundingClientRect().left);
  let lay, size;
  const match = $('shell').classList.contains('live');
  const exercise = G.mode === 'puzzle' && compactMatch();
  const widePhone = !match && (phone || exercise) && w >= 568 && h < 530 && w >= h * 1.25;
  app.classList.toggle('widePhone', widePhone);
  if (match) {
    lay = 'match';
    // Medir el área útil de 100dvh: ya descuenta las barras del navegador.
    const width = view.clientWidth - px('--safeL') - px('--safeR');
    const height = view.clientHeight - px('--safeT') - px('--safeB');
    const wide = width >= 516 && width >= height;
    const tablet = !wide && width >= 520 && height >= 850;
    const room = wide ? height * .83 : height - width;
    const player = Math.round(Math.max(tablet ? 56 : 44, Math.min(66, room * .145)));
    const dock = Math.round(Math.max(tablet ? 64 : 56, Math.min(70, room * .16)));
    app.classList.toggle('across', wide);
    app.style.setProperty('--player', player + 'px');
    app.style.setProperty('--dock', dock + 'px');
    // El tablero no depende de la longitud de un consejo ni de la respuesta del motor.
    const sidebar = Math.max(256, Math.min(342, width * .38));
    size = wide ? Math.min(height, width - sidebar) :
      Math.min(width, height - 2 * player - dock - (tablet ? 162 : 104));
  } else if (phone || exercise) {
    lay = 'phone';
    const available = h - px('--safeT') - px('--safeB') - px('--topH') - px('--tabH');
    const width = w - railW - px('--safeL') - px('--safeR');
    size = widePhone ? Math.min(width - 284, available) : Math.min(width, available - (exercise ? 170 : 2 * barH));
  } else {
    const availW = w - railW - 2 * pad, availH = h - 2 * pad - 2 * barH - 2 * gap;
    const side = Math.min(availW - pw - colGap - evw, availH, w >= 2200 ? 1160 : 1000);
    if (side >= 400 || (h < 690 && side >= 208)) { lay = 'side'; size = side; }
    else { lay = 'stack'; size = Math.min(availW, Math.max(320, availH - 40), 760); }
  }
  size = Math.max(match ? Math.min(208, view.clientWidth) : 208, Math.floor(size));
  const dpr = window.devicePixelRatio || 1, flat = lay === 'phone' || match;
  const frame = flat ? 0 : Math.round((S.coords ? Math.min(22, Math.max(14, Math.round(size * .032))) : 6) * dpr) / dpr;
  const square = Math.max(1, Math.floor((size - 2 * frame) / 8 * dpr)) / dpr;
  const bs = 8 * square + 2 * frame;
  if (app.dataset.lay !== lay) app.dataset.lay = lay;
  view.classList.toggle('v-phone', flat);
  $('frame').classList.toggle('flat', flat);
  app.style.setProperty('--bs', bs + 'px');
  app.style.setProperty('--fp', frame + 'px');
  app.style.setProperty('--sq', square + 'px');
  app.style.setProperty('--cfz', Math.max(10, Math.min(13, flat ? Math.round(square * .24) : Math.round(frame * .62))) + 'px');
  const sqDev = Math.round(square * dpr), pzDev = flat ? sqDev : Math.floor(sqDev * .94);
  app.style.setProperty('--pz', (pzDev - ((sqDev - pzDev) % 2)) / dpr + 'px');
  app.style.setProperty('--bz', Math.max(22, Math.min(30, Math.round(square * .42))) + 'px');
  if (lay !== LAY) {
    LAY = lay; placeForLayout(lay); renderCoords();
    if (match && PANEL.tab !== 'partida') setTab('partida');
    renderSheet();
    coachLater();
  }
  snapBoard();
}
// Centring can leave the board half a pixel off the screen grid, which blurs every edge.
function snapBoard() {
  const row = $('boardRow'), dpr = window.devicePixelRatio || 1;
  row.style.left = row.style.top = '0px';
  const r = $('frame').getBoundingClientRect();
  if (!r.width) return;
  const off = v => { const f = ((v * dpr) % 1 + 1) % 1; return (f > .5 ? 1 - f : -f) / dpr; };
  row.style.left = off(r.left + window.scrollX) + 'px';
  row.style.top = off(r.top + window.scrollY) + 'px';
}
// On phones the coach and a strip of moves go right under the board, above the panel.
function placeForLayout(lay) {
  const slot = $('phoneSlot'), pane = $('panePartida'), details = $('turnDetails');
  if (lay === 'phone') {
    if ($('coach').parentNode !== slot) slot.append($('afterGame'), $('onBar'), $('coach'), $('mstrip'));
    $('coach').classList.add('compact');
  } else if ($('coach').parentNode === slot) {
    details.insertBefore($('onBar'), $('gameInfo').nextSibling);
    details.insertBefore($('coach'), $('winc'));
    pane.insertBefore($('mstrip'), $('ctl'));
    pane.append($('afterGame'));
    $('coach').classList.remove('compact');
  }
}
function renderCoords() {
  const el = $('coords');
  const inner = LAY === 'phone' || LAY === 'match';
  const key = S.coords && G ? inner + ':' + G.flip : '';
  if (el._key === key) return;
  el._key = key;
  if (!key) { el.innerHTML = ''; el.className = 'coords'; return; }
  el.className = 'coords' + (inner ? ' in' : '');
  let h = '';
  for (let i = 0; i < 8; i++) {
    const file = 'abcdefgh'[G.flip ? 7 - i : i], rank = G.flip ? i + 1 : 8 - i;
    if (inner) {
      // Inside the edge squares, in the colour of the other square.
      const fileLight = ((7 + i) & 1) === 0, rankLight = ((i + 0) & 1) === 0;
      h += '<span class="' + (fileLight ? 'cl' : 'cd') + '" style="left:calc(var(--sq) * ' + i + ');top:calc(var(--sq) * 8 - var(--cfz) - 2px);width:calc(var(--sq) - 3px);text-align:right">' + file + '</span>';
      h += '<span class="' + (rankLight ? 'cl' : 'cd') + '" style="left:3px;top:calc(var(--sq) * ' + i + ' + 2px)">' + rank + '</span>';
    } else {
      h += '<span style="left:calc(var(--fp) + var(--sq) * ' + i + ');width:var(--sq);bottom:0;height:var(--fp)">' + file + '</span>';
      h += '<span style="top:calc(var(--fp) + var(--sq) * ' + i + ');height:var(--sq);left:0;width:var(--fp)">' + rank + '</span>';
    }
  }
  el.innerHTML = h;
}
function scrollToBoard() {
  if (ROUTE !== 'jugar') return go('jugar', { noFocus: true });
  if (LAY !== 'side') window.scrollTo({ top: 0, behavior: 'auto' });
}

// ───── Coronación: columna de piezas sobre la casilla (escritorio) u hoja inferior (celular).
function askPromo(ms) {
  PROMO = ms; SEL = -1;
  const names = ['', '', 'Caballo', 'Alfil', 'Torre', 'Dama', 'Rey'];
  const types = G.variant === 'antichess' ? [5, 4, 3, 2, 6] : [5, 4, 3, 2];
  const to = (ms[0] >> 7) & 127, [row, col] = rc(to), up = row > 3;
  const btn = (t, cls) => { const m = ms.find(x => ((x >> 14) & 7) === t); return '<button type="button" class="' + cls + '" data-m="' + m + '" aria-label="' + names[t] + '" title="' + names[t] + '"><span class="pc ' + (G.me > 0 ? 'w' : 'k') + '">' + glyph(t * G.me) + '</span>' + (cls === 'pOpt' ? names[t] : '') + '</button>'; };
  const el = $('promo');
  el.innerHTML = '<div class="pScrim" data-m="0"></div><div class="pCol' + (up ? ' up' : '') + '" role="dialog" aria-label="Coronar el peón: elige la pieza" style="left:calc(var(--fp) + var(--sq) * ' + col + ');' + (up ? 'bottom:calc(var(--fp) + var(--sq) * ' + (7 - row) + ')' : 'top:calc(var(--fp) + var(--sq) * ' + row + ')') + '">' + types.map(t => btn(t, 'pBtn')).join('') + '<button type="button" class="pBtn pX" data-m="0" aria-label="Cancelar"><svg class="i" aria-hidden="true"><use href="#i-close"/></svg></button></div>' +
    '<div class="pBack" data-m="0"></div><div class="pSheet" role="dialog" aria-label="Coronar el peón"><div class="grab" aria-hidden="true"></div><h2>¿En qué se convierte tu peón?</h2><div class="pRow" style="--n:' + types.length + '">' + types.map(t => btn(t, 'pOpt')).join('') + '</div><button type="button" class="btn" data-m="0">Cancelar</button></div>';
  el.hidden = false;
  renderBoard();
  const f = el.querySelector(isPhone() ? '.pSheet button' : '.pCol button');
  if (f) f.focus();
}
let promoPressed = false;
function hidePromo() { PROMO = null; promoPressed = false; const el = $('promo'); if (el) { el.hidden = true; el.innerHTML = ''; } }
function resolvePromotion(m) {
  hidePromo();
  focusSquare(boardCursor);
  if (m && canMove()) userMove(m);
  else renderBoard();
}
// El toque que abre la coronación puede terminar en el velo recién creado.
// Solo elegir o cancelar con un toque nuevo, o con teclado/lector de pantalla.
$('promo').addEventListener('pointerdown', () => { promoPressed = true; });
$('promo').addEventListener('click', e => {
  const b = e.target.closest('[data-m]');
  if (b && PROMO && (promoPressed || !e.detail)) resolvePromotion(+b.dataset.m);
});

// ───── Tarjeta de fin de partida
function againInfo() {
  if (G.kind === 'online' && G.online.torneo) return { show: true, disabled: false, html: ic('trophy') + 'Ver el torneo' };
  if (G.kind === 'online') { const O = G.online; return { show: true, disabled: !!O.rematchSent && !O.rematchOffered, html: ic('refresh') + (O.rematchOffered ? 'Aceptar revancha' : O.rematchSent ? 'Revancha enviada…' : 'Revancha') }; }
  if (G.comp && G.comp.type === 'placement') return { show: !!RT, disabled: false, html: ic('swords') + 'Retar a un rival' };
  if (G.comp && G.comp.rival) return { show: true, disabled: false, html: ic('refresh') + 'Revancha' };
  return { show: G.kind === 'play', disabled: false, html: ic('refresh') + 'Revancha' };
}
// El motor llama a fillEnd por cada posición analizada. La cabecera y la
// insignia solo entran al abrir; análisis, Elo y revancha llegan por separado.
let endState = null, ELOANIM = 0;
function renderEndResult() {
  const o = G.over;
  const r = !o.winner ? 'd' : o.winner === G.me ? 'w' : 'l';
  $('endBox').dataset.r = r;
  $('endT').textContent = r === 'w' ? 'Ganaste' : r === 'l' ? 'Ganó ' + lb().opp : 'Tablas';
  const nm = Math.ceil(G.ucis.length / 2);
  $('endScore').textContent = !o.winner ? '½ – ½' : o.winner > 0 ? '1 – 0' : '0 – 1';
  $('endDetail').textContent = [cap1(reasonText(o)), nm + (nm === 1 ? '\u00a0jugada' : '\u00a0jugadas'), G.variant !== 'standard' && VARS[G.variant].name].filter(Boolean).join(' · ');
  const li = LKEYS.indexOf(G.level);
  SUG = G.comp || G.kind !== 'play' ? null : r === 'w' && ST.streak >= 2 && li < LKEYS.length - 1 ? LKEYS[li + 1] : r === 'l' && ST.streak <= -3 && li > 0 ? LKEYS[li - 1] : null;
  $('bEndNew').innerHTML = ic('plus') + (G.kind === 'online' ? G.online.torneo ? 'Otra partida del torneo' : 'Buscar otro rival' : 'Nueva partida');
  $('bEndRev').hidden = !G.ucis.length;
}
function renderEndAccuracy(status) {
  const note = $('endNote');
  const pending = status === 'pending';
  $('endAcc').setAttribute('aria-busy', String(pending));
  $('endAcc').hidden = !pending && status !== 'ready';
  $('endOppL').textContent = 'Precisión ' + lb().de;
  if (pending) {
    $('endMe').textContent = $('endOpp').textContent = '–';
    $('endPerfMe').textContent = $('endPerfOpp').textContent = '';
    note.innerHTML = G.comp?.type === 'placement' && !G.comp.skipped ? '' : '<span class="spin" aria-hidden="true"></span>Analizando la partida…';
    return;
  }
  if (status !== 'ready') {
    note.textContent = status === 'failed' ? 'No se pudo calcular la precisión.' : '';
    return;
  }
  const me = statsFor(G.me).acc, opp = statsFor(-G.me).acc;
  for (const [side, acc, color] of [['Me', me, G.me], ['Opp', opp, -G.me]]) {
    const el = $('end' + side), perf = perfFor(color);
    el.textContent = acc == null ? '–' : Math.round(acc) + ' %';
    el.style.setProperty('--accuracy', Math.round(acc || 0) + '%');
    $('endPerf' + side).textContent = perf ? 'Nivel ≈\u00a0' + perf : '';
  }
  $('endAcc').hidden = me == null && opp == null;
  const n = mistakesList().length;
  note.textContent = !n ? '' : n === 1 ? 'Puedes practicar un error en el análisis.' : 'Puedes practicar ' + n + ' errores en el análisis.';
}
function fillEnd() {
  if (!endState || endState.result !== G?.over) return;
  const O = G.online, c = G.comp;
  if (!endState.analysis || endState.analysis === 'pending') {
    const status = !G.ucis.length || !fullAnalysis(G) ? 'none' : allAnalyzed() ? 'ready' : G.an.some(a => a?.failed) ? 'failed' : 'pending';
    if (status !== endState.analysis) {
      endState.analysis = status;
      renderEndAccuracy(status);
    }
  }
  const placementFailed = c?.type === 'placement' && !c.skipped && endState.analysis === 'failed';
  const elo = placementFailed ? 'failed' : O?.delta ?? c?.delta ?? c?.est;
  if (!('elo' in endState) || endState.elo !== elo) {
    endState.elo = elo;
    renderEndComp();
  }
  const action = O?.rematchOffered ? 'accept' : O?.rematchSent ? 'sent' : c?.type === 'placement' && !RT ? 'wait' : 'again';
  if (endState.action !== action) {
    endState.action = action;
    const ag = againInfo();
    $('bEndAgain').innerHTML = ag.html; $('bEndAgain').disabled = ag.disabled; $('bEndAgain').hidden = !ag.show;
    $('endOffer').hidden = !O?.rematchOffered;
    $('endOffer').textContent = O?.rematchOffered ? O.opp.name + ' te pide la revancha.' : '';
  }
}
function animateDelta(el, d) {
  const fmt = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v);
  if (reducedMotion() || !d) { el.textContent = fmt(d); return; }
  el.textContent = fmt(0);
  const t0 = performance.now() + 260;
  const step = t => {
    const k = reducedMotion() ? 1 : Math.max(0, Math.min(1, (t - t0) / 560));
    const text = fmt(Math.round(d * (1 - Math.pow(1 - k, 3))));
    if (el.textContent !== text) el.textContent = text;
    if (k < 1) ELOANIM = requestAnimationFrame(step);
  };
  ELOANIM = requestAnimationFrame(step);
}
function renderEndComp() {
  const cb = $('endComp'), c = G.comp;
  cancelAnimationFrame(ELOANIM);
  cb.hidden = c?.type === 'bot' || (!c && G.kind !== 'online');
  if (cb.hidden) { cb.textContent = ''; return; }
  const rating = (label, value, d, detail) => {
    cb.innerHTML = '<div class="eloLine"><span>' + label + '</span><span class="endRating"><b>' + esc(String(value)) +
      '</b><span class="delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '" id="endDelta"></span></span><small>' + esc(detail) + '</small></div>';
    if (typeof d === 'number') animateDelta($('endDelta'), d);
  };
  if (G.kind === 'online') {
    const O = G.online, d = O.delta;
    if (O.ratings) rating(d == null ? 'Tu primer Elo en línea' : 'Tu Elo en línea', O.mine.rating, d, VARS[G.variant].name + ' · ' + tcCatName(G.tc));
    else cb.innerHTML = '<div class="eloLine">Partida amistosa: tu Elo no cambia.</div>';
    if (O.torneo && G.over.reason !== 'aborted') {
      const pts = !G.over.winner ? 1 : G.over.winner === G.me ? 2 : 0;
      cb.insertAdjacentHTML('beforeend', '<p class="eqEndPts">' + ic('trophy') + (pts === 2 ? 'Sumas 2 puntos para tu equipo en el torneo.' : pts === 1 ? 'Sumas 1 punto para tu equipo en el torneo.' : 'Esta partida no suma puntos para tu equipo.') + '</p>');
    }
    return;
  }
  if (c.type === 'placement') {
    if (c.skipped) { cb.innerHTML = '<div class="eloLine"><span>Aún no hay Elo estimado: juega al menos ' + PLACEMENT_MOVES + ' jugadas propias en una nivelación.</span></div>'; return; }
    if (!c.done && endState.analysis === 'failed') { cb.hidden = true; return; }
    if (!c.done) { cb.innerHTML = '<div class="eloLine"><span class="spin" aria-hidden="true"></span><span>Calculando tu Elo…</span></div>'; return; }
    cb.innerHTML = '<div class="eloLine"><span>Tu Elo estimado</span><b>' + c.est + '</b><small>' + tierOf(c.est) + ' · según tu precisión y el resultado</small></div>' + (PROF ? '' : '<button type="button" class="lnk" data-act="prof">Crea tu perfil para guardar tu Elo</button>');
    return;
  }
  const after = c.after ?? RT?.elo;
  if (after == null) { cb.hidden = true; return; }
  rating('Tu Elo contra la computadora', after, c.delta || 0, tierOf(after) + (c.before == null ? '' : ' · antes tenías ' + c.before));
}
function openEnd() {
  // finishGame ya deja ver la última posición antes de llamar a openEnd.
  if (!G?.over || ROUTE !== 'jugar' || document.querySelector('.modal:not([hidden])')) return;
  if (endState?.result === G.over) { fillEnd(); return; }
  endState = { result: G.over };
  renderEndResult();
  fillEnd();
  $('mEnd').hidden = false;
  $('endBox').scrollTop = 0;
  syncEndLayout();
  document.addEventListener('click', dismissEndOutside, true);
  if (!isPhone()) { const r = $('frame').getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) window.scrollTo({ top: Math.max(0, r.top + window.scrollY - Math.max(0, (innerHeight - r.height) / 2)), behavior: 'auto' }); }
  $('endBox').focus({ preventScroll: true });
}
function syncEndLayout() {
  if (!endState) return;
  $('endScrim').hidden = !isPhone();
  $('endBox').setAttribute('aria-modal', String(isPhone()));
}
function dismissEndOutside(e) {
  if (!isPhone() && !e.target.closest('#mEnd, .modal')) closeEnd(false);
}
function closeEnd(restoreFocus = true) {
  if ($('mEnd').hidden) return;
  cancelAnimationFrame(ELOANIM);
  document.removeEventListener('click', dismissEndOutside, true);
  endState = null;
  $('mEnd').hidden = true; $('endScrim').hidden = true;
  if (G && !idle() && G.over) { renderHeader(); updateChrome(); sizeBoard(); }
  if (restoreFocus && ROUTE === 'jugar') focusSquare(boardCursor);
}
matchMedia('(max-width: 767px)').addEventListener?.('change', syncEndLayout);
$('endScrim').addEventListener('click', closeEnd);
$('mEnd').addEventListener('click', e => { if (e.target === e.currentTarget || e.target.closest('[data-close]')) closeEnd(); });
$('mEnd').addEventListener('keydown', e => {
  if (isPhone()) keepDialogFocus(e, $('endBox'));
  if (['Home', 'End', 'ArrowLeft', 'ArrowRight', 'f', 'F'].includes(e.key)) e.stopPropagation();
});
sheetDrag($('endBox'));
function endAgain() {
  if (G.kind === 'online' && G.online.torneo) { eqBackToTorneo(G.online.torneo, false); return; }
  if (G.kind === 'online') { if (netSend({ t: 'rematch', id: G.online.id, action: 'offer' })) { G.online.rematchSent = true; fillEnd(); renderHeader(); if (!G.online.rematchOffered) toast('Revancha enviada a ' + lb().opp + '.'); } return; }
  closeEnd();
  if (G.comp?.type === 'bot') { startBotGame(RIVALS.find(x => x.id === G.comp.rival.id) || botFor(G.comp.rival.elo), G.tc, G.variant); return; }
  if (G.comp) { if (G.comp.type === 'placement') { if (RT) findRival(); else startPlacement(); return; } const r = RIVALS.find(x => x.id === G.comp.rival.id); if (r) openVs(r); else findRival(); return; }
  newPlay({ me: S.color === 'r' ? (Math.random() < 0.5 ? 1 : -1) : G.me, variant: G.variant, level: G.level, tc: G.tc });
  toast('Revancha en nivel ' + LEVELS[G.level].name + '.');
}
function endNew() { if (G.kind === 'online' && G.online.torneo) { eqBackToTorneo(G.online.torneo, true); return; } closeEnd(); if (G.kind === 'online') openNew('net'); else openNew(G.comp ? 'cpu' : PP.mode); }
function endReview() {
  closeEnd(!isPhone());
  // La revisión abre en la pestaña «Partida» (tablero, entrenador y jugadas); el análisis completo
  // queda a un toque en «Análisis».
  const coach = $('shell').classList.contains('live');
  setTab('partida');
  const [view, sure] = reviewStart();
  setView(view, false);
  REVIEW_WAIT = sure ? null : { id: G.id, view: G.view };
  if (coach) { window.scrollTo(0, 0); pump(); }
  else if (isPhone()) $('gtabs').scrollIntoView({ block: 'start', behavior: 'auto' });
}
// La revisión empieza en la primera jugada (no en la posición inicial, donde el entrenador no tiene nada
// que comentar) y se recorre en orden; «Siguiente momento clave» lleva a los errores y «Inicio» vuelve al principio.
let REVIEW_WAIT = null;
function reviewStart() {
  return [Math.min(1, G.ucis.length), true];
}
function reviewRetarget() {
  const w = REVIEW_WAIT;
  if (!G || G.id !== w.id || !G.over) { REVIEW_WAIT = null; return; }
  if (!allAnalyzed()) return;
  REVIEW_WAIT = null;
  if (G.view === w.view && ROUTE === 'jugar') setView(reviewStart()[0], false);
}

// ───── Inicio
function activeDays() { return new Set(DAYS.concat(H.map(h => dayKey(h.date)))); }
function daysStreak(days = activeDays()) {
  let n = 0, d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function dayKey(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
let DAYS = Array.isArray(load('ajz-dias')) ? load('ajz-dias').filter(x => typeof x === 'string').slice(-90) : [];
function markDay() { const k = dayKey(Date.now()); if (!DAYS.includes(k)) { DAYS = DAYS.concat(k).slice(-90); save('ajz-dias', DAYS); } }
function homeSession() {
  const s = liveGame() ? G : parkedGame() || (idle() ? savedSession : G);
  return s && ((s.mode === 'play' && !s.over) || (s.mode === 'puzzle' && !s.puz?.solved)) ? s : null;
}
function homeStart() {
  if (homeSession()) {
    audioInit();
    go('jugar', { noFocus: true });
    if (idle() || (!liveGame() && parkedGame())) resumeGame();
    else { setView(G.ucis.length, false); setTab('partida'); }
    return;
  }
  // Inicio abre la preparación. Solo «Jugar» en esa pantalla crea una partida.
  S.variant = 'standard';
  PP.tcOpen.cpu = false;
  openNew('cpu');
}
on('bHeroPlay', 'click', homeStart);
function renderHomeSetup() {
  const ss = homeSession();
  $('homePieces').hidden = !!ss;
  $('homeMini').hidden = $('homeAnother').hidden = !ss;
  // Una partida en línea o un reto con Elo empezado se terminan antes de abrir otra.
  if (ss?.kind === 'online' || ratedStarted(ss)) $('homeAnother').hidden = true;
  $('homeNetSub').textContent = NET.seek ? 'Buscando rival…' : NET.probed && !NET.ok ? 'Cómo conectarte' : 'Buscar rival';
  if (ss) {
    const key = ss.id + ':' + ss.ucis.join(' ');
    if ($('homeMini').dataset.position !== key) {
      $('homeMini').innerHTML = sessionMini(ss);
      $('homeMini').dataset.position = key;
    }
    $('homeStartTitle').textContent = ss.mode === 'puzzle' ? 'Continuar ejercicio' : 'Continuar partida';
    $('homeStartSub').textContent = sessionLine(ss);
  } else {
    $('homeStartTitle').textContent = 'Contra la computadora';
    $('homeStartSub').textContent = 'Elige la dificultad y el ritmo';
  }
}

// Partidas de exhibición: solo se actualiza este diagrama, sin reloj, audio ni guardado.
const preview = $('homeBoard');
const exhibition = [...openings, legalExample];
const demo = { index: 0, ply: 0, timer: 0, paused: false, visible: false, cells: {} };
function showOpening(index) {
  demo.index = (index + exhibition.length) % exhibition.length;
  const { title, moves, notes } = exhibition[demo.index];
  demo.moves = moves;
  demo.engine = demo.engine || createEngine();
  demo.engine.load(START, 'standard');
  demo.ply = 0;
  demo.capture = '';
  demo.grade = null;
  const previous = preview.firstElementChild;
  preview.querySelector('.outgoing')?.remove();
  preview.querySelector('.bdg')?.remove();
  preview.insertAdjacentHTML('afterbegin', miniBoard(START, false));
  Array.from(preview.firstChild.children).forEach((cell, i) => {
    const file = 'abcdefgh'[i % 8], rank = 8 - (i >> 3);
    demo.cells[file + rank] = cell;
    if (i % 8 === 0) cell.dataset.rank = rank;
    if (i >= 56) cell.dataset.file = file;
  });
  $('demoName').textContent = title;
  $('studyOpening').setAttribute('aria-label', 'Estudiar ' + title);
  $('demoMove').textContent = 'Inicio';
  $('demoGrade').textContent = '';
  $('demoDetail').title = notes[0];
  if (previous && !reducedMotion() && !demo.paused && demo.visible) {
    previous.classList.add('outgoing');
    const fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-in-out' });
    fade.onfinish = () => previous.remove();
  } else previous?.remove();
  syncDemo();
}
function demoSlide(from, to, ms, lift) {
  const a = demo.cells[from], b = demo.cells[to], piece = a.querySelector('.mp'), victim = b.querySelector('.mp');
  b.append(piece);
  if (!ms) { victim?.remove(); return; }
  if (victim) {
    victim.classList.add('taken');
    victim.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.72)' }],
      { duration: ms * .34, delay: ms * .47, easing: 'ease-in', fill: 'forwards' }).onfinish = () => victim.remove();
  }
  const x = (from.charCodeAt(0) - to.charCodeAt(0)) / .95, y = (+to[1] - +from[1]) / .95;
  // Una curva de principio a fin. La elevación de la talla no interrumpe el avance.
  piece.style.zIndex = 2;
  const flight = piece.animate(flightPath(x, y, lift),
    { duration: ms, easing: 'cubic-bezier(.35,0,.30,1)' });
  flight.onfinish = flight.oncancel = () => piece.style.removeProperty('z-index');
}
function demoStep(animate) {
  const game = demo.engine, uci = demo.moves[demo.ply];
  const legal = game.legal(), m = legal.find(x => game.uci(x) === uci);
  const san = game.san(m), from = uci.slice(0, 2), to = uci.slice(2, 4), dest = (m >> 7) & 127;
  const meta = moveMeta(game, m), mover = game.turn(), taken = (m >> 17) === 2 ? 100 : VALS[Math.abs(game.piece(dest))];
  const a = openingEval(demo.moves.slice(0, demo.ply).join(' '));
  const moveLabel = (1 + (demo.ply >> 1)) + (demo.ply % 2 ? '… ' : '. ') + sanEs(san);
  game.make(m);
  demo.ply++;
  const b = san.endsWith('#') ? { score: mover * MATEV, over: 'mate' } : openingEval(demo.moves.slice(0, demo.ply).join(' '));
  if (b) b.lastSac = meta.pc < 6 ? game.seeAt(dest) - taken : 0;
  const grade = demo.grade = a && b && gradeMove({ ...a, n: legal.length }, b, uci, mover, meta, demo.capture === to);
  demo.capture = meta.cap ? to : '';
  preview.querySelector('.bdg')?.remove();
  preview.querySelectorAll('.last').forEach(c => { c.classList.remove('last'); c.querySelector('.wash')?.remove(); });
  for (const pos of [from, to]) {
    const cell = demo.cells[pos], wash = document.createElement('span');
    cell.classList.add('last');
    wash.className = 'wash';
    cell.prepend(wash);
    if (animate) wash.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 195, easing: 'ease-out' });
  }
  const distance = Math.hypot(from.charCodeAt(0) - to.charCodeAt(0), to[1] - from[1]);
  const ms = animate ? Math.min(440, 300 + 25 * distance) : 0;
  demoSlide(from, to, ms, meta.pc === 2 ? .17 : .06);
  if (san.startsWith('O-O')) {
    const long = san.startsWith('O-O-O');
    demoSlide((long ? 'a' : 'h') + from[1], (long ? 'd' : 'f') + from[1], animate ? ms + 58 : 0, .02);
  }
  $('demoDetail').title = exhibition[demo.index].notes[demo.ply];
  $('demoMove').textContent = moveLabel;
  const label = $('demoGrade');
  label.textContent = grade ? clsLabel(grade) : '';
  if (grade) {
    const arrival = ms * .92;
    const seal = gradeSeal(grade, arrival);
    placeSeal(seal, dest >> 4, dest & 7);
    preview.append(seal);
    label.style.setProperty('--tone', CLS[grade.c].col);
    if (animate) label.animate([{ opacity: 0, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
      { duration: 180, delay: arrival, fill: 'backwards', easing: 'ease-out' });
  }
}
function syncDemo() {
  const reduced = reducedMotion();
  const stopped = ROUTE !== 'inicio' || document.hidden || !demo.visible || demo.paused || reduced;
  const control = $('demoPause');
  const title = reduced ? 'Avanzar una jugada' : demo.paused ? 'Reanudar exhibición' : 'Pausar exhibición';
  if (control.title !== title) {
    control.title = title;
    control.setAttribute('aria-label', title);
    control.querySelector('use').setAttribute('href', reduced || demo.paused ? '#i-play' : '#i-pause');
  }
  preview.classList.toggle('stopped', stopped);
  if (stopped) {
    clearTimeout(demo.timer); demo.timer = 0;
    preview.getAnimations({ subtree: true }).forEach(a => { if (a.effect.getTiming().iterations !== Infinity) a.finish(); });
    $('demoGrade').getAnimations().forEach(a => a.finish());
    return;
  }
  if (demo.timer || !demo.moves) return;
  const end = demo.ply === demo.moves.length;
  demo.timer = setTimeout(() => {
    demo.timer = 0;
    if (end) showOpening(demo.index + 1);
    else { demoStep(true); syncDemo(); }
  }, end ? 2350 : !demo.ply ? 1050 : demo.grade?.c === 'maestra' ? 1850 : 1250);
}
function changeOpening(delta) {
  clearTimeout(demo.timer); demo.timer = 0;
  showOpening(demo.index + delta);
}
on('demoPrev', 'click', () => changeOpening(-1));
on('demoNext', 'click', () => changeOpening(1));
on('demoPause', 'click', () => {
  if (reducedMotion()) {
    if (demo.ply === demo.moves.length) changeOpening(1);
    else demoStep(false);
    return;
  }
  demo.paused = !demo.paused;
  syncDemo();
});
new IntersectionObserver(([entry]) => { demo.visible = entry.isIntersecting; syncDemo(); }).observe(preview);
document.addEventListener('visibilitychange', syncDemo);
motionQuery.addEventListener?.('change', syncDemo);
function renderHome() {
  renderHomeSetup();
  if (!demo.moves) showOpening(0);
  else syncDemo();
  $('homePuzzles').textContent = PZ.size ? PZ.size + ' de ' + PUZ.length + ' resueltos' : 'Practica el jaque mate';
  $('homeAnalysis').textContent = H.length ? 'Revisa tus últimas partidas' : 'Ejemplo o partida en PGN';
  renderHomeHistory();
}
let homeHistoryKey;
function renderHomeHistory() {
  const recent = H.slice(0, 3), today = new Date();
  $('homeLow').hidden = !recent.length && !DAYS.length && !PROF && !RT;
  if ($('homeLow').hidden) return;
  const key = JSON.stringify([recent.map(g => g.id), PROF, RT?.elo, DAYS.at(-1), dayKey(today)]);
  if (key === homeHistoryKey) return;
  homeHistoryKey = key;
  $('homeRecent').hidden = !recent.length;
  $('homeGames').innerHTML = recent.map(g => {
    const outcome = gameOutcome(g), result = resultNames[outcome];
    const rival = historyRival(g);
    const count = Math.ceil(g.ucis.split(' ').filter(Boolean).length / 2);
    const date = new Date(g.date).toLocaleDateString('es', { day: 'numeric', month: 'short' });
    const detail = [date, count + (count === 1 ? '\u00a0jugada' : '\u00a0jugadas'), g.variant !== 'standard' ? VARS[g.variant]?.name : opName(g.op)].filter(Boolean).join(' · ');
    return '<button class="recentGame" type="button" data-h="' + esc(g.id) + '">' + sessionMini(g) +
      '<span><strong>' + esc(rival) + '</strong><small>' + esc(detail) + '</small></span><span class="gameResult ' +
      (outcome === 'd' ? '' : outcome === 'w' ? 'up' : 'down') + '">' + result + '</span><span class="sr-only">Revisar partida</span>' + ic('next') + '</button>';
  }).join('');
  $('idRow').innerHTML = profAvatar('xs') + '<button type="button" data-act="prof">' + (PROF ? esc(PROF.alias) : 'Crear perfil') + '</button>' +
    (RT ? '<a href="#clasificacion">' + 'Elo vs. CPU ' + eloTx(RT) + '</a>' : '');
  const days = activeDays(), streak = daysStreak(days);
  $('homeStreak').textContent = streak ? streak + (streak === 1 ? ' día de racha' : ' días de racha') : 'Últimos 7 días';
  $('homeWeek').innerHTML = weekHTML(days, today);
}
function weekHTML(days, today = new Date(), dates = false) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today);
    date.setDate(today.getDate() - 6 + i);
    const active = days.has(dayKey(date));
    const title = date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }) + (active ? ': con actividad' : ': sin actividad');
    return '<span role="img" aria-label="' + title + '" title="' + title + '">' + (i === 6 ? 'Hoy' : 'DLMMJVS'[date.getDay()]) +
      '<i class="' + (active ? 'mp w' : '') + '">' + (active ? glyph(1) : dates ? date.getDate() : '') + '</i></span>';
  }).join('');
}

// ───── Historial (Analizar, Progreso, Inicio)
const resultNames = { w: 'Victoria', l: 'Derrota', d: 'Tablas' };
function historyRival(g) {
  return g.riv || (g.cmp === 'placement' ? 'Nivelación' : 'Computadora · ' + (LEVELS[g.level] || LEVELS.medio).name);
}
function historyAvatar(g) {
  const rival = (g.cmp === 'rated' || g.cmp === 'bot') && RIVALS.find(r => r.name === g.riv);
  return rival ? rivAvatar(rival) : g.cmp === 'online' ? playerAvatar({ name: g.riv, ...g.avatar }) :
    '<span class="stPiece mp w">' + glyph(Math.max(1, LKEYS.indexOf(g.level) + 1)) + '</span>';
}
function emptyHTML(icon, title, text, btn, act) {
  return '<div class="emptyS"><span class="eIc">' + ic(icon) + '</span><b>' + esc(title) + '</b><p>' + esc(text) + '</p>' + (btn ? '<button type="button" class="btn pri" data-home="' + act + '">' + esc(btn) + '</button>' : '') + '</div>';
}
// Mismo tablero, sin guardar el estudio como si fuera una partida del jugador.
function openStudy({ title, moves, notes }, ply) {
  if (compBusy()) return;
  setup(newG({ kind: 'import', mode: 'review', title, me: 1 }), moves);
  G.study = notes;
  G.view = ply;
  const status = E.status();
  if (status.over) G.over = status;
  render(); pump(); scrollToBoard();
  $('paneAnalisis').scrollTop = 0;
  requestAnimationFrame(() => $('study').focus({ preventScroll: true }));
  say(title + '. ' + $('studyNote').textContent);
}
function renderStudy() {
  $('studyName').textContent = G.title;
  $('studyMove').textContent = G.view ? moveLabelEs(G.view - 1) : 'Posición inicial';
  const note = G.study[G.view];
  if ($('studyNote').textContent !== note) $('studyNote').textContent = note;
  $('studyPrev').disabled = $('studyReset').disabled = G.view === 0;
  $('studyNext').disabled = live();
  $('studyPlay').hidden = !canPlayFromHere();
}
on('studyOpening', 'click', () => openStudy(exhibition[demo.index], demo.ply));
on('studyPrev', 'click', () => setView(G.view - 1));
on('studyNext', 'click', () => { audioInit(); setView(G.view + 1); });
on('studyReset', 'click', () => setView(0, false));
on('studyPlay', 'click', playFromHere);
function renderPracticeCard() {
  const n = practiceCount();
  if ($('pzPractice')._count === n) return;
  $('pzPractice')._count = n;
  $('pzPractice').hidden = !n;
  if (n) $('pzPractice').innerHTML = '<span class="hIc" aria-hidden="true">' + ic('refresh') + '</span><div><b>Practica tus errores</b><span>' + (n === 1 ? 'Busca una jugada mejor en una posición' : 'Vuelve a intentarlo en ' + n + ' posiciones') + ' de la partida que acabas de revisar.</span></div><button type="button" class="btn pri" id="bPzPractice">Practicar</button>';
}

// ───── Ejercicios
function renderPuzzles() {
  if (ROUTE !== 'ejercicios') return;
  $('pzCount').textContent = PZ.size + '/' + PUZ.length;
  $('pzProgress').max = PUZ.length; $('pzProgress').value = PZ.size;
  $('pzNext').firstChild.textContent = PZ.size === PUZ.length ? 'Repasar' : PZ.size || G.mode === 'puzzle' ? 'Siguiente' : 'Empezar';
  let total = 0;
  const next = nextPuzzleId(), grid = $('pzGrid');
  grid.querySelector('.pzNone')?.remove();
  PUZ.forEach((p, i) => {
    const done = PZ.has(p.id), cur = G.mode === 'puzzle' && G.puz.id === p.id;
    const visible = !((puzzleFilter === 'done' && !done) || (puzzleFilter === 'pending' && done));
    if (visible) total++;
    const status = done ? 'Resuelto' : cur ? 'En el tablero' : p.id === next ? 'Siguiente' : '';
    const side = p.fen.split(' ')[1] === 'b' ? 'negras' : 'blancas';
    let button = grid.children[i];
    if (!button) {
      button = document.createElement('button');
      button.type = 'button'; button.dataset.p = p.id;
      // El nombre accesible sale del texto visible (más «Ejercicio» para lectores de pantalla), así coincide
      // con lo que se lee en la tarjeta en cualquier ancho. Los espacios separan las palabras para el control por voz.
      button.innerHTML = '<span class="pzI"><span class="sr-only">Ejercicio </span><span>' + String(i + 1).padStart(2, '0') + '</span> <b>' + esc(p.title) + '</b></span>' + miniBoard(p.fen) +
        '<span class="pzMeta"><span class="pzSide ' + side + '" title="Juegan ' + side + '"><span class="cPc ' + (side === 'negras' ? 'b' : 'w') + '" aria-hidden="true">' + glyph(6) + '</span><span class="pzLong">Juegan ' + side + '</span><span class="pzShort">' + cap1(side) + '</span></span> <span class="pzN">Mate en ' + p.n + '</span></span>';
      grid.append(button);
    }
    if (button.hidden === visible) button.hidden = !visible;
    const cls = 'pzc' + (done ? ' done' : '') + (cur ? ' cur' : '') + (!done && p.id === next ? ' next' : '');
    if (button.className === cls) return;
    button.className = cls;
    if (cur) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
    const meta = button.lastElementChild;
    meta.querySelectorAll('.pzState, .pzSr, .i').forEach(e => e.remove());
    if (status) meta.insertAdjacentHTML('beforeend', done ? ic('check') + '<span class="sr-only pzSr"> ' + status + '</span>' : '<span class="pzState"> ' + status + '</span>');
  });
  $('pzVisible').textContent = total + (total === 1 ? ' ejercicio' : ' ejercicios');
  if (!total) grid.insertAdjacentHTML('beforeend', '<div class="card pzNone">' + (puzzleFilter === 'done' ? emptyHTML('target', 'Todavía no has resuelto ninguno', 'Empieza por el primero: son mates en una jugada.', 'Empezar', 'puzzle') : emptyHTML('check', '¡Completaste todos los ejercicios!', 'En «Resueltos» puedes repasarlos cuando quieras.', '', '')) + '</div>');
  renderPracticeCard();
}
function renderVsTc() { tcPick($('vsTc'), 'vs', VSTC, {}); }

// ───── Progreso. El marcador de la computadora incluye todas las partidas;
// para el juego en línea solo conocemos las conservadas en el historial local.
function gameOutcome(g) {
  const winner = g.res === '1-0' ? 1 : g.res === '0-1' ? -1 : 0;
  return !winner ? 'd' : winner === g.me ? 'w' : 'l';
}
function progressRow(g) {
  const result = gameOutcome(g), label = resultNames[result];
  const moves = Math.ceil(g.ucis.split(' ').filter(Boolean).length / 2);
  const date = new Date(g.date).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  const who = historyRival(g);
  const detail = [g.variant && g.variant !== 'standard' ? VARS[g.variant]?.name : opName(g.op), moves + (moves === 1 ? '\u00a0jugada' : '\u00a0jugadas')].filter(Boolean).join(' · ');
  const delta = typeof g.d === 'number' ? ' ' + (g.d > 0 ? '+' : g.d < 0 ? '−' : '') + Math.abs(g.d) : '';
  return '<button type="button" data-h="' + esc(g.id) + '" class="stRow"><span class="sr-only">Revisar partida contra </span>' + historyAvatar(g) +
    '<span class="stOpponent"><b>' + esc(who) + '</b><small title="' + esc(detail) + '">' + esc(detail) + '</small></span>' +
    (typeof g.acc === 'number' ? '<span class="stAcc">' + g.acc + ' %<small>Precisión</small></span>' : '') +
    '<span class="stResult"><b class="outcome ' + result + '">' + label + delta + '</b><small>' + date + '</small></span>' + ic('next') + '</button>';
}
function progressGames() {
  const key = $('stScope').value, online = key === 'online';
  return H.filter(g => online ? g.cmp === 'online' : g.cmp !== 'online' && (key === 'cpu' || g.level === key));
}
function showProgressGames() {
  const list = progressGames(), all = $('stMore').getAttribute('aria-expanded') === 'true';
  $('stRecent').hidden = !list.length;
  $('stMore').hidden = list.length <= 5;
  $('stMore').textContent = all ? 'Ver menos' : 'Ver todas (' + list.length + ')';
  $('hist').innerHTML = (all ? list : list.slice(0, 5)).map(progressRow).join('');
}
function renderScore() {
  const key = $('stScope').value, online = key === 'online';
  let t = ST.lv[key] || ST;
  if (online) {
    t = { w: 0, d: 0, l: 0 };
    for (const g of progressGames()) t[gameOutcome(g)]++;
  }
  const total = t.w + t.d + t.l;
  const pct = n => total ? n * 100 / total : 0;
  const dial = '<div class="stDial" aria-hidden="true" style="--win:' + pct(t.w) + '%;--draw:' + pct(t.w + t.d) + '%"><div><b>' + total + '</b>' + (total === 1 ? 'partida' : 'partidas') + '</div></div>';
  // Los tres porcentajes redondeados deben sumar cien incluso con tercios.
  const results = [['w', 'Ganadas'], ['d', 'Tablas'], ['l', 'Perdidas']].map(([key, name]) => {
    const value = pct(t[key]);
    return { key, name, share: Math.floor(value), remainder: value % 1 };
  });
  const missing = total ? 100 - results.reduce((sum, r) => sum + r.share, 0) : 0;
  for (const row of [...results].sort((a, b) => b.remainder - a.remainder).slice(0, missing)) row.share++;
  const legend = results.map(({ key, name, share }) =>
    '<div class="outcome ' + key + '"><span>' + name + '</span><b>' + t[key] + '</b><small>' + share + ' %</small></div>').join('');
  $('resultBar').innerHTML = '<div class="stScore">' + dial + '<div class="stLegend">' + legend + '</div></div>' +
    (online ? '<p class="small">Solo se cuentan las partidas en línea de tu historial en este navegador.</p>' : '');
  showProgressGames();
}
on('stScope', 'change', () => { $('stMore').setAttribute('aria-expanded', 'false'); renderScore(); });
on('stMore', 'click', () => {
  $('stMore').setAttribute('aria-expanded', String($('stMore').getAttribute('aria-expanded') !== 'true'));
  showProgressGames();
});
function renderStats() {
  const t = ST, games = t.played > 0 || H.length > 0, days = activeDays(), streak = daysStreak(days), nr = netBestRating();
  const sub = countryName(PROF?.country) || (PROF ? 'Desde ' + new Date(PROF.created).toLocaleDateString('es', { month: 'short', year: 'numeric' }) : '');
  $('stProfile').innerHTML = (PROF ? profAvatar('lg') : playerAvatar({ col: 0, av: 1 }, 'lg')) +
    '<span><b>' + esc(PROF?.alias || 'Invitado') + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') +
    '<span class="phEdit">' + ic(PROF ? 'edit' : 'user') + (PROF ? 'Editar perfil' : 'Crear perfil') + '</span></span>';
  $('stElo').innerHTML = ic('trophy') + '<span>' + ([RT ? 'Elo vs. CPU ' + eloTx(RT) : '', nr ? 'En línea ' + nr.r : ''].filter(Boolean).join(' · ') || 'Medir mi nivel') + '</span>' + ic('next');
  $('stStreak').textContent = streak ? streak + (streak === 1 ? ' día de racha' : ' días de racha') : 'Últimos 7 días';
  $('stWeek').innerHTML = weekHTML(days, new Date(), true);
  $('dataTools').hidden = !games && !PZ.size && !days.size;
  if ($('dataTools').hidden) $('dataTools').open = false;
  const records = [];
  if (t.best || H.some(g => g.acc === 0)) records.push(['target', 'Mejor precisión', t.best + ' %']);
  if (t.maestras) records.push(['crown', 'Jugadas brillantes', t.maestras]);
  if (t.fixes) records.push(['refresh', 'Errores corregidos', t.fixes]);
  $('stRecords').hidden = !records.length;
  $('stMarks').innerHTML = records.map(([icon, name, value]) => '<div>' + ic(icon) + '<span>' + name + '</span><b>' + value + '</b></div>').join('');
  const ss = homeSession(), next = PUZ.find(p => !PZ.has(p.id)) || PUZ[0];
  $('stSolved').innerHTML = PZ.size + ' de ' + PUZ.length + ic('next');
  $('stSteps').innerHTML = PUZ.map(p => '<i' + (PZ.has(p.id) ? ' class="solved"' : '') + '></i>').join('');
  $('stPuzzle').innerHTML = miniBoard(next.fen) + '<div><b>' + esc(next.title) + '</b><p>Mate en ' + next.n + ' · ' + (next.fen.split(' ')[1] === 'b' ? 'Negras' : 'Blancas') +
    '</p><button type="button" class="btn sm" data-home="exercise" data-id="' + next.id + '">' + (PZ.size === PUZ.length ? 'Repasar' : 'Resolver') + ic('arrow') + '</button></div>';
  $('stEmpty').hidden = games;
  $('stFull').hidden = !games;
  if (!games) {
    $('stRecent').hidden = true;
    $('stMore').setAttribute('aria-expanded', 'false');
    $('hist').replaceChildren();
    const resume = ss && ss.mode === 'play';
    $('stEmpty').innerHTML = '<div><h2>' + (resume ? 'Partida en curso' : 'Tu primera partida') + '</h2><p>' +
      (resume ? esc(sessionLine(ss)) : 'Al terminar, aquí verás tu resultado y podrás repasar cada jugada.') +
      '</p><button type="button" class="btn pri" data-home="' + (resume ? 'resume' : 'play') + '">' + ic('play') + (resume ? 'Continuar' : 'Jugar una partida') + '</button></div>' +
      (resume ? sessionMini(ss) : '<svg class="scorebook" viewBox="0 0 260 226" aria-hidden="true"><use href="#scorebook"/></svg>');
    return;
  }
  const scope = $('stScope'), current = scope.value;
  const levels = LKEYS.filter(k => t.lv[k].w + t.lv[k].d + t.lv[k].l);
  const options = (t.played ? '<option value="cpu">Computadora</option>' : '') +
    (H.some(g => g.cmp === 'online') ? '<option value="online">En línea</option>' : '') +
    (levels.length > 1 ? '<optgroup label="Por nivel">' + levels.map(k => '<option value="' + k + '">' + LEVELS[k].name + '</option>').join('') + '</optgroup>' : '');
  if (scope.innerHTML !== options) scope.innerHTML = options;
  if (Array.from(scope.options).some(o => o.value === current)) scope.value = current;
  scope.disabled = scope.options.length < 2;
  renderScore();
}

// ───── Ajustes
function renderSettings() {
  if (!$('themes').firstElementChild) $('themes').innerHTML = Object.keys(THEMES).map(k => '<button type="button" class="thO" role="radio" data-v="' + k + '"><span class="sw" style="--a:' + THEMES[k][0] + ';--b:' + THEMES[k][1] + ';--c:' + THEMES[k][2] + '"></span>' + THEMES[k][4] + '</button>').join('');
  for (const b of $('themes').children) b.setAttribute('aria-checked', String(b.dataset.v === S.theme));
  document.querySelectorAll('#appearance .opt').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === S.appearance)));
  ['sound', 'anim', 'coords', 'bar', 'live', 'learn'].forEach(k => { $('s_' + k).checked = !!S[k]; });
  $('s_volume').value = S.volume;
  renderVolume();
}
function renderVolume() {
  $('s_volume').disabled = !$('s_sound').checked;
  $('s_volumeVal').value = $('s_volume').value + ' %';
  $('s_volume').style.setProperty('--played', $('s_volume').value + '%');
  for (const b of $('sampleSounds').children) b.disabled = $('s_volume').disabled || !S.volume;
}
on('sampleSounds', 'click', e => {
  const b = e.target.closest('[data-sound]');
  if (!b) return;
  audioInit();
  sfx(b.dataset.sound, 0, b.dataset.sound === 'move' ? 1 : 3);
});
on('s_sound', 'change', renderVolume);
on('s_volume', 'input', e => { S.volume = e.target.valueAsNumber; applyVolume(); renderVolume(); });
on('s_volume', 'change', () => { save('ajz-set', S); audioInit(); sfx('move'); });
function applyAppearance() {
  const root = document.documentElement, theme = THEMES[S.theme] || THEMES.madera;
  root.dataset.theme = S.appearance;
  root.dataset.motion = S.anim ? 'on' : 'off';
  $('frame').dataset.material = S.theme;
  root.dataset.material = S.theme;
  ['--lt', '--dk', '--fr', '--co'].forEach((prop, i) => $('frame').style.setProperty(prop, theme[i]));
  root.style.setProperty('--preview-light', theme[0]);
  root.style.setProperty('--preview-dark', theme[1]);
  for (const diagram of [preview, $('anaBoard')]) {
    diagram.dataset.material = S.theme;
    diagram.style.setProperty('--fr', theme[2]);
    diagram.classList.toggle('withCoords', !!S.coords);
  }
  $('anaBoard').style.setProperty('--co', theme[3]);
  syncDemo();
  const bg = themeNow() === 'dark' ? '#14100c' : '#f7f2ea';
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { if (S.appearance === 'system') m.content = m.media.includes('dark') ? '#14100c' : '#f7f2ea'; else m.content = bg; });
  renderThemeBtn();
}

// ───── Perfil: al crear se avanza por pasos; al editar se puede guardar desde cualquier sección.
function showProfileStep(step, focus = true) {
  const steps = $('pfSteps'), next = !PROF && step < 2, back = !PROF && step > 0;
  const box = steps.closest('.mbox'), from = focus && !reducedMotion() ? box.offsetHeight : 0;
  PF.resize?.cancel();
  $('pfForm').classList.toggle('reverse', step < PF.step);
  PF.step = step;
  PF.reached = Math.max(step, PF.reached);
  steps.style.setProperty('--progress', step * 50 + '%');
  Array.from(steps.children).forEach((b, i) => {
    $(b.getAttribute('aria-controls')).hidden = i !== step;
    b.disabled = i > PF.reached + 1;
    b.classList.toggle('done', !PROF && i < step);
    if (i === step) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  if (step === 1) renderPfPick();
  if (step === 2) renderProfileLevel();
  $('pfSaveErr').hidden = true;
  $('pfPrev').innerHTML = back ? ic('prev') + 'Atrás' : 'Cancelar';
  $('pfSave').innerHTML = next ? 'Siguiente' + ic('next') : PROF ? 'Guardar cambios' : PFNEXT ? 'Crear y continuar' : 'Crear perfil';
  box.querySelector('.mBody').scrollTop = 0;
  if (focus) steps.children[step].focus({ preventScroll: true });
  if (from && from !== box.offsetHeight) {
    PF.resize = box.animate({ height: [from + 'px', box.offsetHeight + 'px'] }, { duration: 240, easing: 'cubic-bezier(.2,.78,.25,1)' });
  }
}
function canPickLevel() {
  return !RT && !pendingPlacement() && homeSession()?.comp?.type !== 'placement';
}
function renderProfileLevel() {
  const levels = $('pfLevels'), current = $('pfCurrent'), pick = canPickLevel();
  $('pfLevelIntro').hidden = levels.hidden = !pick;
  current.hidden = pick;
  if (!pick) {
    current.innerHTML = ic('trophy') + '<div><span>' + 'Contra la computadora' + '</span><b>' +
      (RT ? eloTx(RT) + ' Elo' : 'Tu nivelación') + '</b></div>';
    return;
  }
  if (!levels.firstChild) levels.innerHTML = START_LEVELS.map(([e, name, desc], i) =>
    '<button type="button" data-e="' + e + '"><span class="mp w" aria-hidden="true">' + glyph([1, 2, 4, 5][i]) + '</span>' +
    '<span><b>' + name + '</b><small>' + desc + '</small></span><strong>' + e + '</strong>' + ic('check') + '</button>').join('');
  for (const b of levels.children) b.setAttribute('aria-pressed', String(PF.level === +b.dataset.e));
}

// Vista previa en vivo
function renderPfPick() {
  if (!$('pfPiece').firstChild) {
    $('pfPiece').innerHTML = [2, 4, 3, 5, 6, 1, 0].map(t =>
      '<button type="button" role="radio" data-av="' + t + '" aria-label="' + (t ? cap1(PNAME[t]) : 'Mis iniciales') + '">' +
      (t ? '<span class="mp w">' + glyph(t) + '</span>' : '<span id="pfInitials" aria-hidden="true"></span>') + '</button>').join('');
    $('pfCol').innerHTML = AVC.map((c, i) => '<button type="button" role="radio" data-col="' + i + '" aria-label="' + AVN[i] + '" style="--tint:' + c + '">' + ic('check') + '</button>').join('');
  }
  for (const [id, key] of [['pfCol', 'col'], ['pfPiece', 'av']]) {
    for (const b of $(id).children) {
      const checked = +b.dataset[key] === PF[key];
      b.setAttribute('aria-checked', String(checked));
      b.tabIndex = checked ? 0 : -1;
    }
  }
  renderPfPreview();
}
function renderPfPreview() {
  const a = $('pfAlias').value.trim() || 'Tu alias';
  $('pfAvatar').innerHTML = playerAvatar({ ...PF, alias: a }, 'lg');
  $('pfInitials').textContent = initials(a);
  $('pfName').textContent = a;
  $('pfWhere').textContent = countryName(PF.country);
  $('pfDesign').hidden = !!PF.photo;
  $('pfAdjust').hidden = $('pfRemove').hidden = !PF.photo;
  $('pfUpload').textContent = PF.photo ? 'Cambiar foto' : 'Subir foto';
  $('pfPortrait').setAttribute('aria-label', $('pfUpload').textContent + ' de perfil');
}
let profileFrame = 0, countryMatches = [];
const countryRows = new Map();
function sizeProfile() {
  profileFrame = 0;
  const modal = $('mProf'), view = window.visualViewport;
  modal.classList.toggle('tight', (view?.height || innerHeight) < 240);
  if (!view) return;
  for (const [key, value] of [['top', view.offsetTop], ['left', view.offsetLeft], ['width', view.width], ['height', view.height]]) {
    modal.style[key] = value + 'px';
  }
  if (document.activeElement === $('pfAlias') && view.height < innerHeight - 80) {
    const body = modal.querySelector('.mBody');
    const fields = $('pfFields').getBoundingClientRect(), box = body.getBoundingClientRect();
    if (fields.bottom > box.bottom || fields.top < box.top) body.scrollTop += fields.top - box.top - 4;
  }
}
function queueProfileSize() {
  if (!profileFrame) profileFrame = requestAnimationFrame(sizeProfile);
}
function watchProfileViewport(open) {
  const view = window.visualViewport || window;
  if (open) {
    sizeProfile();
    view.addEventListener('resize', queueProfileSize);
    view.addEventListener('scroll', queueProfileSize);
  } else {
    cancelAnimationFrame(profileFrame);
    profileFrame = 0;
    view.removeEventListener('resize', queueProfileSize);
    view.removeEventListener('scroll', queueProfileSize);
  }
}
function closeCountryPicker() {
  const picker = $('pfCountryPicker');
  if (picker.hidden) return;
  picker.hidden = true;
  $('mProf').querySelector('.mbox').inert = false;
  $('pfCountry').setAttribute('aria-expanded', 'false');
  $('pfCountry').focus({ preventScroll: true });
}
function appendCountryRows(count = 20) {
  const list = $('pfCountryResults'), start = list.childElementCount;
  const rows = document.createDocumentFragment();
  for (let i = start; i < Math.min(start + count, countryMatches.length); i++) {
    const { code, label } = countryMatches[i];
    let row = countryRows.get(code);
    if (!row) {
      row = document.createElement('li');
      row.id = 'pfCountryOption-' + code;
      row.dataset.country = code;
      row.setAttribute('role', 'option');
      row.innerHTML = '<span>' + esc(label) + '</span><small aria-hidden="true">' + code + '</small>';
      countryRows.set(code, row);
    }
    row.setAttribute('aria-selected', code === PF.country);
    row.setAttribute('aria-posinset', i + 1);
    row.setAttribute('aria-setsize', countryMatches.length);
    rows.append(row);
  }
  list.append(rows);
}
function renderCountryResults() {
  const input = $('pfCountrySearch'), list = $('pfCountryResults');
  const query = countryKey(input.value), words = query.split(' ');
  const matches = countries().ordered.filter(entry => !query || entry.code.toLowerCase() === query ||
    entry.terms.some(term => words.every(word => term.includes(word))));
  const exact = matches.findIndex(entry => entry.code.toLowerCase() === query || entry.terms.includes(query));
  if (exact > 0) matches.unshift(...matches.splice(exact, 1));
  setText('pfCountryStatus', matches.length ? 'Resultados: ' + matches.length : 'No se encontraron países o territorios.');
  if (!query) matches.unshift({ code: '', label: 'Sin indicar' });
  if (!query && PF.country) {
    const selected = matches.findIndex(entry => entry.code === PF.country);
    if (selected > 1) matches.splice(1, 0, ...matches.splice(selected, 1));
  }
  $('pfCountryStatus').classList.toggle('empty', !matches.length);
  const prev = $(input.getAttribute('aria-activedescendant'));
  if (prev) delete prev.dataset.active;
  input.removeAttribute('aria-activedescendant');
  countryMatches = matches;
  list.replaceChildren();
  appendCountryRows();
  list.scrollTop = 0;
  const option = query ? list.firstChild : $('pfCountryOption-' + PF.country);
  if (option) focusCountryOption(option, false);
}
function focusCountryOption(option, scroll) {
  const input = $('pfCountrySearch'), list = $('pfCountryResults');
  const prev = $(input.getAttribute('aria-activedescendant'));
  if (prev) delete prev.dataset.active;
  option.dataset.active = '';
  input.setAttribute('aria-activedescendant', option.id);
  if (!scroll) return;
  const item = option.getBoundingClientRect(), box = list.getBoundingClientRect();
  if (item.top < box.top) list.scrollTop += item.top - box.top;
  else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
}
function chooseCountry(option) {
  PF.country = option.dataset.country;
  setText('pfCountryValue', countryName(PF.country) || 'Sin indicar');
  $('pfWhere').textContent = countryName(PF.country);
  closeCountryPicker();
}
for (const [id, key] of [['pfCol', 'col'], ['pfPiece', 'av']]) {
  on(id, 'click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    PF[key] = +b.dataset[key]; renderPfPick();
  });
  on(id, 'keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const buttons = Array.from($(id).children);
    const next = buttons[(buttons.indexOf(e.target) + step + buttons.length) % buttons.length];
    next.click(); next.focus();
  });
}

// ───── Clasificación: la posición es fija aunque se recorra la lista a la inversa.
let rankOnline = false, rankAscending = false;
const cupArt = '<svg class="clubCup" aria-hidden="true" viewBox="0 0 144 108"><use href="#clubCup"/></svg>';
function rankSummary(pos) {
  const game = homeSession()?.comp;
  if (!RT) {
    const pending = pendingPlacement(), playing = game?.type === 'placement';
    // Sin Elo se elige el nivel de partida, como en chess.com (las nivelaciones empezadas antes siguen valiendo).
    if (!pending && !playing) return cupArt + '<div class="rankIntro"><h2>¿Cuál es tu nivel?</h2><p>Elige por dónde empezar. Tu Elo será provisional y se ajustará en tus primeras partidas según el Elo de cada rival y el resultado.</p></div>' +
      '<div class="lvlPick" role="group" aria-label="Nivel inicial">' + START_LEVELS.map(([e, n, d]) => '<button type="button" class="lvlB" data-act="lvl" data-e="' + e + '"><b>' + n + '</b><span>' + d + '</span><em>' + e + '</em></button>').join('') + '</div>';
    const text = pending ? 'Termina el análisis de tu partida para conocer tu puntuación.' : 'Tu partida de nivelación está en curso. Retómala desde la última jugada.';
    return cupArt + '<div class="rankIntro"><h2>' + (playing || pending ? 'Tu nivelación' : 'Descubre tu Elo') + '</h2><p>' + text + '</p></div>' +
      '<button type="button" class="btn pri" ' + (playing ? 'data-home="resume"' : 'data-act="place"') + '>' + ic('play') + (playing ? 'Continuar nivelación' : pending ? 'Completar nivelación' : 'Empezar nivelación') + '</button>';
  }
  const started = game?.type === 'rated';
  const chart = RT.hist.length > 1 ? '<div class="rkChart"><svg id="eloChart" role="img" aria-label="Elo en las últimas ' + RT.hist.length + ' partidas: de ' + RT.hist[0].e + ' a ' + RT.elo + '"></svg><span>Mejor Elo: ' + RT.peak + '</span></div>' : '';
  return '<div class="rankIdentity">' + profAvatar('lg') + '<div><b>' + esc(PROF?.alias || 'Tu perfil') + '</b><span>' + tierOf(RT.elo) + '<i> · </i><span>Puesto\u00a0' + pos + '</span></span></div></div>' +
    '<div class="rankElo"><strong>' + eloTx(RT) + '</strong> Elo<span>' + (provisional(RT) ? 'Provisional · ' + RT.games + (RT.games === 1 ? ' partida' : ' partidas') : RT.games + ' partidas') + '</span></div>' + chart +
    '<button type="button" class="btn pri" ' + (started ? 'data-home="resume"' : 'data-act="find"') + '>' + ic('play') + (started ? 'Continuar reto' : 'Rival de mi nivel') + '</button>';
}
function rankTable(rows, online) {
  const challenge = !online && !!RT;
  const sort = online ? 'Elo' : '<button id="rkSort" type="button" aria-label="Ordenar de ' + (rankAscending ? 'mayor a menor' : 'menor a mayor') + ' Elo">Elo' + ic('arrow') + '</button>';
  const head = '<thead><tr><th><span aria-label="Puesto">#</span></th><th>Jugador</th><th class="rankStyle">' + (online ? 'Partidas' : 'Estilo de juego') + '</th>' +
    '<th class="rankScore" aria-sort="' + (!online && rankAscending ? 'ascending' : 'descending') + '">' + sort + '</th>' + (challenge ? '<th class="rankAction"><span class="sr-only">Reto</span></th>' : '') + '</tr></thead>';
  const body = rows.map((p, i) => {
    const pos = i + 1, me = p.me;
    const portrait = me ? profAvatar() : online ? playerAvatar(p) : rivAvatar(p);
    const action = challenge && !me ? '<button type="button" class="rankChallenge" data-rv="' + p.id + '" aria-label="Retar a ' + esc(p.name) + ', Elo ' + p.elo + '"><span>Retar</span>' + ic('next') + '</button>' : '';
    return '<tr' + (me ? ' class="me"' + (online ? '' : ' id="rkMeRow" tabindex="-1"') : '') + '><td><span class="lpos' + (pos <= 3 ? ' medal place' + pos : '') + '">' + pos + '</span></td>' +
      '<th scope="row"><div class="rankPlayer">' + portrait + '<div><b>' + esc(p.name) + (me && PROF ? ' <em class="ia you">Tú</em>' : '') + '</b>' +
      (p.country ? '<span>' + esc(countryName(p.country)) + '</span>' : '') + '</div></div></th>' +
      '<td class="rankStyle">' + (online ? p.games : esc(p.style)) + '</td><td class="rankScore">' + (online ? p.rating : p.elo) + '</td>' +
      (challenge ? '<td class="rankAction">' + action + '</td>' : '') + '</tr>';
  });
  if (!online && rankAscending) body.reverse();
  return '<table class="ladder" aria-label="' + (online ? 'Clasificación en línea' : 'Clasificación contra la computadora') + '">' + head + '<tbody>' + body.join('') + '</tbody></table>';
}
function renderNetRanks() {
  const rn = $('rkNet'), cats = Object.keys(TCAT);
  const key = rn.dataset.key || 'standard:blitz', list = NET.top[key], score = NET.ratings[key];
  if (!list && netReady() && rn.dataset.asked !== key) { rn.dataset.asked = key; netSend({ t: 'top', key }); }
  const summary = score?.n ? '<h2>' + score.r + ' Elo</h2><p>' + score.n + (score.n === 1 ? ' partida' : ' partidas') + ' · ' + score.w + (score.w === 1 ? ' victoria' : ' victorias') + '</p>' :
    '<h2>Sin clasificar</h2><p>Termina una partida con Elo a este ritmo para entrar en la clasificación.</p>';
  rn.innerHTML = '<div class="seg onTabs" role="group" aria-label="Ritmo">' + cats.map(c => '<button type="button" class="segB" data-act="top" data-key="standard:' + c + '" aria-pressed="' + (key === 'standard:' + c) + '">' + TCAT[c] + '</button>').join('') + '</div>' +
    '<div class="rkMe homeJournal">' + (score?.n ? profAvatar('lg') : cupArt) + '<div class="rankIntro">' + summary + '</div><button type="button" class="btn pri" data-act="online">' + ic('globe') + 'Buscar rival</button></div>' +
    '<div class="rkHeading"><h2>Estándar · ' + TCAT[key.split(':')[1]] + '</h2></div>' +
    (!list ? '<p class="empty" role="status">' + (netReady() ? 'Cargando…' : 'Esperando conexión…') + '</p>' : !list.length ? '<p class="empty" role="status">Todavía no hay partidas con Elo en este ritmo.</p>' :
      rankTable(list.map(p => ({ ...p, me: p.id === NET.me?.id })), true));
}
function renderRanked() {
  if (ROUTE === 'progreso') renderStats();
  if (ROUTE !== 'clasificacion') return;
  const focused = document.activeElement;
  const restore = focused?.closest('#v-clasificacion') && (focused.id ? '#' + focused.id : focused.dataset.key ? '[data-key="' + focused.dataset.key + '"]' : focused.dataset.rv ? '[data-rv="' + focused.dataset.rv + '"]' : focused.dataset.act ? '[data-act="' + focused.dataset.act + '"]' : '');
  $('rkProfile').innerHTML = PROF ? ic('edit') + 'Editar perfil' : ic('user') + 'Crear perfil';
  $('rkModes').hidden = !NET.ok;
  if (!NET.ok) rankOnline = false;
  if (!NET.ok || !eqOk()) rankTeams = false;
  $('rkEqBtn').hidden = !eqOk();
  $('rkCpuBtn').setAttribute('aria-pressed', String(!rankOnline && !rankTeams));
  $('rkNetBtn').setAttribute('aria-pressed', String(rankOnline && !rankTeams));
  $('rkEqBtn').setAttribute('aria-pressed', String(rankTeams));
  $('rkNetC').hidden = !rankOnline || rankTeams;
  $('rkEqC').hidden = !rankTeams;
  $('rkCpuC').hidden = rankOnline || rankTeams;
  if (rankTeams) renderTeamRanks();
  else if (rankOnline) renderNetRanks();
  else {
    const rows = RIVALS.slice().reverse();
    const pos = RT ? rows.filter(r => r.elo > RT.elo).length : -1;
    if (RT) rows.splice(pos, 0, { me: true, name: PROF?.alias || 'Tú', country: PROF?.country, elo: RT.elo, style: tierOf(RT.elo) });
    $('rkMe').classList.toggle('rated', !!RT);
    $('rkMe').innerHTML = rankSummary(pos + 1);
    $('rkJump').hidden = !RT;
    $('rkTable').innerHTML = rankTable(rows, false);
    drawEloChart();
  }
  if (restore && !focused.isConnected) $('v-clasificacion').querySelector(restore)?.focus({ preventScroll: true });
}
on('rkCpuBtn', 'click', () => { rankOnline = rankTeams = false; renderRanked(); });
on('rkNetBtn', 'click', () => { rankOnline = true; rankTeams = false; renderRanked(); });
on('rkEqBtn', 'click', () => { rankTeams = true; renderRanked(); });
on('rkTable', 'click', e => { if (e.target.closest('#rkSort')) { rankAscending = !rankAscending; renderRanked(); } });
on('rkJump', 'click', () => {
  const me = $('rkMeRow');
  me?.focus({ preventScroll: true });
  me?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
});

// ───── Eventos de la interfaz
window.addEventListener('hashchange', onRoute);
window.addEventListener('popstate', onRoute);
document.addEventListener('click', e => {
  // Los enlaces a otra vista cambian la dirección sin recargar la página.
  const a = e.target.closest('a[href]');
  const lr = a && !e.defaultPrevented && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !a.target && !a.hasAttribute('download') && !a.hasAttribute('data-lang') ? linkRoute(a) : null;
  if (lr === 'jugar' && a.hasAttribute('data-route')) { e.preventDefault(); playButton(); return; }
  if (lr && lr === ROUTE) { e.preventDefault(); showRoute(ROUTE, {}); window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }); }
  else if (lr) { e.preventDefault(); go(lr); }
  const h = e.target.closest('[data-home]');
  if (h) {
    const a = h.dataset.home;
    if (a === 'puzzle') { audioInit(); nextPuzzle(); }
    else if (a === 'example') openStudy(legalExample, Number(h.dataset.ply ?? 9));
    else if (a === 'exercise') startPuzzle(h.dataset.id);
    else if (a === 'resume') homeStart();
    else if (a === 'last' && H[0]) openHistory(H[0].id);
    else if (a === 'import') go('importar');
    else if (a === 'learn') go('aprender');
    else if (a === 'rank') go('clasificacion');
    else if (a === 'prog') go('progreso');
    else if (a === 'play') openNew('cpu');
  }
  const gm = e.target.closest('[data-go]');
  if (gm) openNew(gm.dataset.go);
  if (e.target.closest('#bPzPractice')) { startPractice(); }
  const sum = e.target.closest('[data-sum]');
  if (sum) {
    const k = sum.dataset.sum;
    PP.tcOpen[k] = !PP.tcOpen[k];
    if (k === 'vs') renderVsTc(); else renderPlayPanel();
    sum.focus({ preventScroll: true });
    const picker = sum.closest('.fld') || sum.closest('.tcPick');
    picker.scrollIntoView({ block: PP.tcOpen[k] && picker.offsetHeight > innerHeight * .6 ? 'start' : 'nearest' });
  }
});
for (const el of document.querySelectorAll('.tcPick')) {
  el.addEventListener('keydown', e => {
    const toggle = el.querySelector('.tcSum');
    if (toggle?.getAttribute('aria-expanded') !== 'true') return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation(); toggle.click();
      return;
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
    const choices = [...el.querySelectorAll('.tcO:enabled')];
    if (!step || !choices.length) return;
    e.preventDefault();
    const i = choices.indexOf(e.target);
    const next = i < 0 ? el.querySelector('[aria-checked=true]:enabled') || choices[0] : choices[(i + step + choices.length) % choices.length];
    next.focus();
  });
}
for (const [id, k] of [['ppTabCpu', 'cpu'], ['ppTabNet', 'net'], ['ppTabFriend', 'friend']]) on(id, 'click', () => setMode(k));
$('ppMode').addEventListener('keydown', e => {
  const order = ['cpu', 'net', 'friend'], i = order.indexOf(PP.mode);
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault(); setMode(order[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3]);
  $({ cpu: 'ppTabCpu', net: 'ppTabNet', friend: 'ppTabFriend' }[PP.mode]).focus();
});
for (const [id, t] of [['tabJugar', 'jugar'], ['tabPartida', 'partida'], ['tabAnalisis', 'analisis']]) on(id, 'click', () => setTab(t));
$('gtabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const en = panelEnabled(), order = ['jugar', 'partida', 'analisis'].filter(t => en[t]), i = order.indexOf(PANEL.tab);
  e.preventDefault(); setTab(order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length], true);
});
on('setupSettings', 'click', () => { renderSettings(); openModal('mSet'); });
on('ppLevel', 'click', e => { const b = e.target.closest('.lvO'); if (!b) return; S.level = b.dataset.v; save('ajz-set', S); renderPlayPanel(); renderCards(); b.focus({ preventScroll: true }); });
for (const id of ['ppLevel', 'ppColor', 'ppNetRated']) {
  on(id, 'keydown', e => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const buttons = [...$(id).children], i = buttons.indexOf(e.target);
    const b = buttons[(i + step + buttons.length) % buttons.length];
    b.click(); b.focus(); b.scrollIntoView({ block: 'nearest' });
  });
}
on('ppTc', 'click', e => { const b = e.target.closest('.tcO'); if (!b) return; S.tc = b.dataset.v; save('ajz-set', S); PP.tcOpen.cpu = false; renderPlayPanel(); renderCards(); $('ppTc').querySelector('.tcSum')?.focus(); });
on('ppColor', 'click', e => { const b = e.target.closest('.opt'); if (!b) return; S.color = b.dataset.v; save('ajz-set', S); renderPlayPanel(); syncLobby(); });
on('ppVar', 'change', e => { S.variant = e.target.value; renderPlayPanel(); renderCards(); });
on('ppAidCoach', 'change', e => { S.learn = e.target.checked; save('ajz-set', S); renderSettings(); if (!idle()) render(); });
on('ppAidEval', 'change', e => { S.live = S.bar = e.target.checked; save('ajz-set', S); renderSettings(); render(); });
on('bTheme', 'click', toggleTheme);
on('bMoreTheme', 'click', toggleTheme);
on('bCollapse', 'click', () => { S.rail = !S.rail; save('ajz-set', S); railState(); setTimeout(sizeBoard, 0); });
on('bSettingsTop', 'click', () => { renderSettings(); openModal('mSet'); });
on('bMoreSet', 'click', () => { renderSettings(); openModal('mSet'); });
for (const id of ['bMore', 'bRailMore']) on(id, 'click', () => { renderThemeBtn(); openModal('mMore'); });
on('bProfTop', 'click', () => openProf());
on('bKeys', 'click', () => openModal('mKeys'));
on('bFaq', 'click', () => openModal('mFaq'));
on('bNextKey', 'click', nextKeyMoment);
on('bTlFirst', 'click', () => $('bFirst').click());
on('bEndRev', 'click', endReview);
on('bAfterRev', 'click', endReview);
on('bEndAgain', 'click', endAgain);
on('bAfterAgain', 'click', endAgain);
on('bEndNew', 'click', endNew);
on('bAfterNew', 'click', endNew);
on('pfCountry', 'click', () => {
  const picker = $('pfCountryPicker');
  if (!picker.hidden) { closeCountryPicker(); return; }
  picker.hidden = false;
  $('mProf').querySelector('.mbox').inert = true;
  $('pfCountry').setAttribute('aria-expanded', 'true');
  $('pfCountrySearch').value = '';
  renderCountryResults();
  $('pfCountrySearch').focus({ preventScroll: true });
});
on('pfCountryClose', 'click', closeCountryPicker);
on('pfCountryPicker', 'click', e => {
  if (e.target === e.currentTarget) closeCountryPicker();
});
on('pfCountryPicker', 'keydown', e => {
  e.stopPropagation();
  if (e.key === 'Escape' && !e.isComposing) {
    e.preventDefault();
    closeCountryPicker();
  } else keepDialogFocus(e, e.currentTarget);
});
on('pfCountryResults', 'scroll', e => {
  const list = e.currentTarget;
  if (list.childElementCount < countryMatches.length && list.scrollHeight - list.scrollTop - list.clientHeight < 320) appendCountryRows();
});
on('pfCountrySearch', 'input', renderCountryResults);
on('pfCountrySearch', 'keydown', e => {
  if (e.isComposing) return;
  const active = $(e.currentTarget.getAttribute('aria-activedescendant')), list = $('pfCountryResults');
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (active) chooseCountry(active);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (e.key === 'ArrowDown' && active === list.lastElementChild) appendCountryRows();
    if (e.key === 'ArrowUp' && !active?.previousElementSibling) appendCountryRows(countryMatches.length);
    const next = e.key === 'ArrowDown' ? active?.nextElementSibling || list.firstElementChild :
      active?.previousElementSibling || list.lastElementChild;
    if (next) focusCountryOption(next, true);
  }
});
on('pfCountryResults', 'mousedown', e => e.preventDefault());
on('pfCountryResults', 'click', e => {
  const option = e.target.closest('[data-country]');
  if (option) chooseCountry(option);
});
on('mstrip', 'click', e => { const b = e.target.closest('.mv'); if (b) setView(+b.dataset.i + 1, false); });
// El panel completo es el mismo que en escritorio. Solo cambia de contenedor:
// la planilla, el análisis y los botones conservan su estado y sus eventos.
function openGameSheet() {
  if (LAY !== 'match' || !(liveGame() || $('shell').classList.contains('review')) || !$('mGame').hidden) return;
  $('gameSheet').append($('panel'));
  openModal('mGame');
  renderSheet();
  $('panePartida').scrollTop = 0;
  $('paneAnalisis').scrollTop = 0;
  $('cMain').scrollTop = 0;
  renderClocks();
}
on('gbDetails', 'click', openGameSheet);
on('gameSheet', 'click', e => {
  if (e.target.closest('.mv, .km, .lref, #cBest, #cUndo, #tools button, #graph, #bNextKey')) closeModals();
});
// También se puede ampliar el comentario con el teclado.
on('coach', 'click', e => {
  if (LAY === 'match' && !e.target.closest('.cAct, .ai')) { openGameSheet(); return; }
  if (LAY !== 'phone' || $('coachMore').hidden || e.target.closest('button:not(#coachMore), a')) return;
  $('coach').classList.toggle('compact');
  coachLater();
});
// Game bar (phones)
on('gbOpts', 'click', () => { renderGameBar(); openModal('mOpts'); });
on('oNew', 'click', () => { closeModals(true); $('bAfterNew').click(); });
on('oAgain', 'click', () => { closeModals(true); $('bAfterAgain').click(); });
on('gbHint', 'click', () => hint());
on('gbNow', 'click', () => $('bResumeBoard').click());
on('gbFirst', 'click', () => $('bFirst').click());
on('gbFlip', 'click', () => $('bFlip').click());
function repeatBtn(id, fn) {
  let t = 0, iv = 0;
  const stop = () => { clearTimeout(t); clearInterval(iv); t = iv = 0; };
  $(id).addEventListener('pointerdown', e => { if ($(id).disabled) return; e.preventDefault(); audioInit(); fn(); t = setTimeout(() => { iv = setInterval(() => { if ($(id).disabled) stop(); else fn(); }, 110); }, 420); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $(id).addEventListener(ev, stop);
  $(id).addEventListener('click', e => { if (e.detail === 0) fn(); });
  $(id).addEventListener('contextmenu', e => e.preventDefault());
}
repeatBtn('gbPrev', () => setView(G.view - 1));
repeatBtn('gbNext', () => setView(G.view + 1));
// Solo se confirma una acción si la pregunta sigue en la misma hoja.
let armedSheet = null, sheetTimer;
function resetSheetConfirm() {
  if (!armedSheet) return;
  clearTimeout(sheetTimer);
  armedSheet.classList.remove('confirm');
  armedSheet = null;
  $('oDrawL').textContent = 'Ofrecer tablas';
  renderGameBar();
}
function sheetConfirm(id, label, ask, act) {
  const b = $(id);
  if (armedSheet === b) { closeModals(true); act(); return; }
  resetSheetConfirm();
  armedSheet = b;
  b.classList.add('confirm');
  $(label).textContent = ask;
  sheetTimer = setTimeout(resetSheetConfirm, 4000);
}
on('oDraw', 'click', () => sheetConfirm('oDraw', 'oDrawL', '¿Ofrecer tablas? Toca otra vez', () => offerDraw(true)));
on('oResign', 'click', () => sheetConfirm('oResign', 'oResignL', G.kind === 'online' && G.ucis.length < 2 ? '¿Anular? Toca otra vez' : '¿Rendirte? Toca otra vez', () => resign(true)));
on('oThreat', 'click', () => { closeModals(true); threat(); });
on('oUndo', 'click', () => { closeModals(true); undo(); });
on('oFlip', 'click', () => { closeModals(true); G.flip = !G.flip; render(); saveGame(); });
on('oSet', 'click', () => { renderSettings(); openModal('mSet'); });
on('oHome', 'click', () => { closeModals(true); go('inicio'); });
window.addEventListener('resize', () => { updateChrome(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (S.appearance === 'system') applyAppearance(); });

// ───── Primera pantalla limpia: ninguna fila de tarjetas (ejercicios, partidas) queda cortada por el borde
// de la pantalla o por la barra de abajo antes de desplazarse. En los ejercicios, si con tableros algo más
// pequeños cabe una fila más, se pone una columna más; si no, la fila cortada baja entera a la pantalla siguiente.
const FOLD = new Map();
function foldRows(el) {
  const rows = [];
  for (const c of el.children) {
    if (!c.offsetParent) continue;
    const r = c.getBoundingClientRect(), top = r.top + scrollY, bottom = r.bottom + scrollY;
    const row = rows.find(x => Math.abs(x.top - top) < 2);
    if (row) { row.els.push(c); row.bottom = Math.max(row.bottom, bottom); } else rows.push({ top, bottom, w: r.width, els: [c] });
  }
  return rows;
}
function foldFit(el) {
  for (const c of el.children) if (c.style.marginTop) c.style.marginTop = '';
  if (el.style.gridTemplateColumns) el.style.gridTemplateColumns = '';
  if (!el.offsetParent) return;
  const tb = $('tabbar'), tr = tb && getComputedStyle(tb).display !== 'none' ? tb.getBoundingClientRect() : null;
  const fold = (tr && tr.height && tr.top > 0 && tr.top <= innerHeight ? tr.top : innerHeight) - 6;
  let rows = foldRows(el), cut = rows.findIndex(x => x.top < fold && x.bottom > fold + 1);
  if (cut < 0) return;
  if (el.id === 'pzGrid' && rows.length > 1) {
    // Columnas con las que caben cut + 1 filas completas.
    const cs = getComputedStyle(el), gap = parseFloat(cs.columnGap) || 0, rgap = parseFloat(cs.rowGap) || 0;
    const cols = rows[0].els.length, k = cut + 1, over = rows[0].bottom - rows[0].top - rows[0].w;
    const w = (fold - rows[0].top - (k - 1) * rgap) / k - over, n = Math.ceil((el.clientWidth + gap) / (w + gap));
    if (w >= 150 && n > cols && n <= 6) {
      el.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))';
      rows = foldRows(el); cut = rows.findIndex(x => x.top < fold && x.bottom > fold + 1);
      if (cut < 0) return;
    }
  }
  const shift = Math.ceil(fold - rows[cut].top + 22) + 'px';
  for (const c of rows[cut].els) c.style.marginTop = shift;
}
function foldSchedule(el) {
  if (FOLD.get(el)) return;
  FOLD.set(el, requestAnimationFrame(() => { FOLD.set(el, 0); foldFit(el); }));
}
if ('ResizeObserver' in window) {
  const els = ['pzGrid', 'anaHist'].map($).filter(Boolean);
  // La posición de la cuadrícula también cambia cuando crece lo que tiene encima (tablero, filtros, avisos).
  const ro = new ResizeObserver(() => els.forEach(foldSchedule));
  const mo = new MutationObserver(() => els.forEach(foldSchedule));
  for (const el of els) { ro.observe(el); mo.observe(el, { childList: true }); }
  ro.observe($('main'));
  window.addEventListener('resize', () => els.forEach(foldSchedule));
}
