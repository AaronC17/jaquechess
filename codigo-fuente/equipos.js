// ───────────── Equipos: crear un equipo, invitar con un enlace, clasificación y torneos entre equipos ─────────────
// Los datos viven en Supabase (herramientas/equipos.sql). La identidad es la misma que en línea: el token
// secreto del navegador (netToken). Las partidas de torneo usan el emparejamiento de relevo.js con el
// identificador del torneo y del equipo: solo se juntan jugadores del mismo torneo y de equipos distintos.
// build.py lo inserta después de enlinea.js (comparte su ámbito).
const EQ_TIPOS = { colegio: 'Colegio', universidad: 'Universidad', club: 'Club', amigos: 'Amigos', empresa: 'Empresa', otro: 'Otro' };
const EQ_COLORES = [['#7a4526', 'Nogal'], ['#a34931', 'Terracota'], ['#36598f', 'Zafiro'], ['#3d6a48', 'Bosque'], ['#7f3e63', 'Ciruela'], ['#9a6a1d', 'Ámbar'], ['#45444f', 'Pizarra'], ['#7a2e3b', 'Vino']];
const EQ_PIEZAS = ['', 'Peón', 'Caballo', 'Alfil', 'Torre', 'Dama', 'Rey'];
const EQ_RITMOS = ['1+0', '2+1', '3+0', '3+2', '5+0', '5+3', '10+0', '10+5', '15+10'];
const EQ_DURACIONES = [20, 30, 45, 60, 90, 120];
const EQ_ERR = {
  perfil: 'Crea tu perfil para usar los equipos.',
  nombre: 'El nombre debe tener al menos 3 letras o números.',
  texto_enlace: 'Quita el enlace o el correo: los nombres y lemas no pueden llevar direcciones.',
  texto_feo: 'Ese texto tiene una palabra que no se permite. Prueba con otro.',
  texto_raro: 'Evita repetir tantas veces la misma letra o signo.',
  repetido: 'Ya hay un equipo con ese nombre. Prueba con otro o agrega tu ciudad o colegio.',
  lim_equipos_dia: 'Puedes crear hasta 3 equipos al día. Vuelve a intentarlo mañana.',
  lim_equipos_mes: 'Puedes crear hasta 10 equipos al mes. Si tienes alguno sin usar, ciérralo y únete a los que ya existen.',
  lim_nombre: 'El nombre del equipo se puede cambiar hasta 3 veces por semana. Vuelve a intentarlo en unos días.',
  lim_editar: 'Ya hiciste muchos cambios hoy en este equipo. Vuelve a intentarlo mañana.',
  lim_enlace: 'Ya creaste 10 enlaces nuevos hoy. El último sigue funcionando.',
  lim_unirse: 'Te uniste a muchos equipos hoy. Vuelve a intentarlo mañana.',
  lim_admin: 'Hiciste muchos cambios de jugadores seguidos. Espera un rato y vuelve a intentarlo.',
  quitado: 'Un capitán te quitó de este equipo hace poco. Podrás volver a unirte en unos días.',
  lleno_equipo: 'Este equipo ya tiene 200 jugadores, que es el máximo.',
  lim_torneos_activos: 'Ya organizas 5 torneos que no han terminado. Espera a que termine alguno para crear otro.',
  lim_torneos_equipo: 'Tu equipo ya organiza 3 torneos que no han terminado. Espera a que termine alguno.',
  lim_torneos_dia: 'Puedes crear hasta 5 torneos al día. Vuelve a intentarlo mañana.',
  lim_inscripciones: 'Tu equipo ya está en 5 torneos que no han terminado, que es el máximo a la vez.',
  demasiados: 'Ya estás en 10 equipos. Sal de alguno para unirte a otro.',
  limite: 'Llegaste al límite por ahora. Vuelve a intentarlo más tarde.',
  permiso: 'Solo un capitán del equipo puede hacer eso.',
  codigo: 'Este enlace de invitación ya no es válido. Pide uno nuevo a un capitán.',
  lleno: 'Ya no queda cupo.',
  no_existe: 'No encontramos ese equipo o torneo. Puede que lo hayan cerrado.',
  terminado: 'El torneo ya terminó.',
  empezado: 'El torneo ya empezó: ya no se puede retirar ni cancelar.',
  fecha: 'Elige una hora entre ahora y los próximos 60 días.',
  duracion: 'Elige una duración de la lista.',
  ritmo: 'Elige un ritmo de la lista.',
  equipo: 'Para jugar este torneo tienes que ser de un equipo inscrito.',
  jugador: 'No se pudo cambiar a ese jugador.'
};
const EQ = { page: '', id: '', code: '', key: 'standard:blitz', yo: null, mine: null, list: null, team: null, tor: null, inv: null, top: {}, skew: 0, loadedAt: 0, req: 0, invOpen: false, timer: 0, tick: 0, seekFin: 0, err: '', form: null, menu: null };
let rankTeams = false;
const eqOk = () => typeof supaOk === 'function' && supaOk();
const eqNow = () => Date.now() + EQ.skew;
const eqColor = i => (EQ_COLORES[i] || EQ_COLORES[0])[0];
const eqWhere = e => [EQ_TIPOS[e.tipo] || '', e.pais ? countryName(e.pais) : ''].filter(Boolean).join(' · ');
const eqCatName = key => TCAT[key.split(':')[1]] || '';
const eqTcName = tc => tc + ' · ' + TCAT[tcCat(tcObj(tc))];
const eqPlural = (n, one, many) => n + '\u00a0' + (n === 1 ? one : many);

// Escudo del equipo: el color de fondo y una pieza de marfil.
function eqShield(e, size) {
  const pc = e.emblema >= 1 && e.emblema <= 6 ? e.emblema : 2;
  return '<svg class="eqShield' + (size ? ' ' + size : '') + '" style="--eq:' + eqColor(e.color) + '" viewBox="0 0 96 108" aria-hidden="true" focusable="false">' +
    '<path class="eqS0" d="M48 6 86 18v34c0 27-16 44-38 52C26 96 10 79 10 52V18Z"/>' +
    '<path class="eqS1" d="M48 6 86 18v34c0 27-16 44-38 52C26 96 10 79 10 52V18Z"/>' +
    '<path class="eqS2" d="M48 13 79 23v29c0 22-13 37-31 44C30 89 17 74 17 52V23Z"/>' +
    '<path class="eqS3" d="M48 13 79 23v16H17V23Z"/>' +
    '<svg class="pieceArt mp" x="22" y="27" width="52" height="52" viewBox="0 0 48 48"><use href="#pieza-' + pc + '"/></svg></svg>';
}
// Dirección de una página de Equipos (?equipo=…, ?torneo=…&c=…, ?unirse=…).
function eqUrl(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v) q.set(k, v);
  const s = q.toString();
  return (WEB_PATHS ? routeUrl('equipos') : location.pathname) + (s ? '?' + s : '') + (WEB_PATHS ? '' : '#equipos');
}
const eqShareUrl = params => location.origin + eqUrl(params);
function eqParams() {
  const q = new URLSearchParams(location.search);
  const equipo = q.get('equipo') || '', torneo = q.get('torneo') || '', unirse = q.get('unirse') || '', c = q.get('c') || '';
  if (/^e[a-f0-9]{10}$/.test(equipo)) return { page: 'equipo', id: equipo };
  if (/^t[a-f0-9]{10}$/.test(torneo)) return { page: 'torneo', id: torneo, code: /^[a-f0-9]{12}$/.test(c) ? c : '' };
  if (unirse) return { page: 'unirse', code: unirse.toLowerCase().replace(/[^a-f0-9]/g, '') };
  return { page: 'inicio' };
}
// Cambia de página dentro de Equipos sin recargar.
function eqNav(params, opts) {
  const url = eqUrl(params);
  if (ROUTE !== 'equipos') { NAVOPTS = opts || null; history.pushState(null, '', url); onRoute(); return; }
  if (location.pathname + location.search + location.hash !== url) history[opts?.replace ? 'replaceState' : 'pushState'](null, '', url);
  ROUTE_AT = location.pathname + location.search + location.hash;
  renderEquipos(true);
  window.scrollTo(0, 0);
  $('eqT').focus({ preventScroll: true });
}

// ───── Datos
async function eqRpc(fn, args) {
  const r = await supaRpc(fn, Object.assign({ p_token: netToken() }, args || {}));
  if (r && r.ahora) EQ.skew = Date.parse(r.ahora) - Date.now();
  return r;
}
// El servidor conoce al jugador después de jc_hola (alias, país y avatar del perfil).
let EQ_HELLO = null, EQ_HELLO_NAME = '';
function eqHello() {
  if (!PROF) return Promise.resolve(false);
  const name = PROF.alias + '|' + PROF.country + '|' + PROF.av + '|' + PROF.col;
  if (EQ_HELLO && EQ_HELLO_NAME === name) return EQ_HELLO;
  EQ_HELLO_NAME = name;
  EQ_HELLO = supaRpc('jc_hola', { p_token: netToken(), p_nombre: PROF.alias, p_pais: countryForNetwork(PROF.country), p_av: Number.isInteger(PROF.av) ? PROF.av : null, p_col: Number.isInteger(PROF.col) ? PROF.col : null })
    .then(r => { if (!r || !r.id) { EQ_HELLO = null; return false; } EQ.yo = r.id; return true; });
  return EQ_HELLO;
}
// Antes de crear o unirse: perfil y alta en el servidor.
function eqNeedProfile(next) {
  if (!PROF) { openProf(() => eqHello().then(ok => ok ? next() : toast('No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.'))); return; }
  eqHello().then(ok => ok ? next() : toast('No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.'));
}
// Revisión rápida de textos antes de enviarlos (la que cuenta es la del servidor).
function eqTextoMal(t) {
  t = String(t || '');
  if (!t.trim()) return '';
  if (/(https?:|www\.|:\/\/|\.(com|net|org|io|gg|ly|me|xyz|ru|tk|co|cr|es|mx)(\b|\/)|[a-z0-9._-]+@[a-z0-9-]+\.)/i.test(t)) return 'texto_enlace';
  if (/(.)\1{5,}/u.test(t)) return 'texto_raro';
  return '';
}
// Si hay un aviso en el formulario (el), el error se muestra ahí; si no, como mensaje flotante.
function eqFail(r, el) {
  const msg = !r ? 'No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.' : r.error ? (EQ_ERR[r.error] || 'No se pudo completar. Vuelve a intentarlo.') : '';
  if (msg && el) { el.textContent = msg; el.hidden = false; el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (msg) toast(msg);
  return !!msg;
}
async function eqLoad() {
  const req = ++EQ.req, p = EQ.page;
  EQ.err = '';
  if (PROF) await eqHello();
  let r;
  if (p === 'inicio') {
    const [mine, list, top] = await Promise.all([eqRpc('jc_mis_equipos', { p_clave: EQ.key }), eqRpc('jc_torneos_lista'), supaRpc('jc_equipos_top', { p_clave: EQ.key })]);
    if (req !== EQ.req) return;
    if (!mine || !list) EQ.err = 'red';
    EQ.mine = mine ? mine.equipos : null; EQ.list = list; if (Array.isArray(top)) EQ.top[EQ.key] = top;
    if (mine && mine.yo) EQ.yo = mine.yo;
  } else if (p === 'equipo') {
    r = await eqRpc('jc_equipo_ver', { p_equipo: EQ.id, p_clave: EQ.key });
    if (req !== EQ.req) return;
    EQ.team = r && !r.error ? r : null; EQ.err = !r ? 'red' : r.error || '';
  } else if (p === 'torneo') {
    r = await eqRpc('jc_torneo_ver', { p_torneo: EQ.id, p_codigo: EQ.code || null });
    if (req !== EQ.req) return;
    EQ.tor = r && !r.error ? r : null; EQ.err = !r ? 'red' : r.error || '';
    if (EQ.tor && EQ.autoPlay === EQ.id) { EQ.autoPlay = ''; if (EQ.tor.estado === 'en_curso' && !NET.seek) setTimeout(() => eqPlay(EQ.tor), 0); }
  } else if (p === 'unirse') {
    r = /^[a-f0-9]{12}$/.test(EQ.code) ? await eqRpc('jc_equipo_invitacion', { p_codigo: EQ.code }) : { error: 'codigo' };
    if (req !== EQ.req) return;
    EQ.inv = r && !r.error ? r : null; EQ.err = !r ? 'red' : r.error || '';
  }
  EQ.loadedAt = Date.now();
  if (ROUTE === 'equipos') eqPaint();
}

// ───── Vista
function renderEquipos(fresh) {
  if (ROUTE !== 'equipos') return;
  const p = eqParams();
  const changed = p.page !== EQ.page || p.id !== EQ.id || (p.code || '') !== EQ.code;
  Object.assign(EQ, { page: p.page, id: p.id || '', code: p.code || '' });
  if (changed) { EQ.team = EQ.tor = EQ.inv = null; EQ.invOpen = false; EQ.err = ''; }
  eqSchedule();
  if (!eqOk()) { eqPaint(); return; }
  if (changed || fresh || Date.now() - EQ.loadedAt > 4000) { if (changed) eqPaint(); eqLoad(); }
  else eqPaint();
}
function eqPaint() {
  const body = $('eqBody');
  if (!body) return;
  const focused = document.activeElement, keep = focused && body.contains(focused) && (focused.id ? '#' + focused.id : focused.dataset.eqk ? '[data-eqk="' + focused.dataset.eqk + '"]' : '');
  let h = '', title = 'Equipos', sub = 'Crea el equipo de tu colegio, universidad, club o grupo de amigos, sube en la clasificación y compitan en torneos entre equipos.';
  if (!eqOk()) h = eqOffHTML();
  else if (EQ.err === 'red') h = eqEmpty('wifi', 'Sin conexión', 'No pudimos cargar los equipos. Revisa tu conexión y vuelve a intentarlo.', '<button type="button" class="btn" data-eqa="reload">' + ic('refresh') + 'Reintentar</button>');
  else if (EQ.page === 'inicio') h = eqHubHTML();
  else if (EQ.page === 'equipo') { const t = EQ.team; if (t) { title = t.nombre; sub = eqWhere(t) || 'Equipo'; } h = EQ.err ? eqEmpty('users', 'Equipo no encontrado', EQ_ERR[EQ.err] || EQ_ERR.no_existe) : t ? eqTeamHTML(t) : eqLoadingHTML(); }
  else if (EQ.page === 'torneo') { const t = EQ.tor; if (t) { title = t.nombre; sub = 'Torneo entre equipos · ' + eqTcName(t.ritmo); } h = EQ.err ? eqEmpty('trophy', 'Torneo no encontrado', EQ_ERR[EQ.err] || EQ_ERR.no_existe) : t ? eqTorneoHTML(t) : eqLoadingHTML(); }
  else if (EQ.page === 'unirse') { title = 'Invitación a un equipo'; sub = 'Únete y juega por tu equipo.'; h = EQ.err ? eqEmpty('link', 'Enlace no válido', EQ_ERR[EQ.err] || EQ_ERR.codigo) : EQ.inv ? eqInviteHTML(EQ.inv) : eqLoadingHTML(); }
  setText('eqT', title); setText('eqSub', sub);
  const crumb = eqOk() && EQ.page !== 'inicio' ? eqCrumb() : '';
  if ($('eqTop')._html !== crumb) $('eqTop').innerHTML = $('eqTop')._html = crumb;
  if (ROUTE === 'equipos' && EQ.page !== 'inicio') document.title = title + ' · JaqueChess';
  else if (ROUTE === 'equipos') document.title = PAGINAS.titulos?.equipos || 'Equipos · JaqueChess';
  if (body._html !== h) { body.innerHTML = body._html = h; if (keep) body.querySelector(keep)?.focus({ preventScroll: true }); }
  eqTick();
}
const eqCrumb = () => '<nav class="eqCrumb" aria-label="Ruta"><a href="' + esc(eqUrl()) + '" data-eqnav="">' + ic('prev') + 'Equipos</a></nav>';
const eqLoadingHTML = () => '<div class="eqLoading" role="status"><span class="spin" aria-hidden="true"></span>Cargando…</div>';
const eqEmpty = (icon, t, p, extra) => '<div class="card emptyS eqEmpty"><span class="eIc">' + ic(icon) + '</span><b>' + esc(t) + '</b><p>' + esc(p) + '</p>' + (extra || '') + '</div>';
function eqOffHTML() {
  return eqEmpty('users', 'Los equipos todavía no están disponibles aquí', 'Los equipos y los torneos necesitan conexión con el servidor de JaqueChess. Mientras tanto, puedes jugar contra la computadora.', '<button type="button" class="btn" data-go="cpu">' + ic('cpu') + 'Jugar contra la computadora</button>');
}

// Portada: mis equipos, torneos y los mejores equipos.
function eqHubHTML() {
  const mine = EQ.mine, list = EQ.list, top = EQ.top[EQ.key];
  if (!mine && !list) return eqLoadingHTML();
  let h = '';
  if (!mine || !mine.length) {
    h += '<section class="homeJournal eqIntro" aria-labelledby="eqIntroT">' +
      '<div class="eqTrio" aria-hidden="true">' + eqShield({ color: 2, emblema: 4 }, 'sm') + eqShield({ color: 0, emblema: 2 }, 'lg') + eqShield({ color: 3, emblema: 3 }, 'sm') + '</div>' +
      '<div class="eqIntroTx"><h2 id="eqIntroT">Juega en equipo</h2><p>Reúne a tu colegio, tu universidad, tu club o tus amigos. Invítalos con un enlace, suban juntos en la clasificación de equipos y compitan en torneos contra otros equipos.</p>' +
      '<ul class="eqPerks"><li>' + ic('link') + 'Invita con un enlace por WhatsApp</li><li>' + ic('trophy') + 'Clasificación de equipos</li><li>' + ic('swords') + 'Torneos entre equipos</li></ul></div>' +
      '<div class="eqIntroAct"><button type="button" class="btn pri big" data-eqa="crear">' + ic('plus') + 'Crear equipo</button><button type="button" class="btn big eqGlass" data-eqa="pegar">' + ic('link') + 'Tengo un enlace</button></div></section>';
  } else {
    h += '<div class="rkHeading eqH"><h2>Mis equipos <span class="eqCount">' + mine.length + '</span></h2></div>' +
      '<div class="eqGrid">' + mine.map(eqCardHTML).join('') +
      '<div class="eqAdd"><span class="eqAddIc">' + ic('plus') + '</span><b>Otro equipo</b><span>Crea uno nuevo o únete con el enlace que te enviaron.</span>' +
      '<div class="eqAddBtns"><button type="button" class="btn sm pri" data-eqa="crear">' + ic('plus') + 'Crear equipo</button><button type="button" class="btn sm" data-eqa="pegar">' + ic('link') + 'Tengo un enlace</button></div></div></div>';
  }
  // Torneos: los de mis equipos y luego los públicos, sin repetir.
  const seen = new Set(), tors = [];
  for (const t of [...(list?.mios || []), ...(list?.publicos || [])]) if (!seen.has(t.id)) { seen.add(t.id); tors.push(t); }
  // En curso primero, luego los próximos (el más cercano antes) y al final los terminados (el más reciente antes).
  const rank = t => ({ en_curso: 0, cerrando: 1, proximo: 2 })[t.estado] ?? 3;
  tors.sort((a, b) => rank(a) - rank(b) || (rank(a) < 3 ? Date.parse(a.inicio) - Date.parse(b.inicio) : Date.parse(b.fin) - Date.parse(a.fin)));
  h += '<div class="rkHeading eqH"><h2>Torneos</h2>' + (mine?.some(e => e.rol === 'capitan') ? '<button type="button" class="btn sm" data-eqa="nuevoTorneo">' + ic('trophy') + 'Crear torneo</button>' : '') + '</div>';
  h += tors.length ? '<div class="eqTorList">' + tors.map(eqTorCardHTML).join('') + '</div>' :
    '<p class="empty eqNote">' + (mine?.some(e => e.rol === 'capitan') ? 'Aún no hay torneos. Crea uno y comparte el enlace con los capitanes de otros equipos.' : 'Aún no hay torneos abiertos. Los capitanes pueden crear uno desde la ficha de su equipo.') + '</p>';
  // Clasificación de equipos (los 5 primeros).
  h += '<div class="rkHeading eqH"><h2>Mejores equipos</h2><a class="lnk" href="/clasificacion/" data-eqrank="">Ver clasificación' + ic('next') + '</a></div>';
  h += !top ? '<p class="empty eqNote">Cargando…</p>' : !top.length ? '<p class="empty eqNote">Todavía no hay equipos con partidas con Elo. Cuando sus jugadores jueguen en línea con Elo, aparecerán aquí.</p>' :
    eqRankTable(top.slice(0, 5), EQ.key);
  return h;
}
function eqCardHTML(e) {
  const stats = [[e.total, e.total === 1 ? 'jugador' : 'jugadores'], [e.elo || '–', 'Elo'], [e.trofeos, e.trofeos === 1 ? 'trofeo' : 'trofeos']];
  return '<a class="eqCard" style="--eq:' + eqColor(e.color) + '" href="' + esc(eqUrl({ equipo: e.id })) + '" data-eqnav="equipo:' + e.id + '">' +
    '<span class="eqCardTop">' + eqShield(e) + '<span class="eqCardTx"><b>' + esc(e.nombre) + '</b><span>' + esc(eqWhere(e)) + '</span></span>' +
    (e.rol === 'capitan' ? '<em class="ia cap">Capitán</em>' : '') + '</span>' +
    '<span class="eqCardStats">' + stats.map(([v, k]) => '<span><b>' + esc(String(v)) + '</b>' + esc(k) + '</span>').join('') + ic('next') + '</span></a>';
}
function eqWhen(t, short) {
  const now = eqNow(), a = Date.parse(t.inicio), b = Date.parse(t.fin);
  if (t.estado === 'cancelado') return { k: 'off', label: 'Cancelado' };
  if (now < a) return { k: 'soon', label: short ? 'Próximo' : 'Empieza ' + eqRel(a - now) };
  if (now < b) return { k: 'live', label: short ? 'En curso' : 'En curso · termina ' + eqRel(b - now) };
  if (t.estado !== 'terminado') return { k: 'closing', label: 'Cerrando las últimas partidas' };
  return { k: 'done', label: 'Terminado' };
}
// «en 5 min», «en 2 h», «mañana a las 4:00 p. m.», «el sábado 27 a las 4:00 p. m.»
function eqRel(ms) {
  const m = Math.ceil(ms / 60000);
  if (m <= 1) return 'en menos de un minuto';
  if (m < 60) return 'en ' + m + ' min';
  if (m < 180) return 'en ' + Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const d = new Date(eqNow() + ms), today = new Date(eqNow());
  const hour = d.toLocaleTimeString(document.documentElement.lang, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
  if (days === 0) return 'hoy a las ' + hour;
  if (days === 1) return 'mañana a las ' + hour;
  return 'el ' + d.toLocaleDateString(document.documentElement.lang, { weekday: 'long', day: 'numeric', month: 'short' }) + ' a las ' + hour;
}
// Tarjeta de torneo: a la izquierda, cuándo (en vivo con su reloj, la fecha si es próximo o el campeón).
function eqTorCardHTML(t) {
  const w = eqWhen(t), d = new Date(Date.parse(t.inicio)), lang = document.documentElement.lang;
  let side;
  if (w.k === 'live') side = '<span class="eqTorWhen live"><i aria-hidden="true"></i><b>En vivo</b><span data-eqcount="' + esc(t.fin) + '">' + eqClock(Date.parse(t.fin) - eqNow()) + '</span></span>';
  else if (w.k === 'soon') side = '<span class="eqTorWhen soon"><b>' + d.getDate() + '</b><span>' + esc(d.toLocaleDateString(lang, { month: 'short' }).replace('.', '')) + '</span><small>' + esc(d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' })) + '</small></span>';
  else if (t.ganador) side = '<span class="eqTorWhen won">' + eqShield(t.ganador, 'sm') + '</span>';
  else side = '<span class="eqTorWhen ' + w.k + '">' + ic(w.k === 'off' ? 'close' : 'trophy') + '</span>';
  const champ = t.ganador ? '<span class="eqChamp">' + ic('trophy') + 'Ganó ' + esc(t.ganador.nombre) + '</span>' : '';
  return '<a class="eqTor k-' + w.k + '" href="' + esc(eqUrl({ torneo: t.id })) + '" data-eqnav="torneo:' + t.id + '">' + side +
    '<span class="eqTorTx"><span class="eqPill ' + w.k + '" data-eqwhen="' + esc(t.inicio) + '|' + esc(t.fin) + '|' + t.estado + '">' + esc(w.label) + '</span>' +
    '<b>' + esc(t.nombre) + '</b><span class="eqTags"><span class="eqTag">' + ic('clock') + esc(eqTcName(t.ritmo)) + '</span><span class="eqTag">' + ic('users') + eqPlural(t.equipos, 'equipo', 'equipos') + '</span>' +
    (t.organiza ? '<span class="eqTag">' + eqShield(t.organiza, 'xs') + 'Organiza ' + esc(t.organiza.nombre) + '</span>' : '') + '</span>' + champ + '</span>' + ic('next') + '</a>';
}
function eqRankTable(rows, key) {
  return '<table class="ladder eqLadder" aria-label="Clasificación de equipos"><thead><tr><th><span aria-label="Puesto">#</span></th><th>Equipo</th><th class="eqRankN">Jugadores</th><th class="rankScore">Elo</th></tr></thead><tbody>' +
    rows.map((e, i) => {
      const mineRow = EQ.mine?.some(m => m.id === e.id);
      return '<tr' + (mineRow ? ' class="me"' : '') + '><td><span class="lpos' + (i < 3 ? ' medal place' + (i + 1) : '') + '">' + (i + 1) + '</span></td>' +
        '<th scope="row"><a class="eqRankTeam" href="' + esc(eqUrl({ equipo: e.id })) + '" data-eqnav="equipo:' + e.id + '">' + eqShield(e, 'xs') + '<span><b>' + esc(e.nombre) + (e.trofeos ? ' <span class="eqCups" title="Torneos ganados">' + ic('trophy') + e.trofeos + '</span>' : '') + '</b><span>' + esc(eqWhere(e)) + '</span></span></a></th>' +
        '<td class="eqRankN">' + e.con_elo + (e.total > e.con_elo ? '<small> de ' + e.total + '</small>' : '') + '</td><td class="rankScore">' + e.elo + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<p class="small eqRule">El Elo de un equipo es el promedio de sus 5 mejores jugadores en ' + esc(VARS.standard.name.toLowerCase()) + ' · ' + esc(eqCatName(key).toLowerCase()) + '.</p>';
}
const eqCats = (key, act) => '<div class="seg onTabs eqCatSeg" role="group" aria-label="Ritmo">' + Object.keys(TCAT).map(c => '<button type="button" class="segB" data-eqk="cat-' + c + '" data-' + act + '="standard:' + c + '" aria-pressed="' + (key === 'standard:' + c) + '">' + TCAT[c] + '</button>').join('') + '</div>';

// Ficha de un equipo.
function eqTeamHTML(t) {
  const cap = t.rol === 'capitan', member = !!t.rol;
  const stats = [['Jugadores', t.total], ['Elo del equipo', t.elo || '–', t.elo ? eqCatName(EQ.key) : 'Sin partidas'], ['Puesto', t.elo ? '#' + t.puesto : '–'], ['Torneos ganados', t.trofeos]];
  const role = cap ? 'Eres capitán de este equipo' : member ? 'Eres parte de este equipo' : '';
  let h = '<section class="homeJournal eqHero" aria-label="Resumen del equipo" style="--eq:' + eqColor(t.color) + '">' + eqShield(t, 'xl') +
    '<div class="eqHeroTx">' + (t.lema ? '<p class="eqLema">«' + esc(t.lema) + '»</p>' : '') + (role ? '<p class="eqRole">' + ic(cap ? 'crown' : 'users') + esc(role) + '</p>' : '') + '</div>' +
    '<div class="eqHeroAct">' + (member ? '<button type="button" class="btn pri" data-eqa="invitar" aria-expanded="' + EQ.invOpen + '" aria-controls="eqInvite">' + ic('users') + 'Invitar jugadores</button>' : '') +
    (cap ? '<button type="button" class="btn eqGlass" data-eqa="nuevoTorneo">' + ic('trophy') + 'Crear torneo</button>' : '') +
    (member ? '<button type="button" class="btn eqGlass eqMore" data-eqa="opciones" aria-label="Opciones del equipo">' + ic('more') + '</button>' : '') + '</div>' +
    '<dl class="eqFacts">' + stats.map(([k, v, s]) => '<div><dt>' + esc(k) + '</dt><dd>' + esc(String(v)) + (s ? '<small>' + esc(s) + '</small>' : '') + '</dd></div>').join('') + '</dl>';
  if (member && EQ.invOpen) {
    const url = eqShareUrl({ unirse: t.codigo }), share = navigator.share && isPhone();
    const wa = 'https://wa.me/?text=' + encodeURIComponent('Únete a mi equipo ' + t.nombre + ' en JaqueChess: ' + url);
    h += '<div class="eqInvite" id="eqInvite"><span class="eqInvIc">' + ic('link') + '</span><div class="eqInvTx"><b>Invita a tu equipo</b><p>Quien abra este enlace podrá unirse a ' + esc(t.nombre) + '. Compártelo por WhatsApp o en el grupo de tu clase.</p></div>' +
      '<div class="eqLinkRow"><input class="inp" id="eqInvUrl" readonly value="' + esc(url) + '" aria-label="Enlace de invitación"><button type="button" class="btn pri" data-eqa="copiarInv">' + ic(share ? 'link' : 'copy') + (share ? 'Compartir' : 'Copiar') + '</button></div>' +
      '<div class="eqInvFoot">' + (share ? '' : '<a class="btn sm eqGlass" href="' + esc(wa) + '" target="_blank" rel="noopener">' + eqWaIcon() + 'Enviar por WhatsApp</a>') +
      (cap ? '<button type="button" class="lnk eqSmallLnk" data-eqa="nuevoCodigo">' + ic('refresh') + 'Crear un enlace nuevo</button>' : '') + '</div></div>';
  }
  h += '</section>';
  if (!member) h += '<p class="eqNotice">' + ic('info') + '<span>Para unirte a este equipo, pide el enlace de invitación a uno de sus jugadores.</span></p>';
  // Jugadores
  h += '<div class="rkHeading"><h2>Jugadores <span class="eqCount">' + t.total + '</span></h2></div>' + eqCats(EQ.key, 'eqkey');
  h += '<table class="ladder eqMembers" aria-label="Jugadores del equipo"><thead><tr><th><span aria-label="Puesto">#</span></th><th>Jugador</th><th class="eqRankN">Partidas</th><th class="rankScore">Elo</th>' + (cap ? '<th class="eqAct"><span class="sr-only">Opciones</span></th>' : '') + '</tr></thead><tbody>' +
    t.miembros.map((m, i) => {
      const me = m.id === t.yo;
      return '<tr' + (me ? ' class="me"' : '') + '><td><span class="lpos">' + (i + 1) + '</span></td><th scope="row"><div class="rankPlayer">' + (me ? profAvatar() : playerAvatar(m)) +
        '<div><b>' + esc(m.name) + (me ? ' <em class="ia you">Tú</em>' : '') + (m.rol === 'capitan' ? ' <em class="ia cap">Capitán</em>' : '') + '</b>' + (m.country ? '<span>' + esc(countryName(m.country)) + '</span>' : '') + '</div></div></th>' +
        '<td class="eqRankN">' + m.games + '</td><td class="rankScore">' + (m.games ? m.rating : '<span class="eqDash" aria-label="Sin partidas">–</span>') + '</td>' +
        (cap ? '<td class="eqAct">' + (me ? '' : '<button type="button" class="iconBtn" data-eqa="miembro" data-id="' + esc(m.id) + '" data-eqk="m-' + esc(m.id) + '" aria-label="Opciones para ' + esc(m.name) + '">' + ic('more') + '</button>') + '</td>' : '') + '</tr>';
    }).join('') + '</tbody></table>';
  // Torneos del equipo
  h += '<div class="rkHeading"><h2>Torneos</h2>' + (cap ? '<button type="button" class="btn sm" data-eqa="nuevoTorneo">' + ic('plus') + 'Crear torneo</button>' : '') + '</div>';
  h += t.torneos.length ? '<div class="eqTorList">' + t.torneos.map(eqTorCardHTML).join('') + '</div>' : '<p class="empty eqNote">' + (cap ? 'Este equipo todavía no ha jugado torneos. Crea uno y reta a otros equipos.' : 'Este equipo todavía no ha jugado torneos.') + '</p>';
  return h;
}

// Globo de conversación para el botón de WhatsApp.
const eqWaIcon = () => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5 5.6 16A8 8 0 1 1 8.4 18.6Z"/><path d="M9 9.5c.3 1.9 1.7 3.6 3.6 4.4l1-.9 1.6.7"/></svg>';

// Invitación: lo que ve quien abre el enlace.
function eqInviteHTML(e) {
  const member = !!e.rol;
  return '<section class="homeJournal eqJoin" aria-labelledby="eqJoinT">' + eqShield(e, 'xl') +
    '<p class="eyebrow">' + esc(e.capitan ? e.capitan + ' te invita a' : 'Te invitan a') + '</p><h2 id="eqJoinT">' + esc(e.nombre) + '</h2>' +
    '<p class="eqJoinWhere">' + esc(eqWhere(e)) + ' · ' + eqPlural(e.total, 'jugador', 'jugadores') + (e.elo ? ' · Elo ' + e.elo : '') + '</p>' +
    (e.lema ? '<p class="eqLema">«' + esc(e.lema) + '»</p>' : '') +
    (member ? '<button type="button" class="btn pri big" data-eqnav="equipo:' + e.id + '">' + ic('next') + 'Ya eres parte del equipo · Ver equipo</button>' :
      '<button type="button" class="btn pri big" data-eqa="unirme">' + ic('users') + 'Unirme al equipo</button>' + (PROF ? '<p class="eqJoinMe">Entrarás como <b>' + esc(PROF.alias) + '</b>.</p>' : '<p class="eqJoinMe">Primero elegirás tu alias de jugador.</p>')) +
    '</section>';
}

// Ficha de un torneo.
function eqTorneoHTML(t) {
  const w = eqWhen(t), regs = t.mis_equipos.filter(e => e.inscrito), capsFree = t.mis_equipos.filter(e => e.rol === 'capitan' && !e.inscrito);
  const live = w.k === 'live', soon = w.k === 'soon', over = w.k === 'done' || w.k === 'closing';
  const seeking = NET.seek && NET.seek.torneo === t.id;
  const myTeam = t.tabla.find(x => x.id === t.mi_equipo), me = myTeam?.lideres.find(p => p.id === t.yo);
  let act = '', status = '';
  if (t.estado === 'cancelado') status = 'El organizador canceló este torneo.';
  else if (over) status = t.ganador ? '' : t.estado === 'terminado' ? 'Ningún equipo sumó puntos.' : 'Se están cerrando las últimas partidas. El resultado final sale en unos minutos.';
  else if (regs.length) {
    if (live) act = seeking ? '<button type="button" class="btn pri big eqPlay searching" data-eqa="jugar">' + ic('close') + '<span data-eqseek>Buscando rival…</span></button>' :
      '<button type="button" class="btn pri big eqPlay" data-eqa="jugar">' + ic('bolt') + 'Jugar una partida</button>';
    status = live ? (seeking ? 'Te emparejamos con alguien de otro equipo. Toca para cancelar.' : t.mi_equipo ? 'Juegas por ' + (myTeam?.nombre || '') + '.' + (me ? ' Llevas ' + eqPlural(me.puntos, 'punto', 'puntos') + ' en ' + eqPlural(me.partidas, 'partida', 'partidas') + '.' : '') : 'Tu equipo está inscrito. Toca Jugar para entrar.') :
      'Tu equipo está inscrito. Vuelve cuando empiece: cada partida que ganes suma puntos para tu equipo.';
  } else if (capsFree.length && t.invitado) {
    act = '<button type="button" class="btn pri big" data-eqa="inscribir">' + ic('plus') + (capsFree.length === 1 ? 'Inscribir a ' + esc(capsFree[0].nombre) : 'Inscribir a mi equipo') + '</button>';
    status = 'Eres capitán: inscribe a tu equipo para que sus jugadores puedan jugar.';
  } else if (capsFree.length) status = 'Este torneo es privado. Pide el enlace de invitación al organizador para inscribir a tu equipo.';
  else if (t.mis_equipos.length) status = 'Ninguno de tus equipos está inscrito. Un capitán puede inscribirlo con el enlace del torneo.';
  else status = 'Para jugar, únete a un equipo inscrito con el enlace de invitación de su capitán.';
  const champ = t.ganador ? t.tabla.find(x => x.id === t.ganador.id) || t.ganador : null;
  let h = '<section class="homeJournal eqTorHero' + (champ ? ' won' : '') + '" aria-label="Estado del torneo">';
  if (champ) h += '<div class="eqWinner">' + cupArt + eqShield(champ, 'lg') + '<div><p class="eyebrow">Campeón</p><h2>' + esc(champ.nombre) + '</h2><p>' + (champ.puntos != null ? eqPlural(champ.puntos, 'punto', 'puntos') : '') + '</p></div></div>';
  else h += '<div class="eqClock"><span class="eqPill ' + w.k + '" data-eqwhen="' + esc(t.inicio) + '|' + esc(t.fin) + '|' + t.estado + '" data-short>' + esc(eqWhen(t, true).label) + '</span>' +
    (soon || live ? '<p class="eqCount2"><span>' + (soon ? 'Empieza en' : 'Termina en') + '</span><b role="timer" data-eqcount="' + esc(soon ? t.inicio : t.fin) + '">' + eqClock(Date.parse(soon ? t.inicio : t.fin) - eqNow()) + '</b></p>' : '') + '</div>';
  h += '<dl class="eqFacts"><div><dt>Ritmo</dt><dd>' + esc(eqTcName(t.ritmo)) + '</dd></div><div><dt>Duración</dt><dd>' + Math.round((Date.parse(t.fin) - Date.parse(t.inicio)) / 60000) + ' min</dd></div>' +
    '<div><dt>' + (soon ? 'Empieza' : 'Empezó') + '</dt><dd>' + esc(eqDate(t.inicio)) + '</dd></div><div><dt>Equipos</dt><dd>' + t.equipos + ' de ' + t.max_equipos + '</dd></div></dl>';
  h += '<div class="eqTorAct">' + act + (status ? '<p class="eqStatus" role="status">' + esc(status) + '</p>' : '') + '</div>';
  // Compartir y administrar.
  const share = t.codigo && !over && t.estado !== 'cancelado';
  const tools = [];
  if (share) tools.push('<button type="button" class="lnk" data-eqa="copiarTor">' + ic('link') + 'Invitar a otros equipos</button>');
  if (soon && regs.some(e => e.rol === 'capitan' && e.id !== t.organiza?.id)) tools.push('<button type="button" class="lnk" data-eqa="retirar">' + ic('exit') + 'Retirar a mi equipo</button>');
  if (soon && t.organizo) tools.push('<button type="button" class="lnk eqDanger" data-eqa="cancelarTor">' + ic('close') + 'Cancelar torneo</button>');
  if (tools.length) h += '<div class="eqTools">' + tools.join('') + '</div>';
  h += '</section>';
  // Tabla de equipos.
  h += '<div class="rkHeading"><h2>Tabla de equipos</h2><span class="small">Suman los ' + t.lideres + ' mejores de cada equipo</span></div>';
  h += !t.tabla.length ? '<p class="empty eqNote">Todavía no hay equipos inscritos.</p>' : '<ol class="eqTable">' + t.tabla.map((e, i) => eqTorRowHTML(t, e, i)).join('') + '</ol>';
  const rules = [['bolt', 'Juega cuantas quieras', 'Mientras dura el torneo, cada partida es contra alguien de otro equipo.'], ['medal', 'Victoria 2 · Tablas 1', 'Las partidas también cuentan para tu Elo en línea.'],
    ['users', 'Suman los ' + t.lideres + ' mejores', 'El puntaje del equipo es la suma de sus ' + t.lideres + ' mejores jugadores.'], ['refresh', 'Máximo 3 por rival', 'Contra un mismo rival cuentan como máximo 3 partidas.']];
  h += '<section class="eqRules" aria-labelledby="eqRulesT"><h2 id="eqRulesT">Cómo se juega</h2><ul>' + rules.map(([i, b, p]) => '<li><span class="eqRuleIc">' + ic(i) + '</span><span><b>' + esc(b) + '</b>' + esc(p) + '</span></li>').join('') + '</ul></section>';
  return h;
}
function eqTorRowHTML(t, e, i) {
  const mine = e.id === t.mi_equipo || t.mis_equipos.some(m => m.id === e.id), open = EQ.menu === 'row-' + e.id || (EQ.menu == null && mine);
  const players = e.lideres.filter(p => p.partidas > 0), top = Math.max(1, ...t.tabla.map(x => x.puntos));
  const bar = t.estado !== 'proximo' ? '<span class="eqBar" aria-hidden="true"><i style="width:' + Math.round(e.puntos / top * 100) + '%"></i></span>' : '';
  return '<li class="eqRow' + (mine ? ' me' : '') + '" style="--eq:' + eqColor(e.color) + '"><div class="eqRowMain"><span class="lpos' + (e.puntos && i < 3 ? ' medal place' + (i + 1) : '') + '">' + (i + 1) + '</span>' + eqShield(e, 'sm') +
    '<span class="eqRowTx"><b>' + esc(e.nombre) + (mine ? ' <em class="ia you">' + 'Tu equipo' + '</em>' : '') + '</b><span>' + (t.estado === 'proximo' ? esc(eqWhere(e)) : eqPlural(e.jugadores, 'jugador', 'jugadores') + ' · ' + eqPlural(e.partidas, 'partida', 'partidas')) + '</span>' + bar + '</span>' +
    (t.estado === 'proximo' ? '<span class="eqPts"><span class="eqPill done">' + 'Inscrito' + '</span></span>' : '<span class="eqPts"><b>' + e.puntos + '</b><span>' + (e.puntos === 1 ? 'punto' : 'puntos') + '</span></span>') +
    (players.length ? '<button type="button" class="iconBtn eqExpand" data-eqa="fila" data-id="' + e.id + '" data-eqk="row-' + e.id + '" aria-expanded="' + open + '" aria-label="Jugadores de ' + esc(e.nombre) + '">' + ic('chevron') + '</button>' : '<span class="eqExpand" aria-hidden="true"></span>') + '</div>' +
    (players.length && open ? '<ol class="eqLeaders">' + players.map((p, j) => '<li class="' + (j < t.lideres ? 'counts' : '') + (p.id === t.yo ? ' you' : '') + '">' + playerAvatar(p, 'xs') + '<span><b>' + esc(p.name) + (p.id === t.yo ? ' <em class="ia you">' + 'Tú' + '</em>' : '') + '</b><small>' + eqPlural(p.ganadas, 'victoria', 'victorias') + ' en ' + eqPlural(p.partidas, 'partida', 'partidas') + '</small></span><em>' + p.puntos + '</em></li>').join('') + '</ol>' : '') + '</li>';
}
function eqClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
  if (d) return d + '\u00a0d ' + hh + '\u00a0h';
  return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0');
}
const eqDate = iso => { const d = new Date(Date.parse(iso)); return d.toLocaleDateString(document.documentElement.lang, { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(document.documentElement.lang, { hour: 'numeric', minute: '2-digit' }); };

// Cada segundo: relojes y estados; cada 10 s (torneo en curso) o 30 s, nuevos datos.
function eqTick() {
  document.querySelectorAll('#v-equipos [data-eqcount]').forEach(el => { const v = eqClock(Date.parse(el.dataset.eqcount) - eqNow()); if (el.textContent !== v) el.textContent = v; });
  document.querySelectorAll('#v-equipos [data-eqwhen]').forEach(el => {
    const [inicio, fin, estado] = el.dataset.eqwhen.split('|'), w = eqWhen({ inicio, fin, estado }, el.hasAttribute('data-short'));
    if (el.textContent !== w.label) { el.textContent = w.label; el.className = 'eqPill ' + w.k; }
  });
  const s = document.querySelector('#v-equipos [data-eqseek]');
  if (s && NET.seek) { const secs = Math.floor((Date.now() - NET.seek.since) / 1000); s.textContent = 'Buscando rival · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'); }
}
function eqSchedule() {
  clearInterval(EQ.tick); clearInterval(EQ.timer);
  if (ROUTE !== 'equipos' || !eqOk()) return;
  EQ.tick = setInterval(() => { if (ROUTE !== 'equipos') { clearInterval(EQ.tick); return; } if (!document.hidden) eqTick(); }, 1000);
  EQ.timer = setInterval(() => {
    if (ROUTE !== 'equipos') { clearInterval(EQ.timer); return; }
    if (document.hidden || document.querySelector('.modal:not([hidden])')) return;
    const t = EQ.tor, every = EQ.page === 'torneo' && t && (t.estado === 'en_curso' || t.estado === 'cerrando' || Date.parse(t.inicio) - eqNow() < 60000) ? 10000 : 30000;
    if (Date.now() - EQ.loadedAt >= every - 500) eqLoad();
  }, 5000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ROUTE === 'equipos' && Date.now() - EQ.loadedAt > 8000) eqLoad(); });

// ───── Acciones
async function eqAction(a, el) {
  const t = EQ.team, tor = EQ.tor;
  if (a === 'reload') { eqLoad(); return; }
  if (a === 'crear') { eqNeedProfile(() => eqTeamForm(null)); return; }
  if (a === 'editar' && t) { eqTeamForm(t); return; }
  if (a === 'pegar') { eqPasteForm(); return; }
  if (a === 'invitar') { EQ.invOpen = !EQ.invOpen; eqPaint(); if (EQ.invOpen) $('eqInvUrl')?.select(); return; }
  if (a === 'copiarInv') { eqCopy($('eqInvUrl').value, 'Únete a mi equipo ' + (t?.nombre || '') + ' en JaqueChess.', 'Enlace copiado. Compártelo con tu equipo.'); return; }
  if (a === 'nuevoCodigo' && t) {
    eqConfirm('¿Crear un enlace nuevo?', 'El enlace anterior dejará de funcionar. Quien ya está en el equipo sigue en él.', 'Crear enlace nuevo', false, async () => {
      const r = await eqRpc('jc_equipo_admin', { p_equipo: t.id, p_accion: 'codigo', p_jugador: null });
      if (eqFail(r)) return;
      t.codigo = r.codigo; EQ.invOpen = true; eqPaint(); toast('Listo: hay un enlace nuevo.');
    });
    return;
  }
  if (a === 'opciones' && t) { eqTeamMenu(t); return; }
  if (a === 'miembro' && t) { eqMemberMenu(t, t.miembros.find(m => m.id === el.dataset.id)); return; }
  if (a === 'nuevoTorneo') { eqNeedProfile(() => eqTorneoForm()); return; }
  if (a === 'unirme' && EQ.inv) {
    const code = EQ.code;
    eqNeedProfile(async () => {
      const r = await eqRpc('jc_equipo_unirse', { p_codigo: code });
      if (eqFail(r)) return;
      toast(r.ya ? 'Ya eras parte de ' + EQ.inv.nombre + '.' : 'Ya eres parte de ' + EQ.inv.nombre + '.');
      say('Te uniste al equipo ' + EQ.inv.nombre + '.');
      eqNav({ equipo: r.id }, { replace: true });
    });
    return;
  }
  if (a === 'fila') { const k = 'row-' + el.dataset.id; EQ.menu = el.getAttribute('aria-expanded') === 'true' ? 'none' : k; eqPaint(); return; }
  if (a === 'copiarTor' && tor) { eqCopy(eqShareUrl({ torneo: tor.id, c: tor.publico ? '' : tor.codigo }), 'Los invito al torneo ' + tor.nombre + ' en JaqueChess.', 'Enlace del torneo copiado. Envíalo a los capitanes de los otros equipos.'); return; }
  if (a === 'inscribir' && tor) { eqRegister(tor); return; }
  if (a === 'retirar' && tor) {
    const mine = tor.mis_equipos.filter(e => e.inscrito && e.rol === 'capitan' && e.id !== tor.organiza?.id);
    const go2 = e => eqConfirm('¿Retirar a ' + e.nombre + '?', 'Tu equipo dejará el torneo. Podrás volver a inscribirlo antes de que empiece.', 'Retirar equipo', true, async () => {
      const r = await eqRpc('jc_torneo_retirar', { p_torneo: tor.id, p_equipo: e.id });
      if (!eqFail(r)) { toast(e.nombre + ' ya no está en el torneo.'); eqLoad(); }
    }, 'exit');
    if (mine.length === 1) go2(mine[0]); else eqPick('¿Qué equipo retiras?', mine, go2);
    return;
  }
  if (a === 'cancelarTor' && tor) {
    eqConfirm('¿Cancelar el torneo?', 'Se cancela para todos los equipos inscritos. No se puede deshacer.', 'Cancelar torneo', true, async () => {
      const r = await eqRpc('jc_torneo_retirar', { p_torneo: tor.id, p_equipo: tor.organiza.id });
      if (!eqFail(r)) { toast('Torneo cancelado.'); eqNav({}, { replace: true }); }
    }, 'close');
    return;
  }
  if (a === 'jugar' && tor) { if (NET.seek && NET.seek.torneo === tor.id) { cancelSeek(); eqPaint(); } else eqPlay(tor); return; }
}
function eqCopy(url, text, done) {
  if (navigator.share && isPhone()) { navigator.share({ title: 'JaqueChess', text, url }).catch(e => { if (e.name !== 'AbortError') eqCopyText(url, done); }); return; }
  eqCopyText(url, done);
}
function eqCopyText(url, done) {
  try { navigator.clipboard.writeText(url).then(() => toast(done), () => toast('Selecciona el enlace y cópialo.')); } catch (e) { toast('Selecciona el enlace y cópialo.'); }
}

// ───── Ventana de Equipos (formularios, confirmaciones y menús)
function eqDialog(title, body, actions, wide, intro) {
  setText('mEqT', title);
  setText('mEqIntro', intro || ''); $('mEqIntro').hidden = !intro;
  $('mEqBody').innerHTML = body;
  $('mEqAct').innerHTML = actions;
  $('mEqAct').hidden = !actions;
  const box = $('mEq').querySelector('.mbox');
  box.style.setProperty('--dw', wide === 2 ? '780px' : wide ? '580px' : '440px');
  box.dataset.eqkind = EQ.form?.kind || '';
  openModal('mEq');
}
// Confirmación con su icono: rojo si borra o saca a alguien.
function eqConfirm(title, text, label, danger, fn, icon) {
  EQ.form = { kind: 'confirm', fn };
  eqDialog(title, '<div class="eqConfirm' + (danger ? ' danger' : '') + '"><span class="eqConfIc">' + ic(icon || (danger ? 'trash' : 'refresh')) + '</span><p class="eqDlgTx">' + esc(text) + '</p></div>',
    '<button type="button" class="btn" data-close>Volver</button><button type="button" class="btn ' + (danger ? 'warnb' : 'pri') + '" data-eqf="ok">' + esc(label) + '</button>');
}
function eqPick(title, teams, fn) {
  EQ.form = { kind: 'pick', fn, teams };
  eqDialog(title, '<div class="eqMenu">' + teams.map(e => '<button type="button" class="eqMenuI" data-eqf="pick" data-id="' + e.id + '">' + eqShield(e, 'xs') + '<span><b>' + esc(e.nombre) + '</b>' + (e.rol === 'capitan' ? '<small>Eres capitán</small>' : '') + '</span>' + ic('next') + '</button>').join('') + '</div>', '');
}
// Menú con una cabecera (escudo o avatar) y opciones con su explicación; las que borran, aparte y en rojo.
const eqMenuItem = (f, icon, t, d, cls) => '<button type="button" class="eqMenuI' + (cls ? ' ' + cls : '') + '" data-eqf="' + f + '"><span class="eqMenuIc">' + ic(icon) + '</span><span><b>' + esc(t) + '</b><small>' + esc(d) + '</small></span></button>';
function eqTeamMenu(t) {
  const cap = t.rol === 'capitan';
  EQ.form = { kind: 'menu', t };
  eqDialog('Opciones del equipo', '<div class="eqMenuHead">' + eqShield(t, 'sm') + '<span><b>' + esc(t.nombre) + '</b><small>' + (cap ? 'Eres capitán' : 'Eres jugador') + ' · ' + eqPlural(t.total, 'jugador', 'jugadores') + '</small></span></div>' +
    '<div class="eqMenu">' + (cap ? eqMenuItem('editar', 'edit', 'Editar nombre y escudo', 'Cambia el nombre, el tipo, el lema, la pieza o el color.') : '') + '</div>' +
    '<div class="eqMenu eqMenuDanger">' + eqMenuItem('salir', 'exit', 'Salir del equipo', 'Podrás volver con un enlace de invitación.', 'warnI') +
    (cap ? eqMenuItem('cerrar', 'trash', 'Cerrar el equipo', 'Desaparece de la clasificación y nadie más podrá unirse.', 'warnI') : '') + '</div>', '');
}
function eqMemberMenu(t, m) {
  if (!m) return;
  EQ.form = { kind: 'member', t, m };
  eqDialog('Opciones del jugador', '<div class="eqMenuHead">' + playerAvatar(m) + '<span><b>' + esc(m.name) + '</b><small>' + (m.rol === 'capitan' ? 'Capitán' : 'Jugador') + (m.games ? ' · Elo ' + m.rating : '') + '</small></span></div>' +
    '<div class="eqMenu">' + (m.rol === 'capitan' ? eqMenuItem('miembro', 'user', 'Quitarle la capitanía', 'Seguirá en el equipo como jugador.') : eqMenuItem('capitan', 'crown', 'Hacerlo capitán', 'Podrá invitar, editar el equipo y crear torneos.')) + '</div>' +
    '<div class="eqMenu eqMenuDanger">' + eqMenuItem('quitar', 'close', 'Quitar del equipo', 'Saldrá del equipo y de sus próximos torneos.', 'warnI') + '</div>', '');
}
// Crear o editar un equipo, con vista previa del escudo.
function eqTeamForm(t) {
  const f = EQ.form = { kind: 'team', t, color: t ? t.color : Math.floor(Math.random() * EQ_COLORES.length), emblema: t ? t.emblema : 2, tipo: t ? t.tipo : 'colegio' };
  const country = t ? t.pais : countryCode(PROF?.country) || '';
  const opts = '<option value="">Sin indicar</option>' + countries().ordered.map(c => '<option value="' + c.code + '"' + (c.code === country ? ' selected' : '') + '>' + esc(c.label) + '</option>').join('');
  eqDialog(t ? 'Editar equipo' : 'Crear equipo',
    '<div class="eqForm"><div class="eqPreview" aria-hidden="true"><span class="eqPrevShield" id="eqPrevShield"></span><b id="eqPrevName"></b><span id="eqPrevWhere"></span><i id="eqPrevLema"></i></div>' +
    '<div class="eqFields"><div class="eqGroup"><p class="eqGroupT">Datos</p>' +
    '<div class="mSec"><label class="lbl" for="eqName">Nombre del equipo</label><input class="inp" id="eqName" maxlength="32" autocomplete="off" placeholder="Por ejemplo: Colegio San José" value="' + esc(t ? t.nombre : '') + '"><p class="err" id="eqNameErr" hidden></p></div>' +
    '<div class="mSec"><span class="lbl" id="eqTipoL">Tipo</span><div class="eqChips" role="radiogroup" aria-labelledby="eqTipoL">' + Object.entries(EQ_TIPOS).map(([k, v]) => '<button type="button" class="eqChip" role="radio" data-eqtipo="' + k + '" aria-checked="' + (f.tipo === k) + '">' + esc(v) + '</button>').join('') + '</div></div>' +
    '<div class="eqTwo"><div class="mSec"><label class="lbl" for="eqPais">País</label><select class="sel" id="eqPais">' + opts + '</select></div>' +
    '<div class="mSec"><label class="lbl" for="eqLema">Lema <span>(opcional)</span></label><input class="inp" id="eqLema" maxlength="80" autocomplete="off" placeholder="Pensamos antes de mover" value="' + esc(t ? t.lema : '') + '"></div></div></div>' +
    '<div class="eqGroup"><p class="eqGroupT">Escudo</p>' +
    '<div class="mSec"><span class="lbl" id="eqPzL">Pieza</span><div class="eqPieces" role="radiogroup" aria-labelledby="eqPzL">' + [2, 3, 4, 5, 6, 1].map(n => '<button type="button" class="lvO" role="radio" data-eqpz="' + n + '" aria-checked="' + (f.emblema === n) + '"><span class="mp" aria-hidden="true">' + glyph(n) + '</span><span class="lvE">' + EQ_PIEZAS[n] + '</span></button>').join('') + '</div></div>' +
    '<div class="mSec"><div class="lblRow"><span class="lbl" id="eqColL">Color</span><span class="lblAside" id="eqColName"></span></div><div class="eqColors" role="radiogroup" aria-labelledby="eqColL">' + EQ_COLORES.map(([c, n], i) => '<button type="button" role="radio" data-eqcol="' + i + '" aria-checked="' + (f.color === i) + '" aria-label="' + esc(n) + '" title="' + esc(n) + '" style="--eq:' + c + '"></button>').join('') + '</div></div></div><p class="err eqFormErr" id="eqTeamErr" role="alert" hidden></p></div></div>',
    '<button type="button" class="btn" data-close>Cancelar</button><button type="button" class="btn pri" data-eqf="guardarEquipo">' + ic(t ? 'check' : 'plus') + (t ? 'Guardar cambios' : 'Crear equipo') + '</button>', 2,
    t ? '' : 'Tu equipo entra en la clasificación cuando sus jugadores juegan partidas con Elo.');
  eqPreview();
  if (!isPhone()) $('eqName').focus();
}
function eqPreview() {
  const f = EQ.form;
  if (!f || f.kind !== 'team' || !$('eqPrevShield')) return;
  $('eqPrevShield').innerHTML = eqShield({ color: f.color, emblema: f.emblema }, 'xl');
  $('eqPrevShield').closest('.eqPreview').style.setProperty('--eq', eqColor(f.color));
  setText('eqPrevName', $('eqName').value.trim() || 'Tu equipo');
  setText('eqPrevWhere', eqWhere({ tipo: f.tipo, pais: $('eqPais').value }));
  const lema = $('eqLema').value.trim();
  setText('eqPrevLema', lema ? '«' + lema + '»' : '');
  setText('eqColName', (EQ_COLORES[f.color] || EQ_COLORES[0])[1]);
  document.querySelectorAll('#mEq [data-eqtipo]').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.eqtipo === f.tipo)); b.tabIndex = b.dataset.eqtipo === f.tipo ? 0 : -1; });
  document.querySelectorAll('#mEq [data-eqpz]').forEach(b => { b.setAttribute('aria-checked', String(+b.dataset.eqpz === f.emblema)); b.tabIndex = +b.dataset.eqpz === f.emblema ? 0 : -1; });
  document.querySelectorAll('#mEq [data-eqcol]').forEach(b => { b.setAttribute('aria-checked', String(+b.dataset.eqcol === f.color)); b.tabIndex = +b.dataset.eqcol === f.color ? 0 : -1; });
}
async function eqSaveTeam(btn) {
  const f = EQ.form, name = $('eqName').value.replace(/\s+/g, ' ').trim();
  $('eqTeamErr').hidden = true;
  const bad = name.replace(/[^\p{L}\p{N}]/gu, '').length < 3 ? 'nombre' : eqTextoMal(name);
  if (bad) { $('eqNameErr').textContent = EQ_ERR[bad]; $('eqNameErr').hidden = false; $('eqName').setAttribute('aria-invalid', 'true'); $('eqName').focus(); return; }
  const badL = eqTextoMal($('eqLema').value);
  if (badL) { $('eqTeamErr').textContent = 'Lema: ' + EQ_ERR[badL]; $('eqTeamErr').hidden = false; $('eqLema').focus(); return; }
  if (name.length < 3) { $('eqNameErr').textContent = EQ_ERR.nombre; $('eqNameErr').hidden = false; $('eqName').setAttribute('aria-invalid', 'true'); $('eqName').focus(); return; }
  btn.disabled = true;
  const args = { p_nombre: name, p_tipo: f.tipo, p_pais: $('eqPais').value, p_lema: $('eqLema').value.trim(), p_color: f.color, p_emblema: f.emblema };
  const r = f.t ? await eqRpc('jc_equipo_editar', Object.assign({ p_equipo: f.t.id }, args)) : await eqRpc('jc_equipo_crear', args);
  btn.disabled = false;
  // Errores del nombre, junto al nombre; los del lema, con «Lema:» delante.
  if (r && (r.error === 'nombre' || r.error === 'repetido' || r.campo === 'nombre')) { $('eqNameErr').textContent = EQ_ERR[r.error]; $('eqNameErr').hidden = false; $('eqName').setAttribute('aria-invalid', 'true'); $('eqName').focus(); return; }
  if (r && r.campo === 'lema') { $('eqTeamErr').textContent = 'Lema: ' + EQ_ERR[r.error]; $('eqTeamErr').hidden = false; $('eqLema').focus(); return; }
  if (eqFail(r, $('eqTeamErr'))) return;
  closeModals(true);
  if (f.t) { toast('Cambios guardados.'); eqLoad(); return; }
  toast('Creaste ' + name + '. Ahora invita a tus compañeros.');
  EQ.invOpen = true;
  eqNav({ equipo: r.id });
  EQ.invOpen = true;
}
// Pegar un enlace de invitación (por ejemplo, recibido en otro aparato).
function eqPasteForm() {
  EQ.form = { kind: 'paste' };
  eqDialog('Unirme con un enlace', '<div class="mSec"><label class="lbl" for="eqPaste">Enlace de invitación</label><div class="eqPasteBox">' + ic('link') + '<input class="inp" id="eqPaste" autocomplete="off" inputmode="url" placeholder="Pega aquí el enlace que te enviaron"></div><p class="err" id="eqPasteErr" hidden></p></div>' +
    '<ol class="eqSteps"><li>Pídele el enlace a un jugador del equipo. Lo encuentra en la ficha del equipo, en «Invitar jugadores».</li><li>Pégalo aquí y toca Continuar.</li><li>Verás el equipo y podrás unirte. También sirve para el enlace de un torneo.</li></ol>',
    '<button type="button" class="btn" data-close>Cancelar</button><button type="button" class="btn pri" data-eqf="pegar">Continuar' + ic('next') + '</button>', false, 'Únete a un equipo o a un torneo con el enlace que te enviaron.');
  $('eqPaste').focus();
}
function eqPasteGo() {
  const v = $('eqPaste').value.trim(), m = v.match(/[?&]unirse=([a-f0-9]{12})/i) || v.match(/^([a-f0-9]{12})$/i), t = v.match(/[?&]torneo=(t[a-f0-9]{10})(?:.*[?&]c=([a-f0-9]{12}))?/i);
  if (m) { closeModals(true); eqNav({ unirse: m[1].toLowerCase() }); return; }
  if (t) { closeModals(true); eqNav({ torneo: t[1].toLowerCase(), c: (t[2] || '').toLowerCase() }); return; }
  $('eqPasteErr').textContent = 'Ese no parece un enlace de invitación de JaqueChess. Revisa que esté completo.'; $('eqPasteErr').hidden = false; $('eqPaste').setAttribute('aria-invalid', 'true');
}
// Crear un torneo.
async function eqTorneoForm() {
  let teams = EQ.page === 'equipo' && EQ.team?.rol === 'capitan' ? [EQ.team] : null;
  if (!teams) {
    const mine = EQ.mine || (await eqRpc('jc_mis_equipos', { p_clave: EQ.key }))?.equipos || [];
    teams = mine.filter(e => e.rol === 'capitan');
    if (EQ.page === 'equipo' && EQ.team) teams.sort((a, b) => (b.id === EQ.team.id) - (a.id === EQ.team.id));
  }
  if (!teams.length) { toast('Para crear un torneo tienes que ser capitán de un equipo.'); return; }
  const f = EQ.form = { kind: 'torneo', equipo: teams[0].id, cuando: 'pronto', minutos: 30, ritmo: '3+2', lideres: 5, max: 8, publico: true };
  const pad = n => String(n).padStart(2, '0'), d = new Date(Date.now() + 864e5);
  d.setMinutes(0, 0, 0); d.setHours(16);
  const local = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const cats = {};
  for (const r of EQ_RITMOS) (cats[tcCat(tcObj(r))] ||= []).push(r);
  eqDialog('Crear torneo',
    '<div class="eqGroup"><p class="eqGroupT">Datos</p><div class="mSec"><label class="lbl" for="eqTorName">Nombre del torneo</label><input class="inp" id="eqTorName" maxlength="40" autocomplete="off" placeholder="Por ejemplo: Copa Interescolar" value="' + esc('Torneo de ' + teams[0].nombre).slice(0, 40) + '"><p class="err" id="eqTorErr" hidden></p></div>' +
    (teams.length > 1 ? '<div class="mSec"><label class="lbl" for="eqTorTeam">Organiza</label><select class="sel" id="eqTorTeam">' + teams.map(e => '<option value="' + e.id + '">' + esc(e.nombre) + '</option>').join('') + '</select></div>' : '') + '</div>' +
    '<div class="eqGroup"><p class="eqGroupT">Cuándo</p><div class="mSec"><span class="lbl" id="eqWhenL">Empieza</span><div class="seg" role="radiogroup" aria-labelledby="eqWhenL">' + [['ahora', 'Ahora'], ['pronto', 'En 15 min'], ['otra', 'Otra hora']].map(([k, v]) => '<button type="button" class="segB" role="radio" data-eqwhen2="' + k + '" aria-checked="' + (f.cuando === k) + '">' + v + '</button>').join('') + '</div>' +
    '<input class="inp" type="datetime-local" id="eqTorDate" value="' + local + '" aria-label="Fecha y hora de inicio" hidden></div>' +
    '<div class="mSec"><span class="lbl" id="eqDurL">Duración</span><div class="seg eqSeg6" role="radiogroup" aria-labelledby="eqDurL">' + EQ_DURACIONES.map(m => '<button type="button" class="segB" role="radio" data-eqdur="' + m + '" aria-checked="' + (f.minutos === m) + '">' + m + ' min</button>').join('') + '</div></div></div>' +
    '<div class="eqGroup"><p class="eqGroupT">Partidas</p><div class="mSec"><span class="lbl" id="eqTcL">Ritmo</span><div class="tcPick" role="radiogroup" aria-labelledby="eqTcL">' + Object.entries(cats).map(([c, rs]) => '<div class="tcRow"><span class="tcCat">' + TCAT[c] + '</span><div class="tcChips">' + rs.map(r => '<button type="button" class="tcO" role="radio" data-eqtc="' + r + '" aria-checked="' + (f.ritmo === r) + '">' + r + '</button>').join('') + '</div></div>').join('') + '</div></div>' +
    '<div class="eqTwo"><div class="mSec"><label class="lbl" for="eqLid">Suman puntos</label><select class="sel" id="eqLid">' + [3, 5, 8, 10].map(n => '<option value="' + n + '"' + (n === 5 ? ' selected' : '') + '>Los ' + n + ' mejores de cada equipo</option>').join('') + '</select></div>' +
    '<div class="mSec"><label class="lbl" for="eqMax">Cupo</label><select class="sel" id="eqMax">' + [2, 4, 6, 8, 12, 16, 20].map(n => '<option value="' + n + '"' + (n === 8 ? ' selected' : '') + '>Hasta ' + n + ' equipos</option>').join('') + '</select></div></div></div>' +
    '<div class="eqGroup"><p class="eqGroupT" id="eqPubL">Quién puede inscribirse</p><div class="eqOpts" role="radiogroup" aria-labelledby="eqPubL">' +
    '<button type="button" class="eqOpt" role="radio" data-eqpub="1" aria-checked="true"><span class="eqOptIc">' + ic('globe') + '</span><span><b>Cualquier equipo</b><small>Aparece en la lista de torneos de Equipos.</small></span></button>' +
    '<button type="button" class="eqOpt" role="radio" data-eqpub="0" aria-checked="false"><span class="eqOptIc">' + ic('link') + '</span><span><b>Solo con enlace</b><small>Se inscriben los equipos que reciban el enlace.</small></span></button></div></div>',
    '<button type="button" class="btn" data-close>Cancelar</button><button type="button" class="btn pri" data-eqf="crearTorneo">' + ic('trophy') + 'Crear torneo</button>', true,
    'Los jugadores de cada equipo juegan contra los de otros equipos y suman puntos para el suyo.');
}
function eqTorneoSync() {
  const f = EQ.form;
  if (!f || f.kind !== 'torneo') return;
  document.querySelectorAll('#mEq [data-eqwhen2]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.eqwhen2 === f.cuando)));
  document.querySelectorAll('#mEq [data-eqdur]').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.eqdur === f.minutos)));
  document.querySelectorAll('#mEq [data-eqtc]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.eqtc === f.ritmo)));
  document.querySelectorAll('#mEq [data-eqpub]').forEach(b => b.setAttribute('aria-checked', String((b.dataset.eqpub === '1') === f.publico)));
  $('eqTorDate').hidden = f.cuando !== 'otra';
}
async function eqSaveTorneo(btn) {
  const f = EQ.form, name = $('eqTorName').value.replace(/\s+/g, ' ').trim(), err = $('eqTorErr');
  err.hidden = true;
  const bad = name.replace(/[^\p{L}\p{N}]/gu, '').length < 3 ? 'nombre' : eqTextoMal(name);
  if (bad) { err.textContent = EQ_ERR[bad]; err.hidden = false; $('eqTorName').focus(); return; }
  let start = f.cuando === 'ahora' ? eqNow() : f.cuando === 'pronto' ? eqNow() + 15 * 60000 : Date.parse($('eqTorDate').value);
  if (f.cuando === 'otra' && (!Number.isFinite(start) || start < Date.now() - 60000 || start > Date.now() + 60 * 864e5)) { err.textContent = EQ_ERR.fecha; err.hidden = false; $('eqTorDate').focus(); return; }
  if (f.cuando === 'otra') start = Math.max(start, eqNow());
  btn.disabled = true;
  const r = await eqRpc('jc_torneo_crear', { p_equipo: $('eqTorTeam')?.value || f.equipo, p_nombre: name, p_inicio: new Date(start).toISOString(), p_minutos: f.minutos, p_ritmo: f.ritmo, p_lideres: +$('eqLid').value, p_max: +$('eqMax').value, p_publico: f.publico });
  btn.disabled = false;
  if (eqFail(r, err)) return;
  closeModals(true);
  toast('Torneo creado. Comparte el enlace con los otros equipos.');
  eqNav({ torneo: r.id });
}
// Inscribir a uno de mis equipos (soy su capitán).
function eqRegister(tor) {
  const free = tor.mis_equipos.filter(e => e.rol === 'capitan' && !e.inscrito);
  const go2 = async e => {
    const r = await eqRpc('jc_torneo_inscribir', { p_torneo: tor.id, p_equipo: e.id, p_codigo: EQ.code || tor.codigo || null });
    if (eqFail(r)) return;
    closeModals(true);
    toast(e.nombre + ' quedó inscrito. Avísale a tu equipo.');
    eqLoad();
  };
  if (free.length === 1) go2(free[0]); else eqPick('¿Qué equipo inscribes?', free, go2);
}
// Jugar una partida del torneo: apuntarse (con un equipo inscrito) y buscar rival de otro equipo.
async function eqPlay(tor) {
  if (!NET.ok) { netNeed(); toast('Conectando con el servidor…'); return; }
  if (G && G.kind === 'online' && !G.over) { toast('Ya estás jugando una partida en línea.'); return; }
  if (!PROF) { openProf(() => eqHello().then(() => eqLoad())); return; }
  if (!netReady()) { netNeed(); toast('Conectando con el servidor… Vuelve a tocar Jugar en un momento.'); return; }
  const regs = tor.mis_equipos.filter(e => e.inscrito);
  const go2 = async e => {
    closeModals(true);
    const r = await eqRpc('jc_torneo_unirse', { p_torneo: tor.id, p_equipo: e.id });
    if (eqFail(r)) return;
    tor.mi_equipo = r.equipo;
    netSyncName();
    const fin = Date.parse(tor.fin) - EQ.skew;
    if (Date.now() > fin - 60000) { toast('El torneo está por terminar: ya no se empiezan partidas nuevas.'); return; }
    if (netSend({ t: 'seek', tc: tor.ritmo, variant: tor.variante, rated: true, torneo: tor.id, equipo: r.equipo })) {
      NET.invite = null;
      NET.seek = { variant: tor.variante, tc: tor.ritmo, rated: true, rating: myRating(tor.variante, tor.ritmo), since: Date.now(), torneo: tor.id };
      EQ.seekFin = fin;
      renderNetPanel(); eqPaint();
      say('Buscando rival de otro equipo.');
    } else toast('Sin conexión con el servidor de JaqueChess.');
  };
  if (tor.mi_equipo) go2({ id: tor.mi_equipo });
  else if (regs.length === 1) go2(regs[0]);
  else eqPick('¿Por qué equipo juegas?', regs, go2);
}
// Al acabar el torneo ya no se buscan partidas nuevas.
setInterval(() => { if (NET.seek?.torneo && EQ.seekFin && Date.now() > EQ.seekFin - 60000) { cancelSeek(); EQ.seekFin = 0; toast('El torneo terminó: ya no se empiezan partidas nuevas.'); if (ROUTE === 'equipos') eqPaint(); } }, 5000);
// Desde la tarjeta de fin de una partida del torneo.
function eqBackToTorneo(id, play) {
  closeEnd();
  EQ.autoPlay = play ? id : '';
  eqNav({ torneo: id });
}

// ───── Eventos
document.addEventListener('click', e => {
  const n = e.target.closest('[data-eqnav]');
  if (n && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    const [k, id] = (n.dataset.eqnav || '').split(':');
    eqNav(k ? { [k]: id } : {});
    return;
  }
  const rk = e.target.closest('[data-eqrank]');
  if (rk && !e.button && !e.metaKey && !e.ctrlKey) { e.preventDefault(); rankTeams = true; rankOnline = false; go('clasificacion'); }
}, true);
on('eqBody', 'click', e => {
  const b = e.target.closest('[data-eqa]');
  if (b) { audioInit(); eqAction(b.dataset.eqa, b); return; }
  const k = e.target.closest('[data-eqkey]');
  if (k) { EQ.key = k.dataset.eqkey; eqLoad(); }
});
on('mEq', 'click', async e => {
  const f = EQ.form;
  if (!f) return;
  const ti = e.target.closest('[data-eqtipo]'), pz = e.target.closest('[data-eqpz]'), co = e.target.closest('[data-eqcol]');
  if (ti) { f.tipo = ti.dataset.eqtipo; eqPreview(); return; }
  if (pz) { f.emblema = +pz.dataset.eqpz; eqPreview(); return; }
  if (co) { f.color = +co.dataset.eqcol; eqPreview(); return; }
  const w = e.target.closest('[data-eqwhen2]'), du = e.target.closest('[data-eqdur]'), tc = e.target.closest('[data-eqtc]'), pu = e.target.closest('[data-eqpub]');
  if (w) { f.cuando = w.dataset.eqwhen2; eqTorneoSync(); if (f.cuando === 'otra') $('eqTorDate').focus(); return; }
  if (du) { f.minutos = +du.dataset.eqdur; eqTorneoSync(); return; }
  if (tc) { f.ritmo = tc.dataset.eqtc; eqTorneoSync(); return; }
  if (pu) { f.publico = pu.dataset.eqpub === '1'; eqTorneoSync(); return; }
  const b = e.target.closest('[data-eqf]');
  if (!b || b.disabled) return;
  const a = b.dataset.eqf;
  if (a === 'ok') { b.disabled = true; closeModals(true); await f.fn(); return; }
  if (a === 'pick') { const t = f.teams.find(x => x.id === b.dataset.id); closeModals(true); if (t) f.fn(t); return; }
  if (a === 'guardarEquipo') return eqSaveTeam(b);
  if (a === 'crearTorneo') return eqSaveTorneo(b);
  if (a === 'pegar') return eqPasteGo();
  if (a === 'editar') { closeModals(true); eqTeamForm(f.t); return; }
  if (a === 'salir') {
    const t = f.t, last = t.total === 1, onlyCap = t.rol === 'capitan' && !t.miembros.some(m => m.rol === 'capitan' && m.id !== t.yo);
    eqConfirm('¿Salir de ' + t.nombre + '?', last ? 'Eres el único jugador: el equipo se cerrará.' : onlyCap ? 'Eres el único capitán: el jugador más antiguo pasará a ser capitán.' : 'Podrás volver con un enlace de invitación.', 'Salir del equipo', true, async () => {
      const r = await eqRpc('jc_equipo_salir', { p_equipo: t.id });
      if (eqFail(r)) return;
      toast('Saliste de ' + t.nombre + '.');
      eqNav({}, { replace: true });
    }, 'exit');
    return;
  }
  if (a === 'cerrar') {
    const t = f.t;
    eqConfirm('¿Cerrar ' + t.nombre + '?', 'El equipo desaparece de la clasificación y de los próximos torneos, y nadie podrá volver a unirse. No se puede deshacer.', 'Cerrar equipo', true, async () => {
      const r = await eqRpc('jc_equipo_admin', { p_equipo: t.id, p_accion: 'cerrar', p_jugador: null });
      if (eqFail(r)) return;
      toast('Cerraste ' + t.nombre + '.');
      eqNav({}, { replace: true });
    });
    return;
  }
  if (a === 'capitan' || a === 'miembro' || a === 'quitar') {
    const { t, m } = f;
    const run = async () => {
      const r = await eqRpc('jc_equipo_admin', { p_equipo: t.id, p_accion: a, p_jugador: m.id });
      if (eqFail(r)) return;
      closeModals(true);
      toast(a === 'capitan' ? m.name + ' ahora es capitán.' : a === 'miembro' ? m.name + ' ya no es capitán.' : m.name + ' ya no está en el equipo.');
      eqLoad();
    };
    if (a === 'quitar') eqConfirm('¿Quitar a ' + m.name + '?', 'Dejará de estar en ' + t.nombre + ' y en sus próximos torneos. Podrá volver solo con un enlace de invitación.', 'Quitar del equipo', true, run, 'close');
    else run();
  }
});
on('mEq', 'input', e => {
  if (e.target.id === 'eqName') { $('eqNameErr').hidden = true; e.target.removeAttribute('aria-invalid'); eqPreview(); }
  if (e.target.id === 'eqLema') { if ($('eqTeamErr')) $('eqTeamErr').hidden = true; eqPreview(); }
  if (e.target.id === 'eqPaste') { $('eqPasteErr').hidden = true; e.target.removeAttribute('aria-invalid'); }
});
on('mEq', 'change', e => { if (e.target.id === 'eqPais') eqPreview(); });
on('mEq', 'keydown', e => {
  if (e.key === 'Enter' && !e.isComposing && e.target.matches('input.inp')) { e.preventDefault(); $('mEqAct').querySelector('.btn.pri')?.click(); return; }
  // Flechas en los grupos de opciones (tipo, pieza, color, ritmo…).
  const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], g = e.target.closest('[role=radiogroup]');
  if (!step || !g) return;
  const items = [...g.querySelectorAll('[role=radio]')], i = items.indexOf(e.target.closest('[role=radio]'));
  if (i < 0) return;
  e.preventDefault();
  const next = items[(i + step + items.length) % items.length];
  next.click(); next.focus();
});

// ───── Clasificación: pestaña «Equipos»
function renderTeamRanks() {
  const el = $('rkEq'), key = el.dataset.key || 'standard:blitz', list = EQ.top[key];
  if (!list && el.dataset.asked !== key) {
    el.dataset.asked = key;
    supaRpc('jc_equipos_top', { p_clave: key }).then(r => { EQ.top[key] = Array.isArray(r) ? r : []; if (!Array.isArray(r)) delete el.dataset.asked; if (ROUTE === 'clasificacion' && rankTeams) renderRanked(); });
  }
  if (!EQ.mine && !EQ.mineAsked && PROF) {
    EQ.mineAsked = true;
    eqHello().then(() => eqRpc('jc_mis_equipos', { p_clave: key })).then(r => { if (r && r.equipos) { EQ.mine = r.equipos; if (ROUTE === 'clasificacion' && rankTeams) renderRanked(); } else EQ.mineAsked = false; });
  }
  const mine = EQ.mine || [];
  el.innerHTML = eqCats(key, 'rkeq') +
    '<div class="rkMe homeJournal eqRkMe">' + (mine[0] ? eqShield(mine[0], 'lg') : '<div class="eqTrio sm" aria-hidden="true">' + eqShield({ color: 2, emblema: 4 }, 'sm') + eqShield({ color: 0, emblema: 2 }) + eqShield({ color: 3, emblema: 3 }, 'sm') + '</div>') +
    '<div class="rankIntro">' + (mine[0] ? '<h2>' + esc(mine[0].nombre) + '</h2><p>' + (mine[0].elo ? 'Elo del equipo: ' + mine[0].elo + ' · ' + eqPlural(mine[0].total, 'jugador', 'jugadores') : 'Cuando sus jugadores jueguen partidas con Elo, tu equipo entrará en la clasificación.') + '</p>' :
      '<h2>Clasificación de equipos</h2><p>Crea el equipo de tu colegio, universidad o grupo de amigos y súbanlo juntos en la clasificación.</p>') + '</div>' +
    '<a class="btn pri" href="' + esc(eqUrl(mine[0] ? { equipo: mine[0].id } : {})) + '" data-eqnav="' + (mine[0] ? 'equipo:' + mine[0].id : '') + '">' + ic('users') + (mine[0] ? 'Ver mi equipo' : 'Crear o unirme a un equipo') + '</a></div>' +
    '<div class="rkHeading"><h2>Equipos · ' + esc(eqCatName(key)) + '</h2></div>' +
    (!list ? '<p class="empty" role="status">Cargando…</p>' : !list.length ? '<p class="empty" role="status">Todavía no hay equipos con partidas con Elo en este ritmo.</p>' : eqRankTable(list, key));
}
document.addEventListener('click', e => {
  const k = e.target.closest('[data-rkeq]');
  if (k) { $('rkEq').dataset.key = k.dataset.rkeq; renderRanked(); }
});
