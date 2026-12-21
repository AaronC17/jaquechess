{
const $ = id => document.getElementById(id);
function setText(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const VS = '︎';
const FIG = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' };
const PNAME = ['', 'peón', 'caballo', 'alfil', 'torre', 'dama', 'rey'];
const PVAL = [0, 1, 3, 3, 5, 9, 0];
const INIT = [0, 8, 2, 2, 2, 1, 1];
const LEVELS = {
  // Fuerza medida con partidas de prueba (ver «Calibración» en DESARROLLO.md): cada nivel juega cerca
  // del Elo que muestra (LV_ELO). «nodes» fija cuánto calcula, igual en un celular que en un computador.
  principiante: { name: 'Principiante', desc: 'Para aprender a mover las piezas. Deja pasar muchas capturas.', depth: 2, noise: 75, random: .35, bookPlies: 0, time: 1500 },
  facil: { name: 'Fácil', desc: 'Ve algunas capturas sencillas, pero suele dejar piezas sin defender.', depth: 2, noise: 75, random: .19, bookPlies: 2, time: 2000 },
  medio: { name: 'Medio', desc: 'Anticipa tu respuesta, aunque a veces pasa por alto una amenaza.', depth: 2, noise: 75, random: .07, bookPlies: 4, time: 2500 },
  dificil: { name: 'Difícil', desc: 'Calcula en profundidad. Un rival serio.', depth: 40, nodes: 4800, time: 6000 },
  maestro: { name: 'Maestro', desc: 'Juega como un experto: rara vez deja pasar una táctica.', depth: 40, nodes: 110000, time: 6000 }
};
const LKEYS = Object.keys(LEVELS);
const VARS = {
  standard: { name: 'Estándar', short: 'Estándar', pgn: 'Standard', desc: 'Las reglas de siempre.' },
  chess960: { name: 'Chess960', short: 'Chess960', pgn: 'Chess960', desc: 'Se sortea una de 960 posiciones iniciales. Para enrocar, mueve el rey sobre su torre.' },
  kingofthehill: { name: 'Rey de la colina', short: 'Colina', pgn: 'King of the Hill', desc: 'Gana con mate o lleva tu rey al centro (d4, e4, d5 o e5).' },
  threecheck: { name: 'Tres jaques', short: '3 jaques', pgn: 'Three-check', desc: 'Gana quien dé tres jaques o jaque mate.' },
  racingkings: { name: 'Carrera de reyes', short: 'Carrera', pgn: 'Racing Kings', desc: 'Lleva tu rey a la octava fila sin dar jaque. Si llegan antes las blancas, las negras tienen un turno para empatar.' },
  horde: { name: 'Horda', short: 'Horda', pgn: 'Horde', desc: 'Las blancas tienen 36 peones y ningún rey. Ganan con jaque mate; las negras ganan si capturan todas las piezas blancas.' },
  antichess: { name: 'Antiajedrez', short: 'Antiajedrez', pgn: 'Antichess', desc: 'Capturar es obligatorio y el rey es una pieza más. Gana quien se quede sin piezas o sin jugadas.' },
  atomic: { name: 'Atómico', short: 'Atómico', pgn: 'Atomic', desc: 'Cada captura explota: desaparecen la pieza que captura y las de alrededor, salvo los peones. Gana quien haga explotar al rey rival o dé jaque mate.' },
  crazyhouse: { name: 'Crazyhouse', short: 'Crazyhouse', pgn: 'Crazyhouse', desc: 'Lo que capturas pasa a tu reserva. En tu turno puedes colocar una de esas piezas en una casilla vacía en lugar de mover.' }
};
const VKEYS = Object.keys(VARS);
// Coach, move ratings, hints and Stockfish are for ordinary chess (and Chess960, same rules).
const fullAnalysis = g => !g || g.variant === 'standard' || g.variant === 'chess960';
const varHelp = v => VARS[v].name + ': ' + VARS[v].desc.charAt(0).toLowerCase() + VARS[v].desc.slice(1);
let DROP = 0;
const TCS = [
  { id: 'none', name: 'Sin reloj', base: 0, inc: 0 },
  { id: '1+0', name: '1+0', base: 60, inc: 0 }, { id: '2+1', name: '2+1', base: 120, inc: 1 },
  { id: '3+0', name: '3+0', base: 180, inc: 0 }, { id: '3+2', name: '3+2', base: 180, inc: 2 },
  { id: '5+0', name: '5+0', base: 300, inc: 0 }, { id: '5+3', name: '5+3', base: 300, inc: 3 },
  { id: '10+0', name: '10+0', base: 600, inc: 0 }, { id: '10+5', name: '10+5', base: 600, inc: 5 },
  { id: '15+10', name: '15+10', base: 900, inc: 10 },
  { id: '30+0', name: '30+0', base: 1800, inc: 0 }, { id: '30+20', name: '30+20', base: 1800, inc: 20 }
];
const TC_ALIAS = { '3': '3+0', '5': '5+0', '10': '10+0' };
const TCAT = { bala: 'Bala', blitz: 'Relámpago', rapida: 'Rápida', clasica: 'Clásica' };
const normTc = id => (TC_ALIAS[id] || id) && TCS.some(t => t.id === (TC_ALIAS[id] || id)) ? (TC_ALIAS[id] || id) : 'none';
// Same buckets as Lichess: estimated duration = base + 40 × increment.
const tcCat = t => { const d = t.base + 40 * t.inc; return d < 180 ? 'bala' : d < 480 ? 'blitz' : d < 1500 ? 'rapida' : 'clasica'; };
const CLS = {
  maestra: { label: 'Brillante', col: 'light-dark(#74458d,#8752c2)', desc: 'Un sacrificio que funciona o una defensa difícil que salva la posición.' },
  excelente: { label: 'Excelente', col: 'light-dark(#178a47,#22b35e)', desc: 'La mejor jugada del motor, una alternativa equivalente o un mate.' },
  muybueno: { label: 'Muy buena', col: 'light-dark(#0c8597,#13a3b9)', desc: 'Casi la mejor: pierdes muy poco.' },
  bueno: { label: 'Buena', col: 'light-dark(#45648e,#5677a4)', desc: 'Correcta, pero había una jugada más fuerte.' },
  impreciso: { label: 'Imprecisión', col: 'light-dark(#946c00,#d9a514)', desc: 'Pierdes parte de tu ventaja o dejas pasar algo mejor, sin llegar a ser un error.' },
  malo: { label: 'Error', col: '#af3933', desc: 'Pierde material, ventaja o la partida, aunque ya fueras ganando o perdiendo de mucho. Con dos signos (??) es un error grave.' },
  forzada: { label: 'Forzada', col: '#625c57', desc: 'Era la única jugada legal. No cuenta para la precisión.' }
};
const CORDER = Object.keys(CLS);
// Stockfish 19, profundidad 15. Clave: secuencia exacta desde la posición inicial.
const openingScores = { /*APERTURAS*/ };
function openingEval(key) {
  const row = openingScores[key];
  if (!row) return null;
  const [best, score, second, mate = 0] = row;
  return { best, score, second, mate, depth: 15, sf: true };
}
const THEMES = { madera: ['#efd8b1', '#a16a49', '#503224', '#ffe8bf', 'Nogal'], torneo: ['#e4e9cb', '#71845b', '#333e2a', '#e8eacb', 'Torneo'], marmol: ['#eee9e1', '#a29f99', '#3a3936', '#ecebe7', 'Mármol'], oceano: ['#dfe8f0', '#6b8dac', '#243646', '#dde9f3', 'Océano'], contraste: ['#f9dfa0', '#987249', '#211a13', '#fff2c5', 'Alto contraste'] };
const BOOK = {
  '': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  'e2e4': ['e7e5', 'c7c5', 'e7e6', 'c7c6'], 'd2d4': ['d7d5', 'g8f6'], 'c2c4': ['e7e5', 'g8f6', 'c7c5'], 'g1f3': ['d7d5', 'g8f6', 'c7c5'],
  'e2e4 e7e5': ['g1f3', 'b1c3', 'f1c4'], 'e2e4 e7e5 g1f3': ['b8c6'], 'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
  'e2e4 c7c5': ['g1f3', 'b1c3'], 'e2e4 c7c5 g1f3': ['d7d6', 'b8c6', 'e7e6'], 'e2e4 e7e6': ['d2d4'], 'e2e4 e7e6 d2d4': ['d7d5'],
  'e2e4 c7c6': ['d2d4'], 'e2e4 c7c6 d2d4': ['d7d5'], 'd2d4 d7d5': ['c2c4', 'g1f3'], 'd2d4 d7d5 c2c4': ['e7e6', 'c7c6'],
  'd2d4 g8f6': ['c2c4', 'g1f3'], 'd2d4 g8f6 c2c4': ['e7e6', 'g7g6'], 'c2c4 e7e5': ['b1c3'], 'c2c4 g8f6': ['b1c3', 'g1f3'],
  'g1f3 d7d5': ['d2d4', 'g2g3'], 'g1f3 g8f6': ['c2c4', 'd2d4']
};
const OPEN = [
  ['e2e4', 'Apertura de peón de rey'], ['d2d4', 'Apertura de peón de dama'], ['c2c4', 'Apertura inglesa'], ['g1f3', 'Apertura Réti'], ['f2f4', 'Apertura Bird'], ['b2b3', 'Apertura Larsen'], ['g2g3', 'Apertura húngara'],
  ['e2e4 e7e5', 'Juego abierto'], ['e2e4 c7c5', 'Defensa siciliana'], ['e2e4 e7e6', 'Defensa francesa'], ['e2e4 c7c6', 'Defensa Caro-Kann'], ['e2e4 d7d5', 'Defensa escandinava'], ['e2e4 g8f6', 'Defensa Alekhine'], ['e2e4 d7d6', 'Defensa Pirc'], ['e2e4 g7g6', 'Defensa moderna'], ['e2e4 b8c6', 'Defensa Nimzowitsch'],
  ['e2e4 e7e5 g1f3 d7d6', 'Defensa Philidor'], ['e2e4 e7e5 g1f3 b8c6 f1b5', 'Apertura española'], ['e2e4 e7e5 g1f3 b8c6 f1b5 a7a6', 'Apertura española con 3…a6'], ['e2e4 e7e5 g1f3 b8c6 f1b5 g8f6', 'Española, defensa berlinesa'],
  ['e2e4 e7e5 g1f3 b8c6 f1c4', 'Apertura italiana'], ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5', 'Giuoco Piano'], ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4', 'Gambito Evans'], ['e2e4 e7e5 g1f3 b8c6 f1c4 g8f6', 'Defensa de los dos caballos'],
  ['e2e4 e7e5 g1f3 b8c6 d2d4', 'Apertura escocesa'], ['e2e4 e7e5 g1f3 b8c6 b1c3 g8f6', 'Apertura de los cuatro caballos'], ['e2e4 e7e5 g1f3 g8f6', 'Defensa Petrov'], ['e2e4 e7e5 g1f3 f7f5', 'Gambito letón'],
  ['e2e4 e7e5 f2f4', 'Gambito de rey'], ['e2e4 e7e5 b1c3', 'Apertura vienesa'], ['e2e4 e7e5 f1c4', 'Apertura de alfil'], ['e2e4 e7e5 d2d4 e5d4', 'Gambito del centro'], ['e2e4 e7e5 d1h5', 'Ataque Parham'],
  ['e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6', 'Siciliana Najdorf'], ['e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6', 'Siciliana dragón'], ['e2e4 c7c5 b1c3', 'Siciliana cerrada'], ['e2e4 c7c5 c2c3', 'Siciliana Alapin'],
  ['e2e4 e7e6 d2d4 d7d5 e4e5', 'Francesa, variante del avance'], ['e2e4 e7e6 d2d4 d7d5 b1c3 f8b4', 'Francesa Winawer'], ['e2e4 c7c6 d2d4 d7d5 e4e5', 'Caro-Kann, variante del avance'],
  ['d2d4 d7d5', 'Juego de peón de dama'], ['d2d4 d7d5 c2c4', 'Gambito de dama'], ['d2d4 d7d5 c2c4 d5c4', 'Gambito de dama aceptado'], ['d2d4 d7d5 c2c4 e7e6', 'Gambito de dama rehusado'], ['d2d4 d7d5 c2c4 c7c6', 'Defensa eslava'], ['d2d4 d7d5 c2c4 b8c6', 'Defensa Chigorin'],
  ['d2d4 d7d5 c1f4', 'Sistema Londres'], ['d2d4 g8f6 c1f4', 'Sistema Londres'], ['d2d4 d7d5 g1f3 g8f6 c1f4', 'Sistema Londres'],
  ['d2d4 g8f6', 'Defensa india'], ['d2d4 g8f6 c2c4 e7e6 b1c3 f8b4', 'Defensa Nimzo-india'], ['d2d4 g8f6 c2c4 e7e6 g1f3 b7b6', 'Defensa india de dama'], ['d2d4 g8f6 c2c4 g7g6', 'Defensa india de rey'], ['d2d4 g8f6 c2c4 g7g6 b1c3 d7d5', 'Defensa Grünfeld'], ['d2d4 g8f6 c2c4 c7c5', 'Defensa Benoni'], ['d2d4 g8f6 c2c4 c7c5 d4d5 b7b5', 'Gambito Benko'], ['d2d4 f7f5', 'Defensa holandesa'],
  ['c2c4 e7e5', 'Inglesa, siciliana invertida'], ['g1f3 d7d5 g2g3', 'Ataque indio de rey']
];
// Nombre de una apertura guardada en el historial con la página en el otro idioma (build.py rellena la tabla).
const OPEN_ALT = { /*APERTURAS_OTRO_IDIOMA*/ };
const opName = s => OPEN_ALT[s] || s;
const PUZ = [
  { id: 'p1', n: 1, fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', title: 'Mate del pasillo', tip: 'El rey negro está encerrado por sus propios peones. Mira la fila de atrás.' },
  { id: 'p2', n: 1, fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1', title: 'La dama al fondo', tip: 'La misma idea que el mate del pasillo, ahora con la dama.' },
  { id: 'p6', n: 1, fen: '4k3/Q7/4K3/8/8/8/8/8 w - - 0 1', title: 'El beso de la dama', tip: 'Tu rey puede proteger a la dama si ella se pone junto al rey rival.' },
  { id: 'p7', n: 1, fen: 'k7/2R5/8/8/8/8/8/K6R w - - 0 1', title: 'La escalera', tip: 'Una torre ya le corta el paso al rey. La otra da el golpe final.' },
  { id: 'p3', n: 1, fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', title: 'Mate del pastor', tip: 'La casilla f7 solo la defiende el rey negro, y tu alfil apunta hacia ella.' },
  { id: 'p4', n: 1, fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', title: 'Mate del tonto', tip: 'Juegas con negras. Las blancas abrieron la diagonal que lleva a su rey.' },
  { id: 'p10', n: 1, fen: '6k1/5p1p/6pB/8/8/2Q5/8/6K1 w - - 0 1', title: 'Ataque al enroque', tip: 'Tu alfil de h6 controla casillas pegadas al rey negro.' },
  { id: 'p11', n: 1, fen: '5rk1/5p1p/5PpQ/8/8/8/8/6K1 w - - 0 1', title: 'Dama y peón', tip: 'Tu peón de f6 puede proteger a la dama justo al lado del rey.' },
  { id: 'p5', n: 1, fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', title: 'Mate de la coz', tip: 'El rey negro está rodeado por sus propias piezas, y el jaque de un caballo no se puede tapar.' },
  { id: 'p8', n: 1, fen: '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1', title: 'Mate árabe', tip: 'El caballo protege una casilla clave junto al rey.' },
  { id: 'p9', n: 1, fen: '5r2/4Nppk/8/8/8/8/8/1K1R4 w - - 0 1', title: 'Mate de Anastasia', tip: 'El caballo de e7 le quita dos casillas de escape al rey.' },
  { id: 'm1', n: 2, fen: '6k1/8/8/8/8/8/R7/1R4K1 w - - 0 1', title: 'Escalera en dos', tip: 'Primero quítale una fila al rey. En la siguiente jugada, mate.' },
  { id: 'm2', n: 2, fen: '7k/8/5K2/8/8/8/8/R7 w - - 0 1', title: 'La oposición', tip: 'Antes de dar jaque, acerca tu rey para quitarle casillas al rey negro.' },
  { id: 'm8', n: 2, fen: 'k7/8/2K5/8/8/8/8/7Q w - - 0 1', title: 'Jaque descubierto', tip: 'Si mueves tu rey, la dama da jaque por la gran diagonal.' },
  { id: 'm7', n: 2, fen: '3rr1k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1', title: 'Sacrificio en la última fila', tip: 'Entrega la dama para que tu torre llegue a la fila de atrás.' },
  { id: 'm3', n: 2, fen: '5r1k/6pp/7N/3Q4/8/8/8/6K1 w - - 0 1', title: 'Mate de la coz con sacrificio', tip: 'Una oferta imposible de rechazar: la dama se sacrifica y el caballo remata.' }
];
const PIECES = [
  { t: 6, name: 'Rey', val: '', txt: 'Se mueve una casilla en cualquier dirección, sin ponerse en jaque.' },
  { t: 5, name: 'Dama', val: '9 puntos', txt: 'Recorre filas, columnas y diagonales. No puede saltar otras piezas.' },
  { t: 4, name: 'Torre', val: '5 puntos', txt: 'Avanza por una fila o columna tantas casillas libres como quiera.' },
  { t: 3, name: 'Alfil', val: '3 puntos', txt: 'Recorre las diagonales. Siempre pisa casillas del mismo color.' },
  { t: 2, name: 'Caballo', val: '3 puntos', txt: 'Salta en L: dos casillas en una dirección y una hacia un lado.' },
  { t: 1, name: 'Peón', val: '1 punto', txt: 'Avanza una casilla, o dos al empezar. Captura en diagonal.' }
];
const LB = {
  play: { opp: 'la computadora', de: 'de la computadora', meCard: 'Tú', oppCard: 'Computadora' },
  import: { opp: 'tu rival', de: 'de tu rival', meCard: 'Tú', oppCard: 'Rival' },
  puzzle: { opp: 'el rival', de: 'del rival', meCard: 'Tú', oppCard: 'Rival' },
  online: { opp: 'tu rival', de: 'de tu rival', meCard: 'Tú', oppCard: 'Rival' }
};
const RIVALS = [
  { id: 'coco', name: 'Coco', country: 'Guatemala', elo: 450, style: 'Está aprendiendo a proteger sus piezas.' },
  { id: 'lupita', name: 'Lupita', country: 'México', elo: 600, style: 'Saca la dama muy pronto.' },
  { id: 'andres', name: 'Andrés', country: 'Colombia', elo: 750, style: 'Le encanta atacar al rey.' },
  { id: 'sofia', name: 'Sofía', country: 'Argentina', elo: 900, style: 'Juega rápido y con confianza.' },
  { id: 'mateo', name: 'Mateo', country: 'Perú', elo: 1000, style: 'Prefiere las posiciones tranquilas.' },
  { id: 'valentina', name: 'Valentina', country: 'Chile', elo: 1100, style: 'Nunca rechaza un cambio de piezas.' },
  { id: 'diego', name: 'Diego', country: 'España', elo: 1200, style: 'Fan de la apertura española.' },
  { id: 'camila', name: 'Camila', country: 'Uruguay', elo: 1300, style: 'Busca el contragolpe al defender.' },
  { id: 'javier', name: 'Javier', country: 'Costa Rica', elo: 1400, style: 'Siempre busca la iniciativa.' },
  { id: 'isabela', name: 'Isabela', country: 'Brasil', elo: 1500, style: 'Sacrifica peones sin miedo.' },
  { id: 'hugo', name: 'Hugo', country: 'Francia', elo: 1600, style: 'Paciente en los finales.' },
  { id: 'elena', name: 'Elena', country: 'Italia', elo: 1700, style: 'Táctica afilada.' },
  { id: 'tomas', name: 'Tomás', country: 'Ecuador', elo: 1800, style: 'Calcula variantes largas.' },
  { id: 'nadia', name: 'Nadia', country: 'Marruecos', elo: 1900, style: 'Domina las estructuras de peones.' },
  { id: 'viktor', name: 'Viktor', country: 'Ucrania', elo: 2000, style: 'Acumula pequeñas ventajas de posición.' },
  { id: 'mei', name: 'Mei', country: 'China', elo: 2100, style: 'Rápida y precisa.' },
  { id: 'arjun', name: 'Arjun', country: 'India', elo: 2200, style: 'Prefiere aperturas poco comunes.' },
  { id: 'ingrid', name: 'Ingrid', country: 'Noruega', elo: 2300, style: 'Convierte pequeñas ventajas en victorias.' }
];
const TIERS = [[0, 'Novato'], [800, 'Aficionado'], [1200, 'Jugador de club'], [1600, 'Experto'], [2000, 'Maestro']];
const tierOf = e => { let t = TIERS[0][1]; for (const [m, n] of TIERS) if (e >= m) t = n; return t; };
// ISO 3166-1 alpha-2 y XK (código de uso habitual en CLDR para Kosovo).
const COUNTRY_CODES = new Set(`
  AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ
  BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ
  DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
  GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
  HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
  KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
  MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
  NA NC NE NF NG NI NL NO NP NR NU NZ OM
  PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW
  SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
  TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ
  VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW
`.trim().split(/\s+/));
const foldSearch = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const countryKey = s => foldSearch(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
let countryData;
const regionNames = {};
function regions(lang) {
  return regionNames[lang] ||= new Intl.DisplayNames(lang, { type: 'region' });
}
function countries() {
  if (countryData) return countryData;
  const lang = document.documentElement.lang;
  const es = regions('es'), en = regions('en');
  const aliases = { US: ['EEUU', 'EE. UU.', 'USA'], GB: ['UK', 'Great Britain', 'Gran Bretaña'], AE: ['UAE', 'EAU'], NL: ['Holanda', 'Holland'], CZ: ['República Checa', 'Czech Republic'], TR: ['Turkey', 'Turquía'] };
  const names = new Map(), codes = new Map();
  for (const code of COUNTRY_CODES) {
    const spanish = es.of(code), english = en.of(code);
    const terms = [spanish, english, ...(aliases[code] || [])].map(countryKey);
    for (const term of terms) names.set(term, code);
    codes.set(code, { code, label: lang === 'en' ? english : spanish, spanish, terms });
  }
  const collator = new Intl.Collator(lang);
  const ordered = [...codes.values()].sort((a, b) => collator.compare(a.label, b.label));
  return (countryData = { codes, names, ordered });
}
function countryCode(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const key = value.trim().toUpperCase();
  if (COUNTRY_CODES.has(key)) return key;
  if (key === 'ZZ' || key === 'OTRO PAÍS' || key === 'OTHER COUNTRY') return 'ZZ';
  return countries().names.get(countryKey(value)) || '';
}
function countryName(value) {
  const code = countryCode(value);
  return code === 'ZZ' ? 'Otro país' : code ? regions(document.documentElement.lang).of(code) : value || '';
}
// El protocolo de la partida sigue enviando nombres, también para clientes antiguos.
function countryForNetwork(value) {
  return value === 'ZZ' ? 'Otro país' : value ? countries().codes.get(value)?.spanish || '' : '';
}
const AVC = ['#774426', '#a34931', '#424154', '#405d9a', '#854167', '#986120'];
const AVN = ['Nogal', 'Terracota', 'Pizarra', 'Zafiro', 'Ciruela', 'Ámbar'];
const PLACE_ELO = 1100;
const PLACEMENT_MOVES = 8;
// Rival virtual con Elo e: la configuración sale de partidas de prueba contra Stockfish (UCI_Elo, desde
// 1320) y, por debajo, de partidas entre los propios rivales. Hasta 1400 juega con poca profundidad y
// una parte de jugadas al azar (los descuidos); desde 1700 calcula un número fijo de posiciones, que se
// duplica cada 100 puntos.
const WEAK = [[450, .37], [600, .31], [750, .25], [900, .19], [1000, .15], [1100, .12], [1200, .08], [1300, .05], [1400, .02]];
function engineFor(e) {
  if (e >= 1700) return { depth: 40, nodes: Math.round(3400 * Math.pow(2, (e - 1700) / 100)), time: 6000 };
  if (e >= 1600) return { depth: 3, noise: 25, time: 2500 };
  if (e >= 1500) return { depth: 2, noise: 50, time: 2500 };
  let r = WEAK[0][1];
  for (let i = 1; i < WEAK.length; i++) if (e <= WEAK[i][0]) { const [e0, r0] = WEAK[i - 1], [e1, r1] = WEAK[i]; r = r0 + (r1 - r0) * Math.max(0, e - e0) / (e1 - e0); break; } else r = WEAK[i][1];
  return { depth: 2, noise: 75, random: Math.round(r * 1000) / 1000, bookPlies: 4, time: 2500 };
}
// «Nivel de juego ≈» de una partida (análisis y tarjeta final): estimación orientativa a partir de la
// precisión y el resultado. No cambia el Elo, que solo mueve glickoStep().
function estimateElo(acc, res, n) {
  const P = [[0, 400], [40, 450], [55, 700], [65, 900], [75, 1200], [82, 1450], [88, 1700], [93, 2000], [97, 2300], [100, 2400]];
  let e = 600;
  if (acc != null) for (let i = 1; i < P.length; i++) if (acc <= P[i][0]) { const [a0, e0] = P[i - 1], [a1, e1] = P[i]; e = e0 + (e1 - e0) * (acc - a0) / (a1 - a0); break; }
  e += res === 'w' ? 120 : res === 'd' ? 40 : -60;
  if (n < 8 && res === 'l') e = Math.min(e, 700);
  return Math.max(400, Math.min(2400, Math.round(e / 10) * 10));
}
const nearestLevel = e => (e < 700 ? 'principiante' : e < 1000 ? 'facil' : e < 1500 ? 'medio' : e < 2050 ? 'dificil' : 'maestro');
// Elo contra la computadora (Glicko, como chess.com): empiezas en el nivel que eliges y cada partida
// mueve tu Elo según el Elo del rival y el resultado, no según la precisión. La incertidumbre (rd)
// empieza alta, así las primeras partidas ajustan más en los dos sentidos, y baja con cada partida.
// Con rd ≥ RD_PROV el Elo es provisional y se muestra con «?».
const START_LEVELS = [[400, 'Nuevo', 'Estoy aprendiendo a jugar'], [800, 'Principiante', 'Sé mover las piezas y juego a veces'], [1200, 'Intermedio', 'Juego seguido y conozco algunas aperturas'], [1600, 'Avanzado', 'Juego en un club o en torneos']];
const RD0 = 200, RD_MIN = 60, RIVAL_RD = 60, RD_PROV = 110;
function glickoStep(r, rd, opp, score, oppRd = RIVAL_RD) {
  const q = Math.LN10 / 400, g = 1 / Math.sqrt(1 + 3 * q * q * oppRd * oppRd / (Math.PI * Math.PI));
  const ex = 1 / (1 + Math.pow(10, -g * (r - opp) / 400)), d2 = 1 / (q * q * g * g * ex * (1 - ex));
  const den = 1 / (rd * rd) + 1 / d2;
  return { elo: Math.max(100, Math.round(r + q / den * g * (score - ex))), rd: Math.max(RD_MIN, Math.sqrt(1 / den)) };
}
const provisional = rt => rt.rd >= RD_PROV;
const eloTx = rt => rt.elo + (provisional(rt) ? '?' : '');
function startLevel(e) {
  if (RT || !START_LEVELS.some(l => l[0] === e)) return;
  RT = { elo: e, rd: RD0, games: 0, w: 0, d: 0, l: 0, peak: e, hist: [{ t: Date.now(), e }] };
  saveRT();
  toast('Empiezas con ' + e + ' de Elo. Se ajustará en tus primeras partidas.');
}
const ic = (n, f) => '<svg class="i' + (f ? ' f' : '') + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>';
const initials = n => String(n).split(/\s+/).map(w => w.charAt(0)).join('').slice(0, 2).toUpperCase();
const SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.2 7.3 7.3 2.2-7.3 2.2L12 21.5l-2.2-7.3L2.5 12l7.3-2.2z"/></svg>';
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = () => !S.anim || motionQuery.matches;
const load = k => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
const fig = s => String(s || '').replace(/[KQRBN]/g, c => FIG[c] + VS);
const winPct = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const accOf = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
const nameSq = n => (8 - (n.charCodeAt(1) - 48)) * 16 + (n.charCodeAt(0) - 97);

function normStats(o) {
  const s = { played: 0, w: 0, d: 0, l: 0, streak: 0, best: 0, maestras: 0, hints: 0, fixes: 0, lv: {} };
  if (o && typeof o === 'object') for (const k in s) if (k !== 'lv' && typeof o[k] === 'number') s[k] = o[k];
  for (const k of LKEYS) { const v = o && o.lv && o.lv[k]; s.lv[k] = { w: (v && +v.w) || 0, d: (v && +v.d) || 0, l: (v && +v.l) || 0 }; }
  return s;
}
const S = Object.assign({ theme: 'madera', appearance: 'dark', sound: true, volume: 75, anim: true, coords: true, bar: true, live: true, learn: true, level: 'facil', color: 'w', tc: 'none', imp: 'w' }, load('ajz-set') || {});
S.volume = Number.isFinite(S.volume) ? Math.max(0, Math.min(100, S.volume)) : 75;
if (!LEVELS[S.level]) S.level = 'facil';
if (!['w', 'r', 'b'].includes(S.color)) S.color = 'w';
S.tc = normTc(S.tc);
// Las variantes se eligen para una sola partida; las guardadas llevan sus propias reglas.
S.variant = 'standard';
let ST = normStats(load('ajz-stats'));
let H = Array.isArray(load('ajz-hist')) ? load('ajz-hist').filter(h => h && typeof h.ucis === 'string' && h.id) : [];
const savedPuzzles = load('ajz-pz');
let PZ = new Set(Array.isArray(savedPuzzles) ? savedPuzzles.filter(id => PUZ.some(p => p.id === id)) : []);
let puzzleFilter = 'all';
let savedSession = null;
let PROF = normProf(load('ajz-prof'));
let RT = normRT(load('ajz-rt'));
let VSR = null, VSTC = '10+0';
function profilePhoto(value) {
  return typeof value === 'string' && value.length <= 32768 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(value) ? value : '';
}
function normProf(p) {
  if (!p || typeof p.alias !== 'string' || !p.alias.trim()) return null;
  return { alias: p.alias.trim().slice(0, 20), country: countryCode(p.country), av: p.av >= 1 && p.av <= 6 ? p.av | 0 : 0, col: p.col >= 0 && p.col < AVC.length ? p.col | 0 : 0, photo: profilePhoto(p.photo), created: +p.created || Date.now() };
}
function normRT(o) {
  if (!o || typeof o.elo !== 'number' || !isFinite(o.elo)) return null;
  const e = Math.round(o.elo);
  const games = +o.games || 0, rd = +o.rd;
  return { elo: e, rd: isFinite(rd) && rd > 0 ? Math.min(350, Math.max(RD_MIN, rd)) : games < 10 ? RD0 : 100, games, w: +o.w || 0, d: +o.d || 0, l: +o.l || 0, peak: Math.max(+o.peak || 0, e), hist: Array.isArray(o.hist) ? o.hist.filter(h => h && typeof h.e === 'number').slice(-60) : [] };
}
const E = createEngine();
let G = null, GEN = 0, THINKING = false, SEL = -1, DRAG = null, PROMO = null, ARROWS = [], HINTSQ = -1, WANT_HINT = -1, NOTE = '', NOTEK = -1, LEGAL = [], PZBUSY = false;
let SAMPLE = null, DL = null, DBC = null, ASK = null, AIK = -2, NOWORKER = !!window.__noWorker, AC = null;
const TIPSEEN = new Set();

const WSRC = 'const createEngine=' + createEngine.toString() + ';\nconst engineHandle=' + engineHandle.toString() + ';\nconst E=createEngine();\nself.onmessage=function(e){const q=e.data;try{self.postMessage({id:q.id,ok:true,res:engineHandle(E,q)});}catch(err){self.postMessage({id:q.id,ok:false,err:String((err&&err.message)||err)});}};';
function makeRunner() {
  let w = null, seq = 0;
  const pend = new Map();
  // Si el navegador bloquea los Workers, recorrer el mismo árbol en tandas
  // breves. Cada cola tiene su propio tablero: una pista no altera al rival.
  let local, run, queue = Promise.resolve();
  function runLocal(q) {
    const game = G;
    const job = queue.then(async () => {
      await new Promise(resolve => setTimeout(resolve, moveRemaining()));
      if (game !== G) throw new Error('cancelled');
      if (!local) { local = createEngine(); run = local.steps(); }
      const search = run(local, q);
      for (;;) {
        if (game !== G || (q.type === 'move' && G.over)) {
          local = run = null;
          throw new Error('cancelled');
        }
        const end = performance.now() + 6;
        do {
          const step = search.next();
          if (step.done) return step.value;
        } while (performance.now() < end);
        if (window.scheduler?.yield) await window.scheduler.yield();
        else await new Promise(resolve => setTimeout(resolve, 0));
      }
    });
    queue = job.catch(() => { local = run = null; });
    return job;
  }
  function startWorker() {
    const url = URL.createObjectURL(new Blob([WSRC], { type: 'text/javascript' }));
    try {
      w = new Worker(url);
      w.onmessage = e => { const d = e.data, p = pend.get(d.id); if (!p) return; pend.delete(d.id); if (d.ok) p.res(d.res); else p.rej(new Error(d.err)); };
      w.onerror = ev => { ev.preventDefault(); const list = [...pend.values()]; pend.clear(); w.terminate(); w = null; NOWORKER = true; list.forEach(p => runLocal(p.q).then(p.res, p.rej)); };
    } catch (e) { NOWORKER = true; }
    finally { URL.revokeObjectURL(url); }
  }
  return { call(q) {
    if (!w && !NOWORKER) startWorker();
    if (!w) return runLocal(q);
    return new Promise((res, rej) => { q.id = ++seq; pend.set(q.id, { res, rej, q }); try { w.postMessage(q); } catch (err) { pend.delete(q.id); runLocal(q).then(res, rej); } });
  } };
}
const play = makeRunner(), ana = makeRunner();

function newG(o) {
  return { id: o.id || ('g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), kind: LB[o.kind] ? o.kind : 'play', mode: o.mode || 'play', variant: VARS[o.variant] ? o.variant : 'standard', fen0: o.fen0 || E.startFen(VARS[o.variant] ? o.variant : 'standard'), me: o.me === -1 ? -1 : 1, level: LEVELS[o.level] ? o.level : S.level, tc: normTc(o.tc), title: o.title || '', date: o.date || Date.now(), ucis: [], sans: [], moves: [], meta: [], snaps: [], an: [], cls: [], over: o.over || null, view: 0, flip: o.flip != null ? !!o.flip : o.me === -1, clock: null, recorded: !!o.recorded, accDone: !!o.accDone, hints: o.hints || 0, full0: 1, puz: o.puz || null, comp: o.comp || null, eng: o.eng || null, online: o.online || null };
}
const lb = () => {
  const base = LB[G.kind] || LB.play, R = G.comp && G.comp.rival;
  if (G.study) return { meCard: 'Blancas', oppCard: 'Negras', opp: 'las negras', de: 'de las negras' };
  if (G.kind === 'online' && G.online) { const n = G.online.opp.name; return { opp: n, de: 'de ' + n, meCard: G.online.mine.name || 'Tú', oppCard: n }; }
  if (G.mode === 'review' && G.title && G.kind === 'play') return { opp: G.title, de: 'de ' + G.title, meCard: PROF?.alias || 'Tú', oppCard: G.title };
  if (G.kind !== 'play') return base;
  const meCard = PROF ? PROF.alias : 'Tú';
  return R ? { opp: R.name, de: 'de ' + R.name, meCard, oppCard: R.name } : Object.assign({}, base, { meCard });
};
const idle = () => G?.mode === 'idle';
const unfinishedLocal = s => s?.kind === 'play' && s.mode === 'play' && !s.over;
const parkedGame = () => unfinishedLocal(savedSession) ? savedSession : null;
const live = () => G.view === G.ucis.length;
function snap() { return { b: E.boardCopy(), chk: E.inCheck(), k: E.king(), t: E.turn(), pk: E.pocket(), ck: E.checks() }; }
function findUci(u) { const lm = E.legal(); for (let i = 0; i < lm.length; i++) if (E.uci(lm[i]) === u) return lm[i]; return 0; }
function moveMeta(engine, m) {
  const from = m & 127, to = (m >> 7) & 127;
  const drop = (m >> 17) === 4, cap = (m >> 17) < 3 && (!!engine.piece(to) || (m >> 17) === 2);
  // ct: tipo de la pieza capturada (1 al paso), para saber cuánto material recupera la jugada.
  return { cap, ct: cap ? ((m >> 17) === 2 ? 1 : Math.abs(engine.piece(to))) : 0, chk: engine.inCheck(), esc: !drop && engine.attackedBy(from, -engine.turn()), pc: drop ? from : Math.abs(engine.piece(from)), drop };
}
function pushMove(m) {
  G.meta.push(moveMeta(E, m));
  G.sans.push(E.san(m)); G.ucis.push(E.uci(m)); G.moves.push(m);
  E.make(m);
  G.snaps.push(snap());
}
function popMove() {
  E.unmake(); G.ucis.pop(); G.sans.pop(); G.moves.pop(); G.meta.pop(); G.snaps.pop();
  G.an.length = Math.min(G.an.length, G.ucis.length + 1);
  G.cls.length = Math.min(G.cls.length, G.ucis.length);
  if (G.facts) G.facts.length = Math.min(G.facts.length, G.ucis.length);
}
function setup(g, ucis) {
  if (G && G !== g && g.mode === 'play' && g.kind === 'play') leaveCheck();
  ASK?.abort(); ASK = null;
  $('aiGame').hidden = true;
  // Un ejercicio, una revisión o una partida en línea pueden ocupar el tablero
  // sin sustituir la partida local que se ofrece al volver a Inicio.
  if (g.mode === 'play' && g.kind === 'play') {
    cancelSeek();
    savedSession = null;
  } else if (unfinishedLocal(G)) {
    savedSession = serialize();
    saveGame();
  }
  clearResign();
  resetDrag(); stopMotion(); stopSounds();
  if (!g.puz?.retry) PRACTICE = null;
  if (LAY === 'phone') $('coach').classList.add('compact');
  GEN++; G = g; THINKING = false; SEL = -1; ARROWS = []; HINTSQ = -1; WANT_HINT = -1; NOTE = ''; AIK = -2; PZBUSY = false;
  hidePromo();
  E.load(G.fen0, G.variant);
  DROP = 0;
  G.full0 = parseInt(G.fen0.trim().split(/\s+/).at(-1), 10) || 1;
  G.snaps = [snap()];
  for (const u of ucis) { const m = findUci(u); if (!m) break; pushMove(m); }
  G.view = G.ucis.length;
  LEGAL = E.legal();
}
function restore(o) {
  setup(newG(o), Array.isArray(o.ucis) ? o.ucis : []);
  if (Array.isArray(o.an)) G.an = o.an.slice(0, G.ucis.length + 1).map(a => (a && typeof a === 'object' ? a : undefined));
  if (G.tc !== 'none' && o.clock && typeof o.clock.w === 'number') G.clock = { w: o.clock.w, b: o.clock.b, inc: o.clock.inc || 0, t0: performance.now() };
  else if (G.tc !== 'none' && G.mode === 'play') initClock();
  if (G.mode === 'play' && !G.over) { const st = E.status(); if (st.over) G.over = { reason: st.reason, winner: st.winner || 0 }; }
  if (G.mode === 'play' && !G.over) {
    const recorded = H.find(h => h.id === G.id);
    if (recorded) {
      G.over = { reason: recorded.reason, winner: recorded.res === '1-0' ? 1 : recorded.res === '0-1' ? -1 : 0 };
      G.recorded = true;
      G.accDone = recorded.acc != null;
    }
  }
  if (G.mode === 'puzzle' && G.puz) {
    G.puz = Object.assign({ tries: 0, solved: false, left: G.puz.n }, G.puz);
    if (!G.puz.solved && G.ucis.length && E.turn() !== G.me) {
      popMove();
      G.puz.left = Math.max(1, G.puz.n - Math.floor(G.ucis.length / 2));
      G.view = G.ucis.length;
      LEGAL = E.legal();
    }
  }
  if (typeof o.view === 'number') G.view = Math.max(0, Math.min(G.ucis.length, o.view));
}
function serialize() {
  return { v: 3, id: G.id, kind: G.kind, mode: G.mode, variant: G.variant, fen0: G.fen0, me: G.me, level: G.level, tc: G.tc, title: G.title, date: G.date, ucis: G.ucis.slice(), over: G.over, flip: G.flip, recorded: G.recorded, accDone: G.accDone, hints: G.hints, view: G.view, puz: G.puz, comp: G.comp, eng: G.eng, clock: G.clock ? { w: Math.round(G.clock.w), b: Math.round(G.clock.b), inc: G.clock.inc } : null, an: G.an.map(a => a || null) };
}

function loadImportPosition(replay, fen, variant) {
  const fields = fen.trim().split(/\s+/);
  if (fields.length === 4) fields.push('0', '1');
  const [board, side, castle, ep, half, full] = fields;
  const rows = board.split('/');
  const rights = variant === 'chess960' ? /^(?:-|[KQkqA-Ha-h]{1,4})$/ : /^(?:-|K?Q?k?q?)$/;
  if (fields.length !== 6 || rows.length !== 8 || !/^[wb]$/.test(side) || !rights.test(castle) || !/^(?:-|[a-h][36])$/.test(ep) || !/^\d{1,4}$/.test(half) || !/^[1-9]\d{0,6}$/.test(full)) throw new Error('FEN');
  if (!rows.every(row => /^[1-8prnbqkPRNBQK]+$/.test(row) && !/\d\d/.test(row) && row.replace(/[1-8]/g, n => ' '.repeat(+n)).length === 8)) throw new Error('FEN');
  if ((board.match(/K/g) || []).length !== 1 || (board.match(/k/g) || []).length !== 1 || /[pP]/.test(rows[0] + rows[7])) throw new Error('FEN');
  replay.load(fields.join(' '), variant);
  // El motor descarta los derechos sin rey o sin torre. En Chess960 puede
  // normalizar la letra de la columna a K/Q, pero no debe perder un derecho.
  const actual = replay.fen().split(' ')[2];
  if (actual.replace('-', '').length !== castle.replace('-', '').length) throw new Error('FEN');
  if (ep !== '-') {
    const to = nameSq(ep), turn = replay.turn();
    if (ep[1] !== (turn > 0 ? '6' : '3') || replay.piece(to) || replay.piece(to + 16 * turn) !== -turn || replay.piece(to - 16 * turn) || +half !== 0) throw new Error('FEN');
  }
  const king = replay.boardCopy().indexOf(-6 * replay.turn());
  if (replay.attackedBy(king, replay.turn())) throw new Error('FEN');
}
function parsePGN(txt) {
  let source = String(txt || '').trim();
  // Una posición sola (el FEN que copian otras webs) vale como un PGN con su etiqueta [FEN "…"];
  // antes daba «No reconocí la jugada 1».
  if (/^[1-8pnbrqk]+(?:\/[1-8pnbrqk]+){7}\s+[wb](?:\s|$)/i.test(source) && !source.includes('"')) source = '[FEN "' + source.replace(/\s+/g, ' ') + '"]';
  if (source.length > 512 * 1024) return { ok: false, err: 'Pega el PGN de una sola partida, de hasta 512 KB.' };
  const headers = new Map(), toks = [];
  const endToken = /^(1-0|0-1|1\/2-1\/2|½-½|\*)$/;
  const parts = source.matchAll(/\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\s*\]|\{[^}]*\}|;[^\r\n]*|^\s*%[^\r\n]*|[()]|\$\d+|[^\s()[\]{};$]+|[()[\]{};$]/gm);
  let depth = 0, result = '', ended = false;
  for (const [part] of parts) {
    if (/^[{;%\s$]/.test(part)) continue;
    if (part === '(') { depth++; continue; }
    if (part === ')') { if (!depth) return { ok: false, err: 'Hay una variante sin abrir en el PGN.' }; depth--; continue; }
    if (depth) continue;
    if (ended) return { ok: false, err: 'El archivo contiene más de una partida. Importa un PGN de una sola partida.' };
    if (part.startsWith('[')) {
      const tag = part.match(/^\[(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]$/);
      if (!tag) return { ok: false, err: 'Hay una etiqueta de PGN incompleta.' };
      const name = tag[1].toLowerCase();
      if (toks.length || headers.has(name)) return { ok: false, err: 'Importa un PGN de una sola partida.' };
      headers.set(name, tag[2]);
      continue;
    }
    const token = part.replace(/^\d+\.+/, '');
    if (endToken.test(token)) { result = token; ended = true; }
    else if (token) toks.push(token);
  }
  if (depth) return { ok: false, err: 'Hay una variante sin cerrar en el PGN.' };
  if (toks.length > 3800) return { ok: false, err: 'La partida supera el límite de 3800 medias jugadas.' };
  const tag = (headers.get('variant') || 'standard').toLowerCase().replace(/[\s_-]/g, '');
  const variant = VKEYS.find(k => k === tag) || ({ fromposition: 'standard', chess: 'standard', fischerandom: 'chess960', fischerrandom: 'chess960', '3check': 'threecheck' })[tag];
  if (!VKEYS.includes(variant)) return { ok: false, err: 'La variante indicada en el PGN no está disponible en JaqueChess.' };
  const initial = headers.get('fen'), replay = createEngine();
  if (variant === 'standard' || variant === 'chess960') {
    try { loadImportPosition(replay, initial ?? START, variant); } catch (e) { return { ok: false, err: 'La posición (FEN) de la partida no es válida.' }; }
  } else {
    // Las variantes tienen campos propios: reservas, jaques restantes o
    // incluso un bando sin rey. Se admiten las partidas desde su posición inicial.
    const start = replay.startFen(variant);
    if (initial && initial.trim().replace(/\s+/g, ' ') !== start) return { ok: false, err: 'Para ' + VARS[variant].name + ', importa la partida desde su posición inicial.' };
    replay.load(start, variant);
  }
  const out = { ok: true, variant, fen: replay.fen(), ucis: [], err: '', result: (result || headers.get('result') || '').replace('½-½', '1/2-1/2') };
  if (out.result === '*' || !endToken.test(out.result)) out.result = '';
  const norm = s => s.replace(/[+#!?]/g, '').replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O').replace(/=?([QRBN])$/, '=$1');
  const spanish = { C: 'N', A: 'B', T: 'R', D: 'Q', R: 'K' };
  const es = s => s.replace(/^[CATDR]|[CATD](?=[+#!?]*$)/g, p => spanish[p]);
  for (let i = 0; i < toks.length; i++) {
    const tok = norm(toks[i]), lm = replay.legal(), notations = lm.map(m => norm(replay.san(m)));
    const mv = lm[notations.indexOf(tok)] || lm[notations.indexOf(norm(es(toks[i])))];
    if (!mv) { out.ok = false; out.err = 'No reconocí la jugada ' + (i + 1) + ' («' + toks[i].slice(0, 12) + '»). Revisa el texto.'; break; }
    out.ucis.push(replay.uci(mv)); replay.make(mv);
  }
  if (!out.ucis.length && out.ok && !initial) { out.ok = false; out.err = 'No encontré jugadas. Pega una partida como «1. e4 e5 2. Cf3 Cc6».'; }
  return out;
}

const nameOf = c => (c === G.me ? lb().meCard : lb().oppCard);
const colName = c => (c > 0 ? 'blancas' : 'negras');
function moveLabel(i) { const num = G.full0 + Math.floor((i + (G.snaps[0].t < 0 ? 1 : 0)) / 2); return num + (G.snaps[i].t > 0 ? '. ' : '… ') + G.sans[i]; }
function openingName() { const s = G.fen0 === START && G.variant === 'standard' ? G.ucis.join(' ') : ''; let best = ''; let len = 0; for (const [k, v] of OPEN) if ((s === k || s.startsWith(k + ' ')) && k.length > len) { best = v; len = k.length; } return best; }
function fenAt(k) { const n = G.ucis.length; for (let j = n; j > k; j--) E.unmake(); const f = E.fen(); for (let j = k; j < n; j++) E.make(G.moves[j]); return f; }
function moveWords(u, b, mover) {
  if (u && u[1] === '@') return 'coloca ' + (FEM('PNBRQ'.indexOf(u[0]) + 1) ? 'una ' : 'un ') + PNAME['PNBRQ'.indexOf(u[0]) + 1] + ' en ' + u.slice(2);
  if (!u || u.length < 4 || !b) return '';
  const f = nameSq(u.slice(0, 2)), t = nameSq(u.slice(2, 4)), p = Math.abs(b[f]), c = b[t] ? Math.abs(b[t]) : 0;
  if (!p) return '';
  const mine = mover === G.me, own = mine ? 'tu ' : 'su ', their = mine ? 'su ' : 'tu ';
  if (p === 6 && (G.variant === 'chess960' ? b[t] === 4 * mover : Math.abs((f & 7) - (t & 7)) === 2)) return 'enrocar ' + (t > f ? 'corto' : 'largo');
  if (u.length > 4) return 'coronar ' + own + 'peón en ' + u.slice(2, 4) + (c ? ' capturando ' + their + PNAME[c] : '');
  if (c) return 'capturar ' + their + PNAME[c] + ' de ' + u.slice(2, 4) + ' con ' + own + PNAME[p];
  if (p === 1 && (f & 7) !== (t & 7)) return 'capturar al paso con ' + own + 'peón';
  return 'mover ' + own + PNAME[p] + ' de ' + u.slice(0, 2) + ' a ' + u.slice(2, 4);
}

function classify(i) {
  if (G.cls[i]) return G.cls[i];
  const a = G.an[i], b = G.an[i + 1];
  if (!a || !b || a.failed || b.failed || i >= G.ucis.length) return null;
  const recap = G.meta[i - 1]?.cap && landingSquare(G.moves[i - 1]) === landingSquare(G.moves[i]);
  return (G.cls[i] = gradeMove(a, b, G.ucis[i], G.snaps[i].t, G.meta[i], recap));
}
// Material que la jugada regala o deja de ganar frente a la mejor, según el intercambio estático (SEE):
// hang, lo que puede ganar el rival: la pieza que llega a una casilla atacada (b.lastSac, neto de lo que
// capturó) u otra que su mejor respuesta captura; miss, lo que ganaba tu mejor jugada si era una captura.
// Al coronar, la pieza nueva solo arriesga el peón.
function materialAtStake(a, b, uci, meta) {
  const promo = uci.length > 4 ? VALS['nbrq'.indexOf(uci[4]) + 2] - 100 : 0, took = VALS[meta.ct || 0] + promo, dest = uci.slice(2, 4);
  let hang = Math.max((b.lastSac || 0) - promo, b.cap && b.gain >= 200 && b.capSq !== dest ? b.gain - took : 0);
  // Si el rival hace la misma captura que contra la mejor jugada (a.reply), se comparan los dos cambios
  // completos (bl): lo que también se perdía con la mejor no es culpa de esta.
  if (a.reply && b.best === a.reply && a.bl != null && b.bl != null) hang = Math.min(hang, a.bl - (took - b.bl));
  const miss = a.cap && a.gain >= 200 && uci !== a.best && a.capSq !== dest ? a.gain - took : 0;
  return { hang, miss, took };
}
// Tanto la exhibición como el entrenador puntúan desde el lado que acaba de mover.
// La pérdida se mide en puntos de probabilidad de ganar (como lichess y chess.com): Muy buena ≤ 1,6 ·
// Buena ≤ 5 · Imprecisión ≤ 8 · Error > 8 (grave desde 25). Esa probabilidad casi no se mueve cuando la
// partida ya está decidida (de +12 a +3, o de −11 a −20, sigue cerca del 100 % o del 0 %), así que
// regalar material se mide aparte, con su valor confirmado por la evaluación: una pieza nunca sale como Buena.
function gradeMove(a, b, uci, mover, meta, recap) {
  const before = winPct(a.score * mover), after = winPct(b.score * mover);
  const mate = b.over === 'mate', isBest = uci === a.best;
  const forced = a.n === 1;
  const wloss = isBest || mate || forced ? 0 : Math.max(0, before - after);
  // Evitar que las oscilaciones del motor al comparar dos mates o dos posiciones
  // ya decididas se conviertan en errores de cien o más centipeones.
  const cpLoss = Math.max(0, (a.score - b.score) * mover);
  const hadMate = a.mate * mover > 0, keptMate = b.mate * mover > 0, allowsMate = b.mate * mover < 0, matedAnyway = a.mate * mover < 0;
  let loss = wloss, why = '', mat = '';
  if (!isBest && !mate && !forced) {
    if (!a.mate && !b.mate && after > 10 && after < 90) loss = Math.max(loss, (winPct(cpLoss) - 50) * .5);
    // Permitir mate: error grave si no ibas perdiendo (25 % o más) y error si ya ibas perdiendo; solo es una
    // imprecisión si perdías de mucho (−10 o menos) y el mate es largo (más de 3 jugadas): con más tiempo
    // el motor suele verlo ya antes de la jugada.
    if (allowsMate && !matedAnyway) loss = Math.max(loss, before >= 25 ? 25 : before > 2.5 || Math.abs(b.mate) <= 3 ? 10 : 6);
    // Dejar pasar un mate: error si era corto (mate en 4 o menos) y tras la jugada ya no ganas por +10 o
    // más; si no, imprecisión.
    if (hadMate && !keptMate) { loss = Math.max(loss, after >= 97.5 || a.mate * mover > 4 ? 6 : 8.5); why = 'missed'; }
    // Material regalado o no tomado (desde dos peones), si la evaluación confirma al menos la mitad. No
    // cuenta si conservas tu mate o si el rival ya tenía mate antes de tu jugada.
    if (!keptMate && !matedAnyway) {
      const { hang, miss } = materialAtStake(a, b, uci, meta);
      const cost = v => v < 200 || !(hadMate || (!a.mate && cpLoss >= v / 2)) ? 0 : (winPct(Math.min(v, hadMate ? 900 : cpLoss, 900)) - 50) * .5;
      // Lo que regalas cuenta entero. Lo que no tomas, como mucho una imprecisión si la partida ya estaba
      // decidida (sigues ganando por +10 o más, o perdías por −10 o más incluso tomándolo).
      const mh = cost(hang), mm = after >= 97.5 || before <= 2.5 ? Math.min(cost(miss), 7.5) : cost(miss);
      if (Math.max(mh, mm) > loss) { loss = Math.max(mh, mm); mat = mh >= mm ? 'hang' : 'miss'; }
    }
  }
  // Contrastar con la segunda línea: un cambio de evaluación tras buscar un
  // turno más no significa que dos movimientos fueran equivalentes.
  const tied = a.second != null && Math.abs(a.score - a.second) <= 8 && cpLoss <= 8 && loss <= .4;
  let c = forced ? 'forzada' : (isBest || mate || tied) ? 'excelente' :
    loss <= 1.6 ? 'muybueno' : loss <= 5 ? 'bueno' : loss <= 8 ? 'impreciso' : 'malo';
  // Una recaptura, un cambio equivalente o un mate inmediato no son sacrificios. Tampoco la pieza atacada que
  // captura antes de caer y recupera lo dado al momento (lo capturado menos b.bl, tras la respuesta y la tuya).
  if (c === 'excelente' && isBest && !mate && !recap && after >= 38 && a.n > 1) {
    const second = a.second == null ? null : winPct(a.second * mover);
    const regained = meta.esc && meta.cap && b.bl != null && materialAtStake(a, b, uci, meta).took - b.bl > -200;
    const sac = meta.pc >= 2 && meta.pc <= 5 && b.lastSac >= 200 && !regained && (before < 96 || (second != null && second < 85));
    const only = second != null && second < 30 && before - second >= 22 && !meta.cap && !meta.chk && !meta.esc && after <= 93;
    if (sac || only) { c = 'maestra'; why = sac ? 'sac' : 'only'; }
  }
  return { c, loss, wloss, before, after, isBest, why, mat, best: a.bestSan, bestUci: a.best, mover };
}
const liveHidden = () => G.mode === 'play' && !G.over && (!S.live || !!G.comp || G.kind === 'online');
const shownCls = i => (liveHidden() ? null : classify(i));
const gradeId = r => r.c === 'malo' && r.loss >= 25 ? 'grave' : r.c;
const clsLabel = r => gradeId(r) === 'grave' ? 'Error grave' : CLS[r.c].label;
// Precisión de la partida: media de las jugadas y media armónica a partes iguales (como lichess).
// La armónica pesa mucho los errores graves: una partida con un desastre ya no sale con 74 %.
function gameAcc(a) {
  if (!a.length) return null;
  const mean = a.reduce((s, x) => s + x, 0) / a.length, harm = a.length / a.reduce((s, x) => s + 1 / Math.max(x, 10), 0);
  return (mean + harm) / 2;
}
function statsFor(color) {
  const accs = [];
  const cnt = Object.fromEntries(CORDER.map(key => [key, 0]));
  for (let i = 0; i < G.ucis.length; i++) {
    if (G.snaps[i].t !== color) continue;
    const r = classify(i);
    if (!r) continue;
    cnt[r.c]++;
    if (r.c !== 'forzada') accs.push(accOf(r.loss));
  }
  return { acc: gameAcc(accs), cnt, n: accs.length };
}
function allAnalyzed() { for (let i = 0; i <= G.ucis.length; i++) if (!G.an[i] || G.an[i].failed) return false; return true; }

function coachText(i, r, rIdx) {
  const mine = r.mover === G.me, L = lb(), b = G.an[i + 1], bw = r.bestUci ? moveWords(r.bestUci, G.snaps[i].b, r.mover) : '';
  const best = r.best ? fig(r.best) + (S.learn && bw ? ' (' + bw + ')' : '') : '';
  if (r.c === 'forzada') return 'Era la única jugada legal' + (G.meta[i].chk ? ' para salir del jaque' : '') + '. No afecta a la precisión.';
  if (b.over === 'mate') return mine ? 'Das mate con ' + fig(G.sans[i]) + '. El rey rival no tiene escapatoria.' : cap1(L.opp) + ' encontró el mate con ' + fig(G.sans[i]) + '. Tu rey ya no tenía escapatoria.';
  if (r.why === 'missed' && r.c !== 'malo') return (mine ? 'Tenías' : cap1(L.opp) + ' tenía') + ' un mate forzado que empezaba con ' + best + '.';
  if (mine) {
    if (r.c === 'maestra') return r.why === 'sac' ? 'Ofreces material a cambio de una posición más fuerte. El motor confirma que era la mejor jugada.' : 'Era la única jugada que salvaba tu posición, y la encontraste.';
    if (r.c === 'excelente') { const p = purposeOf(G.ucis[i], i, 'tu'); return (r.isBest ? 'Es exactamente la jugada que elige el motor' : 'Tan buena como la mejor jugada del motor') + (p ? ': ' + p + '.' : '.'); }
    if (r.c === 'muybueno') return 'Muy buena jugada. El motor prefería ' + best + ', pero la diferencia es mínima.';
    if (r.c === 'bueno') { const p = purposeOf(r.bestUci, i, 'tu'); return 'Jugada correcta, aunque ' + best + ' era más fuerte' + (p ? ': ' + p + '.' : '.'); }
    if (r.c === 'impreciso') {
      // Imprecisión: se pierde parte de la ventaja, o no se toma material cuando la partida ya estaba decidida.
      const f = r.mat === 'miss' ? moveFacts(i) : null;
      if (f && f.missCap) return 'Se te pasó ganar material: con ' + fig(f.missCap.san) + ' capturabas su ' + PNAME[f.missCap.t] + ' de ' + f.missCap.sq + '.' + (r.after >= 90 ? ' Sigues ganando de sobra, pero era gratis.' : ' La partida ya estaba muy difícil, pero era gratis.');
      const p = purposeOf(r.bestUci, i, 'tu');
      return (r.after >= 90 ? 'Sigues ganando, pero pierdes parte de la ventaja.' : r.before <= 10 ? 'Tu posición ya era difícil y se complica un poco más.' : r.before >= 55 ? 'Pierdes parte de tu ventaja.' : 'Tu posición empeora un poco.') + (best ? ' Mejor era ' + best + (p ? ', que ' + p : '') + '.' : '');
    }
    return whyText(i, r, rIdx);
  }
  const Opp = cap1(L.opp);
  if (r.c === 'maestra') return Opp + ' encontró una jugada brillante' + (r.why === 'sac' ? ': sacrifica material y la posición lo justifica.' : ': era la única que mantenía su posición.');
  if (r.c === 'excelente') return Opp + ' jugó ' + (r.isBest ? 'la mejor jugada.' : 'una de las mejores jugadas.');
  if (r.c === 'muybueno') return 'Buena decisión ' + L.de + ', aunque ' + best + ' era un poco mejor.';
  if (r.c === 'bueno') return 'Jugada correcta ' + L.de + '; ' + best + ' era más fuerte.';
  if (r.c === 'impreciso') return r.mat === 'miss' ? Opp + ' dejó pasar ' + best + ', que ganaba material.' : 'Jugada imprecisa ' + L.de + ': ' + best + ' era bastante mejor.';
  let t = r.wloss >= 8 ? 'Error ' + L.de + ': tus opciones suben ' + Math.round(r.wloss) + ' puntos.' : r.mat === 'hang' ? 'Error ' + L.de + ': regala material.' : r.mat === 'miss' ? 'Error ' + L.de + ': dejó pasar ' + best + ', que ganaba material.' : 'Error ' + L.de + ': empeora mucho su posición.';
  if (b && b.mate && Math.sign(b.mate) === G.me) t += ' Tienes mate en ' + Math.abs(b.mate) + ': ' + fig(b.bestSan) + '.';
  else if (b && b.bestSan) t += ' Aprovecha con ' + fig(b.bestSan) + (b.cap && b.gain >= 200 ? ', que gana su ' + PNAME[b.cap] + '.' : '.');
  return t;
}

function glyph(p) { return '<svg class="pieceArt" viewBox="0 0 48 48" aria-hidden="true"><use href="#pieza-' + Math.abs(p) + '"/></svg>'; }
const rc = sq => (G.flip ? [7 - (sq >> 4), 7 - (sq & 7)] : [sq >> 4, sq & 7]);
const sqOf = (row, col) => (G.flip ? (7 - row) * 16 + (7 - col) : row * 16 + col);
const canMove = () => (G.mode === 'play' ? !G.over && !THINKING : G.mode === 'puzzle' ? !G.puz.solved && !PZBUSY : false) && !PROMO && live() && E.turn() === G.me && (G.kind !== 'online' || netReady());
function targetsOf(from) { const s = new Set(); if (from < 0) return s; for (const m of LEGAL) if ((m & 127) === from && (m >> 17) !== 4) s.add((m >> 7) & 127); return s; }
function focusIdx() {
  const k = G.view;
  if (G.mode === 'play' && k === G.ucis.length && k >= 2 && G.snaps[k - 1].t !== G.me) return [k - 2, k - 1];
  return [k - 1, -1];
}

// En Chess960 el destino UCI es la torre, no la casilla de llegada del rey.
function castlePath(m) {
  const from = m & 127, to = (m >> 7) & 127, base = from & 112, short = to > from;
  const king = base + (short ? 6 : 2), rook = base + (short ? 5 : 3);
  const origin = G.variant === 'chess960' ? to : base + (short ? 7 : 0);
  return { king, rook, origin, two: king !== from && origin !== rook };
}
const landingSquare = m => (m >> 17) === 3 ? castlePath(m).king : (m >> 7) & 127;
// Los símbolos de notas.svg se comparten entre tablero, entrenador y planilla.
function gradeGlyph(r) {
  return '<svg class="gradeGlyph" viewBox="0 0 48 48" aria-hidden="true"><use href="#nota-' + gradeId(r) + '"/></svg>';
}
function gradeMark(r) {
  return '<b class="mb" title="' + clsLabel(r) + '">' + gradeGlyph(r) + '</b>';
}
function gradeSeal(r, delay) {
  const el = document.createElement('span');
  el.className = 'bdg' + (reducedMotion() ? '' : ' pop');
  el.title = clsLabel(r);
  el.dataset.grade = gradeId(r);
  el.style.setProperty('--arrival', Math.max(0, delay) + 'ms');
  el.innerHTML = gradeGlyph(r);
  return el;
}
function placeSeal(el, row, col) {
  el.style.setProperty('--rank', row);
  el.style.setProperty('--file', col + 1);
}
let boardCells = [], boardCursor = 52;
function initBoardCells() {
  const rows = Array.from({ length: 8 }, () => '<div class="sqrow" role="row">' + '<div class="sq" role="gridcell" tabindex="-1"><i hidden></i></div>'.repeat(8) + '</div>');
  $('sqs').innerHTML = rows.join('');
  boardCells = Array.from($('sqs').querySelectorAll('.sq'));
  boardCells.forEach((cell, i) => { cell.dataset.cell = i; });
  boardCells[boardCursor].tabIndex = 0;
}
function focusSquare(index, touch = false) {
  if (index !== boardCursor) {
    boardCells[boardCursor].tabIndex = -1;
    boardCursor = index;
    boardCells[index].tabIndex = 0;
  }
  if (!touch) boardCells[index].focus({ preventScroll: true });
}
function renderBoard(anim) {
  const sn = G.snaps[G.view];
  if (!boardCells.length) initBoardCells();
  const lm = G.view > 0 ? G.moves[G.view - 1] : 0, lf = lm && (lm >> 17) !== 4 ? lm & 127 : -1, lt = lm ? landingSquare(lm) : -1;
  const playable = canMove(), tg = playable ? (DROP ? dropTargets(DROP) : targetsOf(SEL)) : new Set();
  if (DRAG && (!playable || DRAG.from !== SEL || pieceFlip !== G.flip || pieceSnap !== sn)) resetDrag();
  let newCheck = null;
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const index = row * 8 + col, cell = boardCells[index], sq = sqOf(row, col), piece = sn.b[sq], legal = tg.has(sq);
    const light = !(((sq >> 4) + (sq & 7)) & 1);
    let c = 'sq ' + (light ? 'l' : 'd');
    if (playable && piece * G.me > 0) c += ' canDrag';
    if (sq === SEL) c += ' sel'; else if (sq === lf || sq === lt) c += ' hl';
    if (sn.chk && sq === sn.k) c += ' chk';
    if (sq === HINTSQ) c += ' hn';
    if (G.variant === 'kingofthehill' && (sq === 51 || sq === 52 || sq === 67 || sq === 68)) c += ' hill';
    if (G.variant === 'racingkings' && sq < 8) c += ' goal';
    if (sn.chk && sq === sn.k && !cell.classList.contains('chk')) newCheck = cell;
    // Tocar una pieza suele cambiar solo tres casillas. No invalidar la
    // cuadrícula, los lectores de pantalla ni los destinos que siguen iguales.
    if (cell.className !== c) {
      cell.className = c;
      cell.setAttribute('aria-selected', String(sq === SEL));
    }
    const state = sq * 64 + (piece + 6) * 4 + (legal ? 2 : 0) + (sn.chk && sq === sn.k ? 1 : 0);
    if (cell._state === state) continue;
    cell._state = state;
    cell.setAttribute('aria-label', E.sqName(sq) + ', ' + (piece ? PNAME[Math.abs(piece)] + (piece > 0 ? ' de blancas' : ' de negras') : 'vacía') + (legal ? ', destino legal' : '') + (sn.chk && sq === sn.k ? ', en jaque' : ''));
    const marker = cell.firstElementChild;
    if (legal) marker.className = piece ? 'ring' : 'dot';
    if (marker.hidden === legal) marker.hidden = !legal;
  }
  renderPieces(sn, anim && lm ? anim : null);
  // El rey en jaque late cuando la pieza que lo amenaza termina de llegar.
  if (newCheck) newCheck.style.setProperty('--chkDelay', moveRemaining() + 'ms');
  renderBadges();
  drawArrows();
  renderCoords();
}
function renderBadges() {
  const layer = $('bdgL'), old = new Map(Array.from(layer.children, el => [el.dataset.key, el]));
  const used = new Set();
  // El último movimiento tiene prioridad si el rival recaptura en la misma casilla.
  // Conservar los nodos: el motor y la selección de piezas repintan varias veces.
  if (G.mode !== 'puzzle' && !liveHidden()) for (const i of focusIdx().reverse()) {
    if (i < 0) continue;
    const sq = landingSquare(G.moves[i]);
    if (used.has(sq)) continue;
    used.add(sq);
    const r = shownCls(i);
    if (!r || (G.over && live() && Math.abs(G.snaps[G.view].b[sq]) === 6)) continue;
    const key = [G.id, i, G.ucis[i], gradeId(r)].join(':');
    const current = i === G.view - 1;
    let el = old.get(key);
    if (!el) {
      el = gradeSeal(r, current ? moveRemaining() - 18 : 0);
      el.dataset.key = key;
      layer.append(el);
    }
    old.delete(key);
    el.classList.toggle('prior', !current);
    placeSeal(el, ...rc(sq));
  }
  for (const el of old.values()) el.remove();
}
// Las piezas quietas conservan sus SVG. Un render del entrenador o del resultado
// sobre la misma posición no debe interrumpir ni repetir el último movimiento.
const boardPieces = [], tweens = new Set();
let pieceSnap = null, pieceFlip = false, impactAt = 0, settledAt = 0;
function moveRemaining() { return reducedMotion() ? 0 : Math.max(0, Math.ceil(settledAt - performance.now())); }
function stopMotion() {
  for (const a of tweens) a.cancel();
  tweens.clear();
  $('pcs').querySelectorAll('[data-fx]').forEach(el => el.remove());
  impactAt = settledAt = 0;
}
motionQuery.addEventListener?.('change', () => { if (reducedMotion()) stopMotion(); });
function tween(el, frames, duration, delay = 0, easing = 'linear') {
  const a = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
  // Alinea la línea temporal del documento con el impacto aunque el render sea largo.
  a.startTime = performance.now();
  tweens.add(a);
  a.onfinish = a.oncancel = () => {
    tweens.delete(a);
    if (el.hasAttribute('data-fx')) el.remove();
  };
  return a;
}
function makePiece(sq, pc, fx = false) {
  const el = document.createElement('div'), [row, col] = rc(sq);
  el.className = 'pc ' + (pc > 0 ? 'w' : 'k');
  el.dataset[fx ? 'fx' : 'sq'] = sq;
  el.style.left = col * 12.5 + '%'; el.style.top = row * 12.5 + '%';
  el.innerHTML = glyph(pc);
  $('pcs').append(el);
  return el;
}
function renderPieces(sn, anim) {
  if (pieceSnap === sn && pieceFlip === G.flip) {
    if (tweens.size && reducedMotion()) stopMotion();
    return;
  }
  stopMotion();
  if (pieceSnap !== sn) stopSounds(true);
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    if (pieceFlip === G.flip && pieceSnap?.b[sq] === sn.b[sq]) continue;
    boardPieces[sq]?.remove();
    boardPieces[sq] = sn.b[sq] ? makePiece(sq, sn.b[sq]) : null;
  }
  pieceSnap = sn; pieceFlip = G.flip;
  if (anim && !reducedMotion() && !document.hidden && $('pcs').animate) animateMove(G.moves[G.view - 1], anim);
}
const pose = (x, y, scale) => `translate3d(${x * 100}%,${y * 100}%,0) scale(${scale})`;
// Una sola interpolación de transform en la capa de la pieza. El arco y la
// escala dependen del avance; el SVG de la talla permanece estático.
function flightPath(dx, dy, lift, scale = 1) {
  return Array.from({ length: 9 }, (_, i) => {
    const f = 1 - i / 8, arc = 4 * f * (1 - f);
    return { transform: pose(dx * f, dy * f - lift * arc, 1 + (scale - 1) * f + (lift ? .04 * arc : 0)) };
  });
}
function glide(el, dx, dy, ms, lift, scale = 1, delay = 0) {
  el.style.zIndex = 3;
  const flight = tween(el, flightPath(dx, dy, lift, scale), ms, delay, 'cubic-bezier(.25,0,.28,1)');
  const land = () => el.style.removeProperty('z-index');
  flight.addEventListener('finish', land);
  flight.addEventListener('cancel', land);
}
function animateMove(m, { release, fast } = {}) {
  const i = G.view - 1, prev = G.snaps[i].b, meta = G.meta[i], from = m & 127, to = landingSquare(m);
  const castle = (m >> 17) === 3 ? castlePath(m) : null;
  const [row, col] = rc(to), [r0, c0] = meta.drop ? [row, col] : rc(from);
  const dx = (release?.x ?? c0) - col, dy = (release?.y ?? r0) - row;
  const distance = Math.hypot(dx, dy);
  const ms = release ? Math.min(110, 38 + distance * 42) : fast ? 68 : meta.drop ? 85 : Math.min(188, 94 + distance * 16);
  const gap = castle?.two ? CASTLE_GAP : 0, now = performance.now();
  impactAt = now + ms;
  settledAt = impactAt + gap + 34;
  if (castle && castle.origin !== castle.rook) {
    const [r, c] = rc(castle.origin), [rt, ct] = rc(castle.rook);
    const duration = Math.min(ms + gap, ms + 30);
    glide(boardPieces[castle.rook], c - ct, r - rt, duration, .035, 1, ms + gap - duration);
  }
  if (meta.cap) {
    // Diferencia de posiciones: también incluye al paso y las bajas de Atómico.
    for (let sq = 0; sq < 128; sq++) {
      if ((sq & 0x88) || sq === from || !prev[sq] || prev[sq] === pieceSnap.b[sq]) continue;
      const victim = makePiece(sq, prev[sq], true);
      tween(victim, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.72)' }], 64, Math.max(0, ms - 56));
    }
  }
  if (meta.drop) {
    tween(boardPieces[to], [{ transform: pose(0, -.18, 1.1), opacity: 0 }, { transform: 'none', opacity: 1 }], ms);
  } else if (from !== to || release) {
    const dest = boardPieces[to], promotes = (m >> 14) & 7;
    const el = !dest || promotes ? makePiece(to, prev[from], true) : dest;
    glide(el, dx, dy, ms, release ? 0 : meta.pc === 2 || castle ? .14 : .045, release?.scale);
    if (el !== dest) {
      tween(el, [{ opacity: 1 }, { opacity: 0 }], 34, ms);
      if (dest) tween(dest, [{ opacity: 0, transform: 'scale(.88)' }, { opacity: 1, transform: 'none' }], 68, ms - 34);
    }
  }
}
function drawArrows() {
  const col = { hint: 'light-dark(#9a5412,#0e9f96)', best: 'light-dark(#875308,#2f9a48)', threat: '#dd4237' };
  let h = '';
  for (const a of ARROWS) {
    if (!a.u || a.u.length < 4) continue;
    const [r1, c1] = rc(nameSq(a.u.slice(0, 2))), [r2, c2] = rc(nameSq(a.u.slice(2, 4)));
    const x1 = c1 * 100 + 50, y1 = r1 * 100 + 50, x2 = c2 * 100 + 50, y2 = r2 * 100 + 50;
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L, px = -uy, py = ux;
    const sx = x1 + ux * 18, sy = y1 + uy * 18, ex = x2 - ux * 10, ey = y2 - uy * 10, bx = ex - ux * 38, by = ey - uy * 38;
    const pt = (x, y, k) => (x + px * k).toFixed(1) + ',' + (y + py * k).toFixed(1);
    h += '<polygon points="' + [pt(sx, sy, 9), pt(bx, by, 9), pt(bx, by, 26), pt(ex, ey, 0), pt(bx, by, -26), pt(bx, by, -9), pt(sx, sy, -9)].join(' ') + '" fill="' + col[a.c] + '" fill-opacity=".85"/>';
  }
  const layer = $('arw');
  if ((layer._html || '') !== h) layer.innerHTML = layer._html = h;
}

function pocketHTML(pk, color) {
  if (!pk) return '';
  let h = '';
  const mine = color === G.me && canMove();
  for (const t of [1, 2, 3, 4, 5]) {
    const n = pk[color * t + 6] || 0;
    if (!n) continue;
    h += '<button class="pkt' + (mine && DROP === t ? ' on' : '') + '" data-drop="' + t + '"' + (mine ? '' : ' disabled') + ' aria-label="' + PNAME[t] + ' en la reserva: ' + n + '"><span class="pc ' + (color > 0 ? 'w' : 'k') + '">' + glyph(color * t) + '</span>' + (n > 1 ? '<b>' + n + '</b>' : '') + '</button>';
  }
  return h ? '<span class="pocket">' + h + '</span>' : '<span class="pocket empty">Reserva vacía</span>';
}
function dropTargets(t) { const s = new Set(); if (!t) return s; for (const m of LEGAL) if ((m >> 17) === 4 && (m & 127) === t) s.add((m >> 7) & 127); return s; }
function capturedHTML(b, color) {
  const cnt = [0, 0, 0, 0, 0, 0, 0];
  for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = b[sq]; if (p && (p > 0) !== (color > 0)) cnt[p > 0 ? p : -p]++; }
  let h = '';
  for (const t of [5, 4, 3, 2, 1]) for (let k = Math.max(0, INIT[t] - cnt[t]); k > 0; k--) h += '<span class="pc ' + (color > 0 ? 'k' : 'w') + ' t' + t + '">' + glyph(-color * t) + '</span>';
  return h ? '<span class="cap" title="Piezas capturadas">' + h + '</span>' : '';
}
function material(b) { let s = 0; for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const p = b[sq]; if (p) s += p > 0 ? PVAL[p] : -PVAL[-p]; } return s; }
function curAn() {
  const a = G.an[G.view];
  if (a?.failed) return { a: null, stale: true };
  if (a) return { a, stale: false };
  for (let j = G.view - 1; j >= 0; j--) if (G.an[j] && !G.an[j].failed) return { a: G.an[j], stale: true };
  return { a: null, stale: true };
}

function variantState() {
  const sn = G.snaps[G.view], v = G.variant, me = G.me, L = lb(), b = sn.b;
  const kingAt = c => { for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } if (b[sq] === 6 * c) return sq; } return -1; };
  const hillSteps = c => { const k = kingAt(c); if (k < 0) return null; const r = k >> 4, f = k & 7; return Math.max(r < 3 ? 3 - r : r > 4 ? r - 4 : 0, f < 3 ? 3 - f : f > 4 ? f - 4 : 0); };
  const count = c => { let n = 0; for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } if (b[sq] * c > 0) n++; } return n; };
  if (v === 'threecheck') { const ck = sn.ck || [0, 0]; return 'Jaques dados: tú ' + ck[me > 0 ? 0 : 1] + ' de 3 · ' + L.opp + ' ' + ck[me > 0 ? 1 : 0] + ' de 3.'; }
  if (v === 'kingofthehill') { const a = hillSteps(me), o = hillSteps(-me); const t = n => n === 0 ? 'en el centro' : 'a ' + n + (n === 1 ? ' paso' : ' pasos') + ' del centro'; return a == null || o == null ? '' : 'Tu rey está ' + t(a) + '; el de ' + L.opp + ', ' + t(o) + '.'; }
  if (v === 'racingkings') { const a = kingAt(me), o = kingAt(-me); return a < 0 || o < 0 ? '' : 'Tu rey está en la fila ' + (8 - (a >> 4)) + '; el de ' + L.opp + ', en la ' + (8 - (o >> 4)) + '. La meta es la fila 8.'; }
  if (v === 'antichess') return 'Te quedan ' + count(me) + ' piezas; a ' + L.opp + ', ' + count(-me) + '. Si puedes capturar, estás obligado.';
  if (v === 'horde') return 'Piezas blancas en el tablero: ' + count(1) + '.';
  if (v === 'atomic') return 'Antes de capturar, mira qué hay alrededor: si tu rey está al lado, explota también y pierdes.';
  if (v === 'crazyhouse') { const pk = sn.pk || [], n = c => [1, 2, 3, 4, 5].reduce((s, t) => s + (pk[c * t + 6] || 0), 0); return 'En tu reserva: ' + n(me) + (n(me) === 1 ? ' pieza' : ' piezas') + '. Toca una pieza de tu reserva y luego una casilla vacía para colocarla.'; }
  return '';
}
function rivalTitle(i, r) {
  const L = lb();
  if (G.an[i + 1]?.over === 'mate') return 'Jaque mate';
  if (r.c === 'forzada') return clsLabel(r);
  if (r.c === 'malo' || r.c === 'impreciso') return clsLabel(r) + ' ' + L.de;
  return (r.c === 'maestra' ? 'Jugada brillante ' : 'Buena jugada ') + L.de;
}
function renderCoachNote() {
  const nt = $('cNote'), text = NOTEK === G.view ? NOTE : '';
  nt.hidden = !text;
  if (nt.textContent !== text) nt.textContent = text;
}
// La franja de la partida muestra una idea completa aunque solo quepa una línea.
// El detalle conserva el comentario, la respuesta y las alternativas del motor.
function briefComment(i, r) {
  if (r.c === 'forzada') return 'Era la única jugada legal.';
  if (r.why === 'sac') return 'El sacrificio mejora la posición.';
  if (r.why === 'only') return 'Era la única defensa que funcionaba.';
  if (r.why === 'missed') return 'Había mate empezando con ' + fig(r.best) + '.';
  if (r.c === 'excelente') {
    const idea = purposeOf(G.ucis[i], i, r.mover === G.me ? 'tu' : 'su');
    return idea ? cap1(idea) + '.' : r.isBest ? 'Es la mejor jugada del motor.' : 'Una de las mejores jugadas.';
  }
  if (r.c === 'malo' && r.mover === G.me) {
    const f = moveFacts(i);
    if (f?.allowsMate) return 'Permite mate en ' + f.allowsMate + '.';
    if (f?.hang) return 'Queda en peligro tu ' + PNAME[f.hang.t] + ' de ' + f.hang.sq + '.';
    if (f?.missCap) return 'Podías ganar material con ' + fig(f.missCap.san) + '.';
  }
  if (r.c === 'impreciso' && r.mat === 'miss') return 'Podías ganar material con ' + fig(r.best) + '.';
  return r.best ? 'El motor prefería ' + fig(r.best) + '.' : '';
}
function renderVariantCoach() {
  setCoachMood();
  const v = VARS[G.variant], st = G.snaps[G.view];
  let title, text;
  if (G.over && live()) { title = !G.over.winner ? 'Tablas' : G.over.winner === G.me ? 'Ganaste' : 'Ganó ' + lb().opp; text = cap1(reasonText(G.over)) + '. ' + variantState(); }
  else if (G.mode === 'play' && live()) { title = E.turn() === G.me ? 'Te toca mover' : cap1(lb().opp) + ' está pensando'; text = variantState() || v.desc; }
  else { title = v.name; text = variantState(); }
  $('cT').textContent = title; $('cS').textContent = v.name + ' · juegas con ' + colName(G.me);
  $('cTx').textContent = text; $('cDw').hidden = true;
  $('cRe').textContent = v.desc; $('cRe').hidden = false;
  const bd = $('cBd'); delete bd.dataset.mark; bd.innerHTML = bd._html = ic('board'); bd.style.background = ''; bd.style.color = '';
  renderCoachNote();
  for (const id of ['cBest', 'cUndo', 'cNext', 'cRetry', 'cSol', 'cLeavePractice', 'cAsk', 'cAI']) $(id).hidden = true;
  $('cHere').hidden = !canPlayFromHere();
}
function renderCoach() {
  if (!fullAnalysis(G) && G.mode !== 'puzzle') { setText('cBrief', ''); renderVariantCoach(); return; }
  const k = G.view, bd = $('cBd');
  let title, sub = '', delta = '', text = '', col = '', sym = '', reply = '', brief = '', grade;
  const show = { best: false, here: false, undo: false, next: false, retry: false };
  const [i, rIdx] = focusIdx();
  if (G.study) {
    title = k ? moveLabelEs(k - 1) : 'Posición inicial';
    sub = G.title; text = G.study[k];
  } else if (G.mode === 'puzzle' && G.puz.retry) {
    const P = G.puz, PR = PRACTICE || { list: [0], pos: 0, fixed: 0, done: false }, tot = PR.list.length, pos = PR.pos + 1;
    sub = 'Error ' + pos + ' de ' + tot + ' · juegas con ' + colName(G.me);
    if (PR.done) { title = 'Repaso terminado'; col = CLS.excelente.col; sym = '✓'; text = tot === 1 ? (PR.fixed ? 'Encontraste una jugada mejor.' : 'Ya viste cómo mejorar esa jugada.') : 'Corregiste ' + PR.fixed + ' de ' + tot + ' errores.'; }
    else if (P.solved) { title = P.ok ? '¡Corregido!' : 'Solución'; col = P.ok ? CLS.excelente.col : 'var(--teal)'; sym = P.ok ? '✓' : '!'; text = P.ok ? (pos < tot ? 'Vamos con el siguiente.' : 'Era el último de la partida.') : 'Mira la flecha: esa era la jugada. Repítela en tu cabeza antes de seguir.'; show.next = true; }
    else { title = 'Practica tus errores'; sym = String(pos); col = 'var(--teal)'; text = 'En la partida jugaste ' + fig(P.played) + ' y fue un error. Busca una jugada mejor desde esta posición.'; show.sol = P.tries >= 1; }
  } else if (G.mode === 'puzzle') {
    const P = G.puz;
    if (P.solved) { title = 'Resuelto'; col = CLS.excelente.col; sym = '✓'; sub = P.title; text = 'Diste jaque mate ' + (P.tries ? 'después de ' + P.tries + (P.tries === 1 ? ' intento fallido.' : ' intentos fallidos.') : 'a la primera.') + ' ' + (PZ.size >= PUZ.length ? 'Completaste todos los ejercicios.' : 'Llevas ' + PZ.size + ' de ' + PUZ.length + '.'); show.next = PZ.size < PUZ.length; show.retry = true; }
    else { title = P.title; sub = 'Mate en ' + P.n + ' · juegas con ' + colName(G.me); text = P.left < P.n ? 'Bien visto. Ahora da jaque mate en ' + P.left + '.' : P.tip; sym = String(P.left); col = 'var(--teal)'; show.retry = G.ucis.length > 0; }
  } else if (G.kind === 'online' && !G.over && k) {
    const mine = G.snaps[k - 1].t === G.me;
    title = !live() ? 'Revisando jugadas' : mine ? 'Turno de ' + lb().opp : 'Tu turno';
    sub = fig(moveLabel(k - 1)) + ' · ' + (mine ? 'tu jugada' : 'jugada ' + lb().de);
    text = live() ? 'Al terminar podrás revisar las jugadas y ver tu precisión.' : 'El reloj sigue en marcha. Vuelve a la posición actual para jugar.';
  } else if (G.mode === 'play' && !G.over && !live() && i < 0) {
    title = 'Posición inicial';
    sub = 'Revisando la partida';
    text = 'Toca el tablero para volver al juego.';
  } else if (i < 0) {
    // Una partida terminada ya no vuelve «al juego» ni le toca a nadie: se revisa como las demás.
    if (G.comp && G.mode === 'play' && !G.over) {
      const rival = G.comp.rival;
      title = G.me === 1 ? 'Te toca mover' : 'Empieza ' + (rival?.name || 'la computadora');
      sub = 'Juegas con ' + colName(G.me);
      text = (rival ? rival.style : 'Haz al menos ' + PLACEMENT_MOVES + ' jugadas para calcular tu Elo.') + ' Sin pistas ni opción de deshacer.';
    }
    else if (G.mode === 'play' && G.kind === 'online' && !G.over) { title = E.turn() === G.me ? 'Te toca mover' : 'Juegan las blancas'; sub = 'Juegas con ' + colName(G.me); text = 'Partida contra ' + lb().opp + '. El reloj empieza cuando ambos hayan movido.'; }
    else if (G.mode === 'play' && !G.over) {
      title = E.turn() === G.me ? 'Te toca mover' : 'Empieza la computadora';
      sub = VARS[G.variant].name + ' · ' + (G.tc === 'none' ? 'Sin reloj' : tcObj(G.tc).name);
      text = 'Toca una pieza y su destino, o arrástrala. Si necesitas ayuda, pulsa «Pista».';
      brief = 'Toca una pieza y luego su destino.';
    }
    else { title = 'Posición inicial'; sub = 'Revisión de la partida'; text = 'Usa las flechas o toca una jugada de la lista.'; }
  } else {
    const r = shownCls(i), mine = G.snaps[i].t === G.me;
    sub = fig(moveLabel(i)) + ' · ' + (mine ? 'tu jugada' : 'jugada ' + lb().de);
    if (r) {
      // Las jugadas del rival se nombran desde tu lado: su mate o su buena jugada no se celebran.
      title = mine ? clsLabel(r) : rivalTitle(i, r); col = 'transparent'; grade = r;
      // La idea corta también sirve al revisar en el celular cuando no cabe el comentario entero.
      if (G.mode !== 'puzzle') brief = briefComment(i, r);
      const b0 = mine ? r.before : 100 - r.before, b1 = mine ? r.after : 100 - r.after;
      delta = Math.round(b0) + ' % → ' + Math.round(b1) + ' %';
      text = coachText(i, r, rIdx);
      show.best = !r.isBest && !!r.bestUci && r.c !== 'excelente';
      show.undo = G.mode === 'play' && !G.over && !THINKING && mine && r.c === 'malo' && i >= G.ucis.length - 2 && live();
    } else if (liveHidden()) { title = 'Jugada registrada'; text = G.comp ? 'Las notas y el análisis estarán disponibles al terminar.' : 'Elegiste ver las notas al final. Las verás cuando termine la partida.'; }
    else if (G.an[i]?.failed || G.an[i + 1]?.failed) { title = 'Sin evaluación'; text = 'El motor no pudo evaluar esta jugada. Puedes reintentar desde la pestaña Análisis.'; }
    else { title = 'Analizando…'; text = 'El motor está evaluando esta jugada.'; }
    if (rIdx >= 0) { const rr = shownCls(rIdx); reply = cap1(lb().opp) + ' respondió ' + fig(G.sans[rIdx]) + (!rr ? '.' : G.an[rIdx + 1]?.over === 'mate' ? ' y te dio mate.' : rr.c === 'malo' ? ': ' + clsLabel(rr).toLowerCase() + '.' : rr.c === 'impreciso' ? ': una imprecisión.' : rr.c === 'maestra' ? ': una jugada brillante.' : ': una buena respuesta.'); }
  }
  show.here = canPlayFromHere();
  setCoachMood(grade, i < 0 || G.snaps[i]?.t === G.me, i >= 0 && G.an[i + 1]?.over === 'mate');
  setText('cBrief', brief);
  setText('cT', title); setText('cS', sub); setText('cD', delta); setText('cTx', text);
  $('cDw').hidden = !delta;
  setText('cRe', reply); $('cRe').hidden = !reply;
  if (grade) {
    const mark = G.id + ':' + i + gradeId(grade);
    if (bd.dataset.mark !== mark) { bd.innerHTML = gradeGlyph(grade); bd.dataset.mark = mark; }
  } else {
    const html = sym || (title === 'Analizando…' || PZBUSY ? '<span class="spin" aria-hidden="true"></span>' : ic(G.study ? 'book' : G.comp ? 'trophy' : G.kind === 'online' ? 'globe' : 'board'));
    if (bd.dataset.mark || bd._html !== html) {
      delete bd.dataset.mark;
      bd.innerHTML = bd._html = html;
    }
  }
  bd.style.background = col || ''; bd.style.color = col === 'var(--teal)' ? 'var(--onPri)' : col ? '#fff' : '';
  $('cDw').title = delta ? 'Tus opciones de ganar antes y después de esta jugada' : '';
  renderCoachNote();
  $('cBest').hidden = !show.best; $('cHere').hidden = !show.here; $('cUndo').hidden = !show.undo; $('cNext').hidden = !show.next; $('cRetry').hidden = !show.retry; $('cSol').hidden = !show.sol;
  const isPr = G.mode === 'puzzle' && G.puz.retry;
  $('cLeavePractice').hidden = !isPr;
  if (show.next) $('cNext').innerHTML = (isPr ? (PRACTICE && PRACTICE.pos < PRACTICE.list.length - 1 ? 'Siguiente error' : 'Terminar repaso') : 'Siguiente ejercicio') + ic('arrow');
  $('cAsk').hidden = !SAMPLE || liveHidden() || G.mode === 'puzzle' || !!G.study;
  $('cAI').hidden = !(AIK === k && SAMPLE) || liveHidden();
}

function keyMoments() {
  const bad = [], great = [];
  for (let i = 0; i < G.ucis.length; i++) {
    const r = shownCls(i);
    if (!r) continue;
    if (r.c === 'malo') bad.push([i, r]); else if (r.c === 'maestra') great.push([i, r]);
  }
  bad.sort((x, y) => y[1].loss - x[1].loss);
  const mineBad = bad.filter(x => x[1].mover === G.me).slice(0, 3), oppBad = bad.filter(x => x[1].mover !== G.me).slice(0, 1);
  return great.slice(0, 3).concat(mineBad, oppBad).sort((x, y) => x[0] - y[0]);
}
let graphFrame = 0, graphDirty = true;
function scheduleGraph(rebuild = true) {
  if (rebuild) graphDirty = true;
  if (graphFrame || PANEL.tab !== 'analisis' || ROUTE !== 'jugar') return;
  graphFrame = requestAnimationFrame(() => {
    graphFrame = 0;
    if (PANEL.tab === 'analisis' && ROUTE === 'jugar') drawGraph();
  });
}
function drawGraph() {
  const svg = $('graph'), W = svg.clientWidth, Hh = svg.clientHeight;
  if (!W || !Hh || !G) return;
  const n = G.ucis.length, me = G.me, small = W < 520, L = 44, R = 14, T = 12, B = 28, hide = liveHidden();
  const x = i => L + (n ? i / n : 0) * (W - L - R), y = p => T + (1 - p / 100) * (Hh - T - B);
  const selected = G.an[G.view], label = G.view ? fig(moveLabel(G.view - 1)) : 'Posición inicial';
  setText('graphPosition', hide || !n ? '' : label + ' · ' + (selected && !selected.failed ? Math.round(winPct(selected.score * me)) + '\u00a0% de probabilidad de ganar' : selected?.failed ? 'Sin evaluación para esta posición' : 'Calculando…'));
  function cursor() {
    const line = $('graphCursor'), dot = $('graphPoint');
    if (!line || !dot) return;
    const cx = x(G.view).toFixed(1);
    line.setAttribute('x1', cx); line.setAttribute('x2', cx);
    if (!selected || selected.failed) { dot.setAttribute('r', '0'); return; }
    const r = G.view && shownCls(G.view - 1);
    const seal = r && (r.c === 'malo' || r.c === 'maestra');
    const size = r && r.mover === me ? (small ? 16 : 18) : (small ? 13 : 15);
    dot.setAttribute('cx', cx); dot.setAttribute('cy', y(winPct(selected.score * me)));
    dot.setAttribute('r', seal ? size / 2 + 3.5 : 5);
  }
  if (!graphDirty) { cursor(); return; }
  graphDirty = false;
  let h = '';
  // Marco completo: líneas a 0, 25, 50, 75 y 100 % de lado a lado; la del 50 % (igualdad) se marca más.
  [0, 25, 50, 75, 100].forEach(p => { h += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(p) + '" y2="' + y(p) + '" class="' + (p === 50 ? 'gMid' : 'gGrid') + '"/>' + (p % 50 ? '' : '<text x="' + (L - 8) + '" y="' + (y(p) + 4) + '" text-anchor="end" class="gt">' + p + '\u00a0%</text>'); });
  const empty = $('graphEmpty');
  empty.textContent = hide ? 'La evaluación se muestra al terminar la partida.' : 'La gráfica se dibuja mientras juegas.';
  empty.hidden = !hide && n > 0;
  $('fig').dataset.empty = String(!empty.hidden);
  if (!empty.hidden) { svg.innerHTML = h; return; }
  const pts = [];
  for (let i = 0; i <= n; i++) if (G.an[i] && !G.an[i].failed) pts.push([i, winPct(G.an[i].score * me)]);
  // Mientras se analiza, cada tramo seguido se dibuja aparte: nunca se unen con una recta posiciones
  // que aún no tienen evaluación. El área va desde el 50 %: dorada si vas ganando, roja si vas perdiendo.
  const runs = [];
  for (const pt of pts) { const run = runs[runs.length - 1]; if (run && pt[0] - run[run.length - 1][0] === 1) run.push(pt); else runs.push([pt]); }
  const mid = y(50).toFixed(1);
  h += '<defs><clipPath id="gUp"><rect x="0" y="0" width="' + W + '" height="' + mid + '"/></clipPath><clipPath id="gDown"><rect x="0" y="' + mid + '" width="' + W + '" height="' + Hh + '"/></clipPath></defs>';
  for (const run of runs) {
    const line = run.map(([i, p], j) => (j ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p).toFixed(1)).join(' ');
    if (run.length > 1) {
      const area = line + ' L' + x(run[run.length - 1][0]).toFixed(1) + ' ' + mid + ' L' + x(run[0][0]).toFixed(1) + ' ' + mid + ' Z';
      h += '<path d="' + area + '" class="gUp" clip-path="url(#gUp)"/><path d="' + area + '" class="gDown" clip-path="url(#gDown)"/>';
      h += '<path d="' + line + '" class="gLine"/>';
    } else h += '<circle cx="' + x(run[0][0]).toFixed(1) + '" cy="' + y(run[0][1]).toFixed(1) + '" r="2" class="gDot"/>';
  }
  // Números de jugada redondos (1, 5, 10, 20…), sin pasarse del ancho.
  const moves = Math.ceil(n / 2), room = small ? 5 : 9, step = [1, 2, 5, 10, 20, 25, 50, 100].find(s => moves / s <= room) || 200;
  for (let mv = 1; mv * 2 - 1 <= n; mv = mv === 1 && step > 1 ? step : mv + step) { const i = mv * 2 - 1; h += '<text x="' + x(i).toFixed(1) + '" y="' + (Hh - 8) + '" text-anchor="middle" class="gt">' + (G.full0 + mv - 1) + '</text>'; }
  h += '<line id="graphCursor" y1="' + T + '" y2="' + (Hh - B) + '" class="gCur"/>';
  let worst = null, seals = '';
  for (let i = 0; i < n; i++) {
    const r = shownCls(i), b = G.an[i + 1];
    if (!r || !b) continue;
    const mine = r.mover === me, cx = x(i + 1), cy = y(winPct(b.score * me));
    if (mine && r.c === 'malo' && r.wloss >= 8 && (!worst || r.wloss > worst.r.wloss)) worst = { r, cx, cy, i };
    if (!mine && r.c !== 'malo' && r.c !== 'maestra') continue;
    // Brillantes y errores llevan su insignia en la gráfica; el resto, un punto de su color.
    if (r.c === 'malo' || r.c === 'maestra') {
      const s = mine ? (small ? 16 : 18) : (small ? 13 : 15);
      seals +='<use href="#nota-' + gradeId(r) + '" class="gSeal" x="' + (cx - s / 2).toFixed(1) + '" y="' + (cy - s / 2).toFixed(1) + '" width="' + s + '" height="' + s + '"><title>' + clsLabel(r) + '</title></use>';
    } else h += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (small ? 4.5 : 5) + '" fill="' + CLS[r.c].col + '" stroke="var(--bg)" stroke-width="2"/>';
  }
  // Si la jugada elegida lleva insignia, el marcador la rodea en vez de taparla.
  h += '<circle id="graphPoint" fill="var(--pan)" stroke="var(--brass)" stroke-width="2.5"/>';
  h += seals;
  if (worst && !small) { const right = worst.cx > W - 140; h += '<text x="' + (worst.cx + (right ? -13 : 13)).toFixed(1) + '" y="' + (worst.cy < T + 30 ? worst.cy + 20 : worst.cy - 10).toFixed(1) + '" text-anchor="' + (right ? 'end' : 'start') + '" class="ga">' + esc(fig(moveLabel(worst.i))) + '</text>'; }
  svg.innerHTML = h;
  cursor();
}

function miniPieces(fen) {
  const cells = [];
  for (const row of fen.split(' ')[0].split('[')[0].replace(/~/g, '').split('/').slice(0, 8)) for (const ch of row) {
    if (ch >= '1' && ch <= '8') for (let k = 0; k < +ch; k++) cells.push(0);
    else { const t = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1; cells.push(ch === ch.toLowerCase() ? -t : t); }
  }
  return cells;
}
const miniPiece = p => p ? '<span class="mp ' + (p > 0 ? 'w' : 'k') + '">' + glyph(p) + '</span>' : '';
function miniBoard(fen, flip, last) {
  const cells = miniPieces(fen), blk = flip === undefined ? fen.split(' ')[1] === 'b' : !!flip;
  let h = '<span class="mini" aria-hidden="true">';
  for (let i = 0; i < 64; i++) {
    const j = blk ? 63 - i : i, r = j >> 3, c = j & 7, p = cells[j];
    const marked = last && last.includes('abcdefgh'[c] + (8 - r));
    h += '<i class="' + ((r + c) & 1 ? 'd' : 'l') + (marked ? ' last' : '') + '">' + miniPiece(p) + '</i>';
  }
  return h + '</span>';
}
// Diagrama de cinco columnas. Solo se mueve la pieza blanca; el peón es un blanco fijo.
const lessons = [
  [2, 16, 4, 'El caballo también puede saltar sobre otras piezas.'],
  [4, 16, 8, 'La torre combina una fila y una columna.'],
  [3, 16, 14, 'El alfil se ha mantenido siempre en el mismo color.'],
  [5, 16, 9, 'La dama combina los movimientos de la torre y el alfil.'],
  [6, 17, 8, 'El rey puede capturar si la casilla de destino está a salvo.'],
  [1, 17, 3, 'El peón avanza de frente, pero solo captura en diagonal.']
];
let lessonIndex = 0, lessonSquare, lessonHint = -1;
const lessonCell = i => 'abcde'[i % 5] + (5 - Math.floor(i / 5));
const lessonAttacked = (i, pawn) => Math.floor(i / 5) === Math.floor(pawn / 5) + 1 && Math.abs(pawn % 5 - i % 5) === 1;
function lessonMoves(from) {
  const [piece, start, goal] = lessons[lessonIndex];
  const moves = [];
  if (from === goal) return moves;
  for (let to = 0; to < 25; to++) {
    if (from === to) continue;
    const x = Math.abs(from % 5 - to % 5), dy = Math.floor(from / 5) - Math.floor(to / 5), y = Math.abs(dy);
    if (piece === 2) { if (x * y === 2) moves.push(to); continue; }
    if (piece === 1) {
      if (to === goal ? x === 1 && dy === 1 : !x && (dy === 1 || (dy === 2 && from === start && from - 5 !== goal))) moves.push(to);
      continue;
    }
    if (piece === 6) {
      if (!lessonAttacked(to, goal) && Math.max(x, y) === 1) moves.push(to);
      continue;
    }
    if ((piece !== 3 && (!x || !y)) || (piece !== 4 && x === y)) {
      const step = (to - from) / Math.max(x, y);
      let i = from + step;
      while (i !== to && i !== goal) i += step;
      if (i === to) moves.push(to);
    }
  }
  return moves;
}
// Busca la primera casilla de un camino corto, incluso si el jugador se desvió.
function lessonStep() {
  const queue = [[lessonSquare, null]], seen = new Set([lessonSquare]);
  for (const [from, first] of queue) {
    for (const to of lessonMoves(from)) {
      if (to === lessons[lessonIndex][2]) return first ?? to;
      if (!seen.has(to)) { seen.add(to); queue.push([to, first ?? to]); }
    }
  }
  return -1;
}
function paintLesson() {
  const [t, , goal] = lessons[lessonIndex], done = lessonSquare === goal;
  const moves = lessonMoves(lessonSquare);
  for (const b of $('lessonBoard').children) {
    const i = +b.dataset.cell, mine = i === lessonSquare, enemy = !done && i === goal;
    const can = moves.includes(i);
    b.classList.toggle('possible', can);
    b.classList.toggle('origin', mine && !done);
    b.classList.toggle('target', enemy);
    b.classList.toggle('marked', i === lessonHint || (done && mine));
    b.tabIndex = mine ? 0 : -1;
    b.setAttribute('aria-label', [lessonCell(i), mine ? PNAME[t] : enemy ? 'peón negro' : '', can ? 'destino posible' : '', i === lessonHint ? 'pista' : ''].filter(Boolean).join(', '));
    b.innerHTML = mine || enemy ? '<span class="mp ' + (mine ? 'w' : 'k') + '">' + glyph(mine ? t : -1) + '</span>' : can ? '<i aria-hidden="true"></i>' : '';
  }
  $('lessonGoal').textContent = done ? '¡Peón capturado!' : 'Captura el peón negro';
  $('lessonHint').hidden = done || !moves.length;
  $('lessonNext').hidden = !done;
  $('lessonNext').firstChild.nodeValue = lessonIndex === lessons.length - 1 ? 'Practicar mates' : 'Siguiente pieza';
}
function loadLesson(i) {
  lessonIndex = i;
  const [t, start] = lessons[i], p = PIECES.find(p => p.t === t);
  lessonSquare = start; lessonHint = -1;
  for (const b of $('pgrid').children) b.setAttribute('aria-pressed', String(+b.dataset.lesson === i));
  $('lessonTitle').innerHTML = p.name + (p.val ? '<small>' + p.val + '</small>' : '');
  $('lessonText').textContent = p.txt;
  $('lessonStatus').textContent = 'Toca un punto para mover. El peón negro no se mueve.';
  paintLesson();
}
function moveLesson(to) {
  const [t, , goal, tip] = lessons[lessonIndex];
  const choices = lessonMoves(lessonSquare);
  if (!choices.length) return;
  const status = $('lessonStatus');
  if (!choices.includes(to)) {
    status.textContent = t === 6 && lessonAttacked(to, goal) ? 'El peón ataca esa casilla. Busca otra ruta.' :
      t === 1 ? 'Avanza en línea recta hasta poder capturar en diagonal.' : 'Elige uno de los puntos del tablero.';
    return;
  }
  lessonSquare = to; lessonHint = -1;
  paintLesson();
  const moves = lessonMoves(to);
  status.textContent = to === goal ? tip : !moves.length ? 'El peón no puede retroceder. Reinicia y captura en diagonal.' : moves.includes(goal) ? 'Ahora puedes capturar el peón.' : 'Busca el siguiente paso hacia el peón.';
  $('lessonBoard').children[to].focus({ preventScroll: true });
}
function renderLearn() {
  $('pgrid').innerHTML = lessons.map(([t], i) => '<button type="button" data-lesson="' + i + '"><span class="mp w">' + glyph(t) + '</span>' + PIECES.find(p => p.t === t).name + '</button>').join('');
  $('lessonBoard').innerHTML = Array.from({ length: 25 }, (_, i) => '<button type="button" data-cell="' + i + '" class="' + (i % 2 ? 'l' : 'd') + '"' + (i % 5 ? '' : ' data-rank="' + lessonCell(i)[1] + '"') + (i < 20 ? '' : ' data-file="' + lessonCell(i)[0] + '"') + '></button>').join('');
  loadLesson(0);
  $('legend').innerHTML = CORDER.map(c => '<li>' + gradeMark({ c }) + '<span><strong>' + CLS[c].label + '.</strong> ' + CLS[c].desc + '</span></li>').join('');
}

// Contactos reales de piezas sobre un tablero (simone_ds, CC0; ver sonidos/).
const CASTLE_GAP = 96;
const recordings = { /*SONIDOS*/ };
const woodBuffers = {}, lastTap = {}, sounding = new Set();
let soundBus = null;
function applyVolume() {
  if (!soundBus) return;
  const level = S.sound ? Math.max(0, Math.min(100, S.volume)) / 100 : 0;
  soundBus.gain.setTargetAtTime(level, AC.currentTime, .006);
  if (!level) stopSounds();
}
function stopSounds(pendingOnly = false) {
  for (const node of sounding) {
    if (pendingOnly && node.when <= AC.currentTime) continue;
    try { node.stop(); } catch (e) {}
    sounding.delete(node);
  }
}
function startSound(node, gain, when) {
  node.connect(gain); gain.connect(soundBus);
  node.when = when;
  node.onended = () => { sounding.delete(node); node.disconnect(); gain.disconnect(); };
  node.start(when);
  sounding.add(node);
}
function tap(group, when, volume, rate = 1) {
  const count = group === 'roce' ? 2 : group === 'jaque' ? 1 : 3;
  let key = group;
  if (count > 1) {
    const prev = lastTap[group];
    const idx = prev == null ? Math.floor(Math.random() * count) : (prev + 1 + Math.floor(Math.random() * (count - 1))) % count;
    lastTap[group] = idx;
    key += idx + 1;
  }
  if (!woodBuffers[key]) {
    const pcm = atob(recordings[key]);
    const buf = AC.createBuffer(1, pcm.length / 2, 24000), data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const n = pcm.charCodeAt(i * 2) + 256 * pcm.charCodeAt(i * 2 + 1);
      data[i] = (n >= 32768 ? n - 65536 : n) / 32768;
    }
    woodBuffers[key] = buf;
  }
  const s = AC.createBufferSource(), g = AC.createGain();
  s.buffer = woodBuffers[key];
  s.playbackRate.value = rate;
  g.gain.value = volume;
  startSound(s, g, when);
}
function woodPlay(kind, t, pc, check) {
  if (kind === 'castle') {
    tap('pieza', t, .66, .95);
    tap(check ? 'jaque' : 'pieza', t + CASTLE_GAP / 1000, .57);
    return;
  }
  if (kind === 'capture') {
    // El contacto con la pieza capturada precede a la llegada a la casilla.
    const first = Math.max(AC.currentTime, t - .058);
    tap('roce', first, .41);
    t = Math.max(t, first + .041);
  }
  const pawn = pc === 1;
  tap(check ? 'jaque' : pawn ? 'peon' : 'pieza', t,
    check ? .85 : kind === 'capture' ? .76 : pawn ? .59 : .68, pc >= 4 ? .95 : 1);
}
function moveSound(terminal = false) {
  const i = G.view - 1, meta = G.meta[i], m = G.moves[i];
  const two = (m >> 17) === 3 && castlePath(m).two;
  const check = !terminal && G.snaps[G.view].chk;
  sfx(two ? 'castle' : meta.cap ? 'capture' : 'move', impactAt, meta.pc, check);
}
function sfx(kind, at = 0, pc = 0, check = false) {
  if (S.sound && (!AC || AC.state === 'closed')) audioInit();
  if (!AC) return;
  try {
    applyVolume();
    if (!S.sound || !S.volume || !soundBus) return;
    const now = performance.now();
    if (AC.state !== 'running') {
      const sn = pieceSnap;
      AC.resume().then(() => {
        if (AC.state === 'running' && pieceSnap === sn && performance.now() < Math.max(now, at) + 120) sfx(kind, at, pc, check);
      }).catch(() => {});
      return;
    }
    // El reloj de audio programa los impactos incluso durante el análisis del motor.
    const latency = Math.min(.08, (AC.baseLatency || 0) + (AC.outputLatency || 0));
    const t = AC.currentTime + Math.max(0, (at - now) / 1000 - latency);
    const note = (freq, duration, volume, delay) => {
      const o = AC.createOscillator(), g = AC.createGain(), start = t + delay;
      o.frequency.value = freq;
      g.gain.setValueAtTime(.0001, start);
      g.gain.exponentialRampToValueAtTime(volume, start + .009);
      g.gain.exponentialRampToValueAtTime(.0001, start + duration);
      startSound(o, g, start); o.stop(start + duration + .01);
    };
    // Ráfaga de ruido filtrado: el pequeño estallido del confeti.
    const pop = (delay, volume) => {
      const len = Math.round(AC.sampleRate * .09), buf = AC.createBuffer(1, len, AC.sampleRate), data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const s = AC.createBufferSource(), bp = AC.createBiquadFilter(), g = AC.createGain(), start = t + delay;
      s.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = .8; g.gain.value = volume;
      s.connect(bp); bp.connect(g); g.connect(soundBus);
      s.when = start;
      s.onended = () => { sounding.delete(s); s.disconnect(); bp.disconnect(); g.disconnect(); };
      s.start(start); sounding.add(s);
    };
    if (kind === 'move' || kind === 'castle' || kind === 'capture') {
      woodPlay(kind, t, pc, check);
    }
    if (kind === 'check') note(784, .23, .038, 0);
    const won = kind === 'end' && G.over?.winner * G.me > 0;
    if (won) {
      // Victoria: el estallido del confeti y una campanita ascendente en do mayor.
      const offset = moveRemaining() / 1000 + .095, top = offset + .05 + 3 * .085;
      pop(offset, .1);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const delay = offset + .05 + i * .085, last = i === 3;
        note(f, last ? 1.15 : .5, .07, delay);
        note(f * 2.003, last ? .5 : .24, .016, delay);
        note(f * 3.01, .12, .006, delay);
      });
      note(1318.5, 1, .01, top + .04);
      note(1567.98, 1, .008, top + .07);
    } else if (kind === 'end' || kind === 'maestra' || kind === 'bad') {
      const win = G.over?.winner * G.me;
      const notes = kind === 'bad' ? [294, 220] : kind === 'maestra' ? [659, 988, 1318] :
        win > 0 ? [392, 494, 587, 784] : win < 0 ? [392, 330, 262] : [392, 523, 392];
      const end = kind === 'end', offset = moveRemaining() / 1000 + (end ? .095 : .055);
      notes.forEach((f, i) => {
        const delay = offset + i * (end ? .096 : .073);
        note(f, end ? .55 : .32, end ? .082 : .062, delay);
        note(f * 2.006, .16, .016, delay);
      });
    } else if (kind === 'low') { note(988, .12, .07, 0); note(988, .1, .05, .16); }
  } catch (e) {}
}
function audioInit() {
  if (!S.sound) { stopSounds(); return; }
  try {
    if (!AC || AC.state === 'closed') {
      AC = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      soundBus = AC.createGain();
      soundBus.gain.value = S.volume / 100;
      soundBus.connect(AC.destination);
    }
    if (AC.state !== 'running') AC.resume().catch(() => {});
  } catch (e) {}
}
let TOASTT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.toggle('top', ROUTE === 'jugar' && G?.mode === 'puzzle'); t.hidden = false; clearTimeout(TOASTT); TOASTT = setTimeout(() => { t.hidden = true; }, 3400); }
// El aviso anterior deja de ser útil al empezar otra acción, sobre todo si tapa una hoja.
document.addEventListener('pointerdown', () => { $('toast').hidden = true; }, { capture: true, passive: true });
function note(text) { NOTE = text; NOTEK = G.view; renderCoach(); }
function say(text) { const el = $('live'); el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30); }

function tcObj(id) { id = normTc(id); return TCS.find(t => t.id === id) || TCS[0]; }
function tcLabel(id) { const t = tcObj(id); return t.base ? t.name + ' ' + TCAT[tcCat(t)] : t.name; }
function initClock() { const t = tcObj(G.tc); G.clock = t.base ? { w: t.base * 1000, b: t.base * 1000, inc: t.inc * 1000, t0: performance.now() } : null; }
const clockRunning = () => !!(G && G.clock && G.mode === 'play' && !G.over);
const localPaused = () => unfinishedLocal(G) && !G.comp && (ROUTE !== 'jugar' || document.hidden);
function syncLocalPlay() {
  if (!G) return;
  if (unfinishedLocal(G) && !G.comp) {
    if (localPaused()) {
      if (G.clock && !G.clock.paused) {
        if (!settleClock()) return;
        G.clock.paused = true;
      }
      clearTimeout(clockTimer);
      saveGame();
      return;
    }
    if (G.clock) { G.clock.t0 = performance.now(); G.clock.paused = false; }
    if (E.turn() !== G.me) engineTurn();
  }
  tick();
  if (!document.hidden) pump();
}
document.addEventListener('visibilitychange', syncLocalPlay);
function settleClock() {
  if (G && G.kind === 'online') {
    // The server owns the clocks: here they only count down for display.
    if (G.clock && G.clock.run && !G.over) { const t = performance.now(), k = E.turn() > 0 ? 'w' : 'b'; G.clock[k] = Math.max(0, G.clock[k] - (t - G.clock.t0)); G.clock.t0 = t; }
    return !G.over;
  }
  if (!clockRunning()) return true;
  const c = G.clock, t = performance.now(), k = E.turn() > 0 ? 'w' : 'b';
  c[k] -= t - c.t0; c.t0 = t;
  if (c[k] > 0) return true;
  c[k] = 0; GEN++; THINKING = false;
  const winner = -E.turn(), pieces = G.snaps[G.ucis.length].b;
  G.over = { reason: 'time', winner: pieces.some(p => p * winner > 0 && Math.abs(p) < 6) ? winner : 0 };
  if (PROMO) resolvePromotion(0);
  finishGame();
  return false;
}
let clockTimer = 0;
function scheduleClock() {
  clearTimeout(clockTimer);
  if (!clockRunning() || localPaused() || (G.kind === 'online' && !G.clock.run)) return;
  // Despertar cuando cambia la cifra visible. El tiempo real se descuenta
  // siempre en settleClock; en línea solo el servidor decide el resultado.
  const c = G.clock, left = c[E.turn() > 0 ? 'w' : 'b'];
  if (left <= 0) return;
  const unit = left > 10000 ? 1000 : 100;
  const elapsed = performance.now() - c.t0;
  const delay = left === 10000 ? 1 : (left % unit || unit);
  clockTimer = setTimeout(tick, Math.max(1, Math.ceil(Math.min(delay, left) - elapsed)));
}
function tick() {
  if (!clockRunning() || localPaused() || !settleClock()) return;
  renderClocks();
}

let analysisTimer = 0;
function pump() {
  clearTimeout(analysisTimer);
  if (!G || idle() || localPaused() || document.hidden || !fullAnalysis(G) || (G.kind === 'online' && !G.over)) return;
  // Al revisar, varias posiciones a la vez (una por Stockfish); durante la partida, una sola.
  if (pump.going.size >= (G.mode === 'play' && !G.over ? 1 : SF.ok ? SF_MAX : 1)) return;
  const n = G.ucis.length, order = [];
  const playing = G.mode === 'play' && !G.over;
  const hinting = WANT_HINT >= 0 && WANT_HINT <= n;
  // En los ejercicios la validación ya tiene su propia búsqueda. Una hipótesis
  // equivocada se deshace enseguida, y no necesita análisis de toda la partida.
  if (G.mode === 'puzzle' && !hinting) return;
  if (!hinting) {
    if (ROUTE !== 'jugar' && !(G.recorded && !G.accDone) && !G.comp) return;
    // Mientras piensa la computadora solo se analiza si sobran núcleos (su búsqueda va en otro).
    if (playing && E.turn() !== G.me && (NOWORKER || !SF_PAR)) return;
    const rest = moveRemaining();
    if (rest || DRAG) { analysisTimer = setTimeout(pump, Math.max(rest, 35)); return; }
  }
  // La jugada que comenta el entrenador va primero: al revisar en la última posición es la tuya (focusIdx),
  // que no es la última jugada si la última fue del rival.
  if ((playing ? live() && !liveHidden() : true) && n) {
    const [focus] = focusIdx();
    order.push(focus, focus + 1);
  }
  if (playing) order.push(n, n - 1);
  if (hinting) order.unshift(WANT_HINT);
  order.push(G.view, G.view - 1, G.view + 1);
  let need = -1;
  for (const i of order) if (i >= 0 && i <= n && !G.an[i] && !pump.going.has(i)) { need = i; break; }
  if (need < 0) for (let i = 0; i <= n; i++) if (!G.an[i] && !pump.going.has(i)) { need = i; break; }
  if (need < 0) return;
  pump.going.add(need);
  const game = G, position = G.snaps[need], pre = G.ucis.slice(0, need);
  const cached = game.variant === 'standard' && game.fen0 === START ? openingEval(pre.join(' ')) : null;
  if (!cached && game.mode !== 'puzzle') sfInit();
  const time = NOWORKER ? 200 : playing && !liveHidden() ? (SF.ok ? 390 : 255) : playing || G.mode === 'puzzle' ? 700 : 450;
  const done = res => {
    pump.going.delete(need);
    if (G === game && G.snaps[need] === position && !G.an[need]) { G.an[need] = res; onAnalyzed(need); }
    analysisTimer = setTimeout(pump, 0);
  };
  const local = () => ana.call({ type: 'analyze', variant: game.variant, fen0: game.fen0, ucis: pre, time, second: true });
  (cached || SF.ok ? sfAnalyze(need, time, cached).catch(local) : local()).then(done, () => done({ failed: true, score: 0, best: '', bestSan: '' }));
  // Si queda otro Stockfish libre, la siguiente posición empieza ya.
  if (cached || pump.going.size > 1 || SF.ok) analysisTimer = setTimeout(pump, 0);
}
pump.going = new Set();
function onAnalyzed(i) {
  for (const j of [i - 1, i]) {
    if (j < 0 || j >= G.ucis.length) continue;
    const had = !!G.cls[j], r = classify(j);
    if (r && !had && r.mover === G.me && G.mode === 'play' && !G.over && live() && !localPaused() && !liveHidden() && j >= G.ucis.length - 2) {
      if (r.c === 'maestra') { sfx('maestra'); toast('Jugada brillante: ' + fig(moveLabel(j))); }
      say('Tu jugada ' + moveLabel(j) + ': ' + clsLabel(r) + '.');
    }
  }
  if (WANT_HINT >= 0 && i === WANT_HINT) { WANT_HINT = -1; if (G.view === i) hint(); }
  const k = G.view;
  if (ROUTE === 'jugar' && !liveHidden()) {
    if (i >= k - 2 && i <= k) { renderBadges(); renderWin(); renderCoach(); }
    renderSheet(i); renderAnalysis();
  } else if (ROUTE !== 'jugar') {
    G.analysisPending = true;
    if (ROUTE === 'ejercicios') renderPracticeCard();
  }
  maybeFinalize();
  if (!$('mEnd').hidden) fillEnd();
  if (REVIEW_WAIT) reviewRetarget();
  saveGame(true);
}

function bookMove() {
  if (G.fen0 !== START || G.variant !== 'standard' || G.ucis.length > 8) return '';
  const c = BOOK[G.ucis.join(' ')];
  if (!c) return '';
  const opts = c.filter(u => findUci(u));
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : '';
}
// Con reloj, la computadora se toma el tiempo de una persona: poco en la apertura y en las jugadas
// forzadas, más en el medio juego y menos cuando le queda poco. Ese tiempo, espera incluida, corre
// en su reloj igual que en el tuyo (applyMove lo descuenta con settleClock).
function cpuPace(book) {
  const c = G.clock;
  if (!c) return liveHidden() ? 360 : 580;
  const rem = E.turn() > 0 ? c.w : c.b, ply = G.ucis.length;
  let ms = rem / 150 + c.inc * .5;
  if (book || ply < 8) ms *= .35;
  else if (ply < 16) ms *= .7;
  if (LEGAL.length <= 1) ms = Math.min(ms, 500);
  ms *= .6 + Math.random() * .8;
  return Math.round(Math.max(300, Math.min(ms, 8000, rem / 25)));
}
function engineTurn() {
  if (G.kind === 'online' || localPaused()) return;
  if (G.mode !== 'play' || G.over || E.turn() === G.me || THINKING) return;
  THINKING = true;
  const gen = GEN, n = G.ucis.length, t0 = performance.now();
  const lv = Object.assign({}, G.eng || LEVELS[G.level]);
  if (G.clock) { const rem = E.turn() > 0 ? G.clock.w : G.clock.b; lv.time = Math.max(150, Math.min(lv.time, rem / 30)); }
  const bk = n < (lv.bookPlies ?? Infinity) ? bookMove() : '';
  const pace = cpuPace(!!bk);
  const p = bk ? Promise.resolve({ uci: bk }) : play.call({ type: 'move', variant: G.variant, fen0: G.fen0, ucis: G.ucis.slice(), level: lv });
  p.catch(() => null).then(res => {
    setTimeout(() => {
      if (gen !== GEN || G.ucis.length !== n || G.over || G.mode !== 'play') return;
      THINKING = false;
      if (localPaused()) { renderCards(); return; }
      const m = res && findUci(res.uci);
      const fallback = m || E.legal()[0];
      if (!m && fallback) toast('El rival usó una jugada de respaldo. Puedes continuar la partida.');
      if (fallback) applyMove(fallback); else renderCards();
    }, Math.max(0, pace - (performance.now() - t0)));
  });
}
function learnNote(m, mover) {
  if (!S.learn) return '';
  const fl = m >> 17, pr = (m >> 14) & 7, mine = mover === G.me;
  if (E.inCheck() && E.turn() === G.me && !G.over && G.mode === 'play') return 'Jaque: tu rey está atacado. Tienes que moverlo, tapar el jaque con otra pieza o capturar a la pieza que ataca.';
  if (fl === 3) return (mine ? 'Enrocaste' : cap1(lb().opp) + ' enrocó') + ': el rey se movió dos casillas y la torre saltó a su lado. Es la forma más rápida de proteger al rey.';
  if (fl === 2) return 'Captura al paso: si un peón avanza dos casillas y pasa junto a un peón rival, este puede capturarlo como si solo hubiera avanzado una. Solo se permite justo en la jugada siguiente.';
  if (pr) return 'Coronación: el peón llegó al final del tablero y se convirtió en ' + (pr === 5 ? 'dama' : PNAME[pr]) + '.';
  return '';
}
function applyMove(m, release) {
  if (!m || G.over || !settleClock()) return false;
  const mover = E.turn(), b0 = G.snaps[G.ucis.length].b, u = E.uci(m);
  pushMove(m);
  G.view = G.ucis.length;
  if (G.clock) {
    if (G.kind !== 'online' || G.clock.run) G.clock[mover > 0 ? 'w' : 'b'] += G.clock.inc;
    G.clock.t0 = performance.now();
    if (G.kind === 'online') G.clock.run = G.ucis.length >= 2;
  }
  SEL = -1; HINTSQ = -1; WANT_HINT = -1; ARROWS = []; NOTE = '';
  LEGAL = E.legal();
  const st = E.status();
  if (st.over && G.mode === 'play' && G.kind !== 'online') G.over = { reason: st.reason, winner: st.winner || 0 };
  const ln = st.over ? '' : learnNote(m, mover);
  if (ln) { NOTE = ln; NOTEK = G.view; }
  say(nameOf(mover) + ': ' + moveWords(u, b0, mover) + (st.over && st.reason === 'mate' ? '. Jaque mate.' : E.inCheck() ? '. Jaque.' : '.'));
  const fast = G.clock && Math.min(G.clock.w, G.clock.b) < 10000;
  renderPosition({ release, fast });
  moveSound(st.over);
  if (G.mode === 'play' && !G.over || G.mode === 'puzzle' && mover !== G.me) saveGame();
  if (G.mode === 'play') { if (G.over) finishGame(); else if (E.turn() !== G.me) engineTurn(); }
  if (!G.over && G.mode !== 'puzzle') pump();
  return true;
}
function userMove(m, release) {
  if (!canMove() || !LEGAL.includes(m)) return;
  const u = E.uci(m), ply = G.ucis.length;
  if (!applyMove(m, release)) return;
  if (G.kind === 'online') { netSend({ t: 'move', id: G.online.id, uci: u, ply }); renderOnlineBar(); }
  if (G.mode === 'puzzle') { if (G.puz.retry) practiceCheck(); else puzzleCheck(); }
}
function puzzleCheck() {
  const P = G.puz, st = E.status(), game = G, k = G.ucis.length;
  if (st.over && st.reason === 'mate') { P.solved = true; PZ.add(P.id); savePz(); markDay(); sfx('maestra'); toast('Resuelto. Bien hecho.'); say('Jaque mate. Ejercicio resuelto.'); render(); saveGame(); return; }
  if (P.left <= 1) { puzzleWrong(k); return; }
  PZBUSY = true; note('Comprobando tu jugada…'); renderCards();
  ana.call({ type: 'analyze', variant: G.variant, fen0: G.fen0, ucis: G.ucis.slice(), time: 650 }).then(res => {
    if (G !== game || G.ucis.length !== k) return;
    if (res.mate && Math.sign(res.mate) === G.me && Math.abs(res.mate) <= P.left - 1 && res.best) {
      P.left--;
      note('Bien visto. Ahora responde ' + lb().opp + '…');
      setTimeout(() => {
        if (G !== game) return;
        const d = findUci(res.best);
        PZBUSY = false;
        if (d) applyMove(d);
        else { P.left++; puzzleWrong(k); return; }
        note('Tu turno: da jaque mate en ' + P.left + '.');
        renderCards();
      }, 650);
    } else { PZBUSY = false; puzzleWrong(k); }
  }, () => { if (G === game) { PZBUSY = false; puzzleWrong(k); } });
}
function puzzleWrong(k) {
  const game = G;
  G.puz.tries++;
  sfx('bad');
  note(E.inCheck() ? 'Es jaque, pero el rey todavía puede escapar. Inténtalo de nuevo.' : 'Esa jugada no da jaque mate. Inténtalo de nuevo.');
  PZBUSY = true; renderCards();
  setTimeout(() => {
    if (G !== game) return;
    while (G.ucis.length >= k && G.ucis.length > 0 && G.ucis.length > (G.puz.n - G.puz.left) * 2) popMove();
    G.view = G.ucis.length; LEGAL = E.legal(); PZBUSY = false; NOTEK = G.view;
    render(); saveGame();
  }, 1100);
}
function startPuzzle(pid) {
  if (compBusy()) return;
  const p = PUZ.find(x => x.id === pid);
  if (!p) return;
  const side = p.fen.split(' ')[1] === 'b' ? -1 : 1;
  setup(newG({ kind: 'puzzle', mode: 'puzzle', fen0: p.fen, me: side, flip: side < 0, id: 'pz-' + p.id, level: S.level, puz: { id: p.id, n: p.n, left: p.n, tries: 0, solved: false, title: p.title, tip: p.tip } }), []);
  render(); saveGame();
  scrollToBoard();
}
function nextPuzzleId() {
  const cur = G.mode === 'puzzle' ? PUZ.findIndex(p => p.id === G.puz.id) : -1;
  for (let k = 1; k <= PUZ.length; k++) { const p = PUZ[(cur + k) % PUZ.length]; if (!PZ.has(p.id)) return p.id; }
  return PUZ[(cur + 1) % PUZ.length].id;
}
function nextPuzzle() { startPuzzle(nextPuzzleId()); }
function savePz() { save('ajz-pz', [...PZ]); dbWrite('puzzles', { solved: [...PZ] }); renderRailSolved(); }
// Confeti discreto al ganar: una ráfaga corta desde el centro del tablero, con los colores de la app.
function confetti() {
  const frame = $('frame'), r = frame && frame.getBoundingClientRect();
  if (reducedMotion() || document.hidden || ROUTE !== 'jugar' || !r || !r.width || r.bottom < 0 || r.top > innerHeight) return;
  const W = document.documentElement.clientWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.className = 'confeti'; cv.setAttribute('aria-hidden', 'true');
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = ['#e9c46a', '#f6e7c8', '#ffffff', '#b98cff', '#4fd08b'];
  const s = Math.max(.7, Math.min(1.5, r.width / 480)), ox = r.left + r.width / 2, oy = r.top + r.height * .45;
  const parts = Array.from({ length: isPhone() ? 34 : 48 }, (_, i) => {
    const a = (-90 + (Math.random() - .5) * 110) * Math.PI / 180, v = (9 + Math.random() * 6) * s;
    return { x: ox + (Math.random() - .5) * 36 * s, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      w: (5 + Math.random() * 4) * s, h: (2.6 + Math.random() * 1.6) * s, round: Math.random() < .25,
      rot: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, spin: Math.random() * 6.3, vs: .1 + Math.random() * .16, c: colors[i % colors.length] };
  });
  const t0 = performance.now(), life = 2300;
  let last = t0;
  const step = now => {
    const t = now - t0, dt = Math.min(2.5, (now - last) / 16.67);
    last = now;
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = t > life - 700 ? Math.max(0, (life - t) / 700) : 1;
    for (const p of parts) {
      p.vx *= Math.pow(.955, dt);
      p.vy = p.vy * Math.pow(.94, dt) + .22 * s * dt;
      p.spin += p.vs * dt; p.rot += p.vr * dt;
      p.x += (p.vx + Math.sin(p.spin) * .7 * s) * dt; p.y += p.vy * dt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.h * .75, 0, 6.29); ctx.fill(); }
      else { ctx.scale(1, Math.cos(p.spin)); ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      ctx.restore();
    }
    if (t < life && cv.isConnected) requestAnimationFrame(step); else cv.remove();
  };
  requestAnimationFrame(step);
}
function finishGame(silent) {
  if (G.mode !== 'play' || G.recorded || !G.over) return;
  if (!$('mGame').hidden || !$('mOpts').hidden) closeModals(true);
  G.recorded = true;
  if (!silent) sfx('end');
  if (!silent && G.over.winner && G.over.winner === G.me) setTimeout(confetti, moveRemaining() + 95);
  // Hasta que aparezca el resultado, el celular conserva la barra de la partida (el tablero no se mueve).
  if (!silent) G.endPending = true;
  NOTE = '';
  if (G.comp?.type === 'placement' && Math.ceil(G.ucis.length / 2) < PLACEMENT_MOVES) G.comp.skipped = true;
  saveGame();
  compFinish();
  if (G.ucis.length) {
    const r = !G.over.winner ? 'd' : G.over.winner === G.me ? 'w' : 'l';
    if (G.kind !== 'online') {
      ST.played++; ST[r]++; ST.lv[G.level][r]++; ST.hints += G.hints;
      ST.streak = r === 'w' ? Math.max(1, ST.streak + 1) : r === 'l' ? Math.min(-1, ST.streak - 1) : 0;
    }
    H = [{ id: G.id, variant: G.variant, fen0: G.fen0, date: G.date, me: G.me, level: G.level, tc: G.tc, res: !G.over.winner ? '1/2-1/2' : G.over.winner > 0 ? '1-0' : '0-1', reason: G.over.reason, ucis: G.ucis.join(' '), acc: null, op: openingName(), cmp: G.comp ? G.comp.type : '', riv: G.comp && G.comp.rival ? G.comp.rival.name : '', d: G.comp && G.comp.delta != null ? G.comp.delta : null }].concat(H.filter(h => h.id !== G.id)).slice(0, 30);
    if (G.kind === 'online') {
      const { name, av, col, pic, id } = G.online.opp;
      Object.assign(H[0], { cmp: 'online', riv: name, avatar: { av, col, pic, id }, d: typeof G.online.delta === 'number' ? G.online.delta : null, rated: G.online.rated });
    }
    markDay(); persistStats();
    if (G.comp?.type === 'placement' && !RT) renderRanked();
  }
  say(G.over.winner ? (G.over.winner === G.me ? 'Ganaste ' : 'Ganó ' + lb().opp + ' ') + reasonText(G.over) + '.' : 'Tablas ' + reasonText(G.over) + '.');
  saveGame();
  maybeFinalize();
  render();
  pump();
  const game = G;
  if (!silent) setTimeout(() => {
    game.endPending = false;
    if (G !== game) return;
    if (live() && ROUTE === 'jugar' && $('mEnd').hidden && !document.querySelector('.modal:not([hidden])')) openEnd();
    updateChrome();
  }, moveRemaining() + (reducedMotion() ? 380 : 600));
}
function maybeFinalize() {
  if (!G.recorded || G.accDone || !allAnalyzed()) return;
  G.accDone = true;
  const sm = statsFor(G.me), h = H.find(x => x.id === G.id);
  if (h && h.acc == null && sm.acc != null) {
    h.acc = Math.round(sm.acc);
    ST.best = Math.max(ST.best, h.acc);
    ST.maestras += sm.cnt.maestra;
  }
  if (G.comp?.type === 'placement' && !G.comp.done && !G.comp.skipped) { placementDone(sm.acc); if (h && G.comp.done) h.est = G.comp.est; }
  persistStats(); saveGame();
}
function undo() {
  if (G.mode === 'puzzle') { if (G.puz.retry) { if (PRACTICE && !G.puz.solved) practiceLoad(); return; } startPuzzle(G.puz.id); return; }
  if (G.comp && !G.over) { toast('En esta partida no se puede deshacer.'); return; }
  if (G.mode !== 'play' || G.over) { toast('Solo puedes deshacer durante una partida en curso.'); return; }
  if (THINKING) { toast('Espera a que ' + lb().opp + ' termine su jugada.'); return; }
  if (!G.ucis.length) return;
  if (E.turn() === G.me) popMove();
  if (G.ucis.length && E.turn() !== G.me) popMove();
  G.view = G.ucis.length; SEL = -1; ARROWS = []; HINTSQ = -1; WANT_HINT = -1; NOTE = '';
  LEGAL = E.legal();
  if (G.clock) G.clock.t0 = performance.now();
  render(); saveGame(); pump();
  say('Jugada deshecha. Tu turno.');
  if (E.turn() !== G.me) engineTurn();
}
let RESIGNT = 0;
let CONFIRM = '';
function clearResign() {
  if (!RESIGNT) return;
  clearTimeout(RESIGNT); RESIGNT = 0; CONFIRM = '';
  $('bResign').classList.remove('confirm'); $('bDraw').classList.remove('confirm');
  $('bResign').innerHTML = ic('flag') + '<span>' + (G && G.kind === 'online' && G.ucis.length < 2 ? 'Anular partida' : 'Rendirse') + '</span>';
  $('bDraw').innerHTML = ic('half') + '<span>Ofrecer tablas</span>';
}
function armConfirm(kind) {
  clearResign();
  CONFIRM = kind;
  const abort = G.kind === 'online' && G.ucis.length < 2;
  const yes = kind === 'resign' ? $('bResign') : $('bDraw'), no = kind === 'resign' ? $('bDraw') : $('bResign');
  yes.innerHTML = ic('check') + '<span>' + (kind === 'resign' ? (abort ? '¿Anular? Sí' : '¿Rendirte? Sí') : '¿Tablas? Sí') + '</span>';
  yes.classList.add('confirm');
  no.innerHTML = ic('close') + '<span>No</span>';
  RESIGNT = setTimeout(clearResign, 4000);
  yes.focus({ preventScroll: true });
}
function resign(confirmed) {
  if (G.mode !== 'play' || G.over || !settleClock()) return;
  if (confirmed !== true) {
    if (CONFIRM === 'draw') { clearResign(); return; }
    if (CONFIRM !== 'resign') { armConfirm('resign'); return; }
  }
  clearResign();
  if (G.kind === 'online') { netSend(G.ucis.length < 2 ? { t: 'abort', id: G.online.id } : { t: 'resign', id: G.online.id }); return; }
  GEN++; THINKING = false;
  G.over = { reason: 'resign', winner: -G.me };
  finishGame();
}
function offerDraw(confirmed) {
  if (G.mode !== 'play' || G.over || !settleClock()) return;
  if (confirmed !== true) {
    if (CONFIRM === 'resign') { clearResign(); return; }
    if (CONFIRM !== 'draw') { armConfirm('draw'); return; }
  }
  clearResign();
  if (G.kind === 'online') {
    if (G.online.drawOffered) { netSend({ t: 'draw', id: G.online.id, action: 'accept' }); return; }
    if (G.online.drawSent) return;
    if (netSend({ t: 'draw', id: G.online.id, action: 'offer' })) { G.online.drawSent = true; renderOnlineBar(); toast('Ofreciste tablas a ' + lb().opp + '.'); }
    return;
  }
  if (THINKING) { toast('Espera a que ' + lb().opp + ' juegue.'); return; }
  const a = G.an[G.ucis.length];
  if (!a) { toast(cap1(lb().opp) + ' está evaluando la posición. Inténtalo en un momento.'); pump(); return; }
  const eng = winPct(a.score * -G.me);
  if (eng <= 53 && G.ucis.length >= 20) { G.over = { reason: 'agreement', winner: 0 }; toast(cap1(lb().opp) + ' acepta las tablas.'); finishGame(); }
  else toast(cap1(lb().opp) + (G.comp ? ' rechaza las tablas.' : eng > 53 ? ' rechaza las tablas: cree que va mejor.' : ' prefiere jugar un poco más antes de aceptar tablas.'));
}
let lastStep = -Infinity;
function setView(k, anim) {
  k = Math.max(0, Math.min(G.ucis.length, k));
  if (k === G.view) return;
  const fwd = k === G.view + 1, now = performance.now();
  G.view = k; SEL = -1; ARROWS = []; HINTSQ = -1; WANT_HINT = -1;
  renderPosition(fwd && anim !== false && { fast: now - lastStep < 220 }, true);
  if (fwd && (anim !== false || now - lastStep > 90)) moveSound();
  lastStep = now;
  saveGame(true);
  pump();
}
function hint() {
  if (G.comp && !G.over && G.mode === 'play') { toast('En esta partida no hay pistas: juega como en un torneo.'); return; }
  const k = G.view, isLive = (G.mode === 'play' && !G.over || G.mode === 'puzzle') && k === G.ucis.length;
  if (G.mode === 'puzzle' && G.puz.solved) { note('Ya resolviste este ejercicio.'); return; }
  if (isLive && E.turn() !== G.me) { toast(G.mode === 'puzzle' ? 'Espera la respuesta del rival.' : 'Es el turno ' + lb().de + '.'); return; }
  if (PZBUSY) return;
  const a = G.an[k];
  if (!a) { WANT_HINT = k; note('Buscando la mejor jugada…'); pump(); return; }
  if (!a.best) { note(a.over ? 'La partida ya terminó en esta posición.' : 'No hay pista disponible aquí.'); return; }
  const words = moveWords(a.best, G.snaps[k].b, G.snaps[k].t);
  HINTSQ = isLive ? nameSq(a.best.slice(0, 2)) : -1;
  ARROWS = [{ u: a.best, c: 'hint' }];
  if (isLive) G.hints++;
  note((isLive ? 'Pista: ' : 'Mejor jugada aquí: ') + fig(a.bestSan) + (words ? ', ' + words + '.' : '.'));
  renderBoard();
}
function threat() {
  if (G.comp && !G.over && G.mode === 'play') { toast('En esta partida no hay ayudas: juega como en un torneo.'); return; }
  const k = G.view, sn = G.snaps[k];
  if (sn.chk) { note('Hay jaque: la amenaza ya está sobre el tablero. Primero hay que salir del jaque.'); return; }
  if (G.an[k] && G.an[k].over) { note('La partida terminó en esta posición.'); return; }
  note('Buscando la amenaza…');
  const id = G.id, runner = THINKING ? ana : play;
  runner.call({ type: 'analyze', variant: G.variant, fen0: G.fen0, ucis: G.ucis.slice(0, k), time: 500, threat: true }).then(res => {
    if (!G || G.id !== id || G.view !== k) return;
    if (!res.threat) { note('No hay una amenaza clara.'); return; }
    const who = -sn.t;
    let t = (who === G.me ? 'Tu amenaza: ' : 'Amenaza ' + lb().de + ': ') + fig(res.threatSan);
    if (res.threatMate) t += ', con ataque de mate.'; else if (res.threatCap && res.threatGain >= 100) t += ', que gana ' + (who === G.me ? 'su ' : 'tu ') + PNAME[res.threatCap] + '.'; else t += '.';
    if (who !== G.me) t += ' Piensa cómo evitarla antes de mover.';
    ARROWS = [{ u: res.threat, c: 'threat' }]; HINTSQ = -1;
    note(t); renderBoard();
  }, () => note('No se pudo calcular la amenaza.'));
}
function showBest() {
  const [i] = focusIdx(), r = classify(i);
  if (!r || !r.bestUci) return;
  if (G.view !== i) { G.view = i; SEL = -1; HINTSQ = -1; render(); }
  ARROWS = [{ u: r.bestUci, c: 'best' }];
  const words = moveWords(r.bestUci, G.snaps[i].b, r.mover);
  note('Esta era la mejor jugada: ' + fig(r.best) + (words ? ', ' + words + '.' : '.') + (G.mode === 'play' && !G.over ? ' Toca el tablero para volver a la partida.' : ''));
  renderBoard();
}
function canPlayFromHere() {
  if (parkedGame()) return false;
  if (G.mode === 'review') return !live() || !G.over;
  return G.mode === 'play' && G.over && !live();
}
function playFromHere() {
  if (!canPlayFromHere()) return;
  const k = G.view, ucis = G.ucis.slice(0, k), an = G.an.slice(0, k + 1), turn = G.snaps[k].t;
  if (live() && E.status().over) { toast('La posición es final. Retrocede una jugada para continuar desde ahí.'); return; }
  if (!$('mGame').hidden) closeModals(true);
  setup(newG({ kind: 'play', mode: 'play', variant: G.variant, fen0: G.fen0, me: turn, level: S.level, tc: 'none', flip: turn < 0 }), ucis);
  G.an = an;
  const st = E.status();
  if (st.over) G.over = { reason: st.reason, winner: st.winner || 0 };
  render(); saveGame(); pump();
  toast('Juegas con ' + colName(turn) + ' contra la computadora desde esta posición.');
  scrollToBoard();
}

const boardEl = $('board'), ghost = $('ghost');
function sqFromPt(x, y, r = boardEl.getBoundingClientRect()) { const s = r.width / 8; const col = Math.floor((x - r.left) / s), row = Math.floor((y - r.top) / s); return !s || col < 0 || col > 7 || row < 0 || row > 7 ? -1 : sqOf(row, col); }
function activateSquare(sq, pointer) {
  if (idle()) {
    if (!pointer) $('bQuickStart').focus({ preventScroll: true });
    return;
  }
  if ((G.mode === 'play' && !G.over || G.mode === 'puzzle') && !live()) { setView(G.ucis.length, false); say('Posición actual.'); return; }
  if (!canMove()) {
    if (G.mode === 'review') {
      if (parkedGame()) toast('Tienes una partida en pausa. Puedes retomarla en Inicio.');
      else if (!canPlayFromHere()) toast('Retrocede una jugada para continuar desde otra posición.');
      else if (G.study && PANEL.tab === 'analisis') toast('Pulsa «Jugar desde aquí» para continuar contra la computadora.');
      else toast('En la pestaña Partida, pulsa «Jugar desde aquí».');
    } else if (THINKING) toast(cap1(lb().opp) + ' está pensando…');
    return;
  }
  if (DROP) {
    const dm = LEGAL.find(x => (x >> 17) === 4 && (x & 127) === DROP && ((x >> 7) & 127) === sq);
    DROP = 0;
    if (dm) { userMove(dm); return; }
    renderBoard(); renderCards();
    if (!E.piece(sq)) return;
  }
  if (SEL >= 0 && sq !== SEL && targetsOf(SEL).has(sq)) { attempt(SEL, sq); return; }
  const p = E.piece(sq);
  if (p && (p > 0) === (G.me > 0)) {
    const was = SEL === sq;
    if (was && !pointer) { SEL = -1; renderBoard(); say('Selección cancelada.'); return; }
    SEL = sq;
    if (pointer) {
      DRAG = { from: sq, x: pointer.clientX, y: pointer.clientY, id: pointer.pointerId, moved: false, was, touch: pointer.pointerType === 'touch' };
      try { boardEl.setPointerCapture(pointer.pointerId); } catch (err) {}
      pointer.preventDefault();
    }
    const t = Math.abs(p);
    if (S.learn && !TIPSEEN.has(t)) { TIPSEEN.add(t); const P = PIECES.find(x => x.t === t); NOTE = P.name + ': ' + P.txt.charAt(0).toLowerCase() + P.txt.slice(1); NOTEK = G.view; renderCoachNote(); }
    const targets = targetsOf(sq);
    if (pointer) DRAG.targets = targets;
    if (!targets.size && !was) note('Esa pieza no tiene jugadas posibles ahora mismo.');
    if (!pointer) say(E.sqName(sq) + ' seleccionada. ' + (targets.size ? 'Destinos legales: ' + Array.from(targets, to => E.sqName(to)).join(', ') + '.' : 'No tiene jugadas legales.'));
    renderBoard();
  } else if (SEL >= 0) { SEL = -1; renderBoard(); }
  else if (p && S.learn) note('Esa pieza es ' + lb().de + '. Tú mueves las ' + colName(G.me) + '.');
}
boardEl.addEventListener('pointerdown', e => {
  if (!G || DRAG || !e.isPrimary || e.button !== 0) return;
  const rect = boardEl.getBoundingClientRect(), sq = sqFromPt(e.clientX, e.clientY, rect);
  if (sq < 0) return;
  if (!idle()) audioInit();
  const [r, c] = rc(sq);
  focusSquare(r * 8 + c, e.pointerType === 'touch');
  activateSquare(sq, e);
  if (DRAG) DRAG.rect = rect;
});
boardEl.addEventListener('keydown', e => {
  const cell = e.target.closest('.sq');
  if (!cell || e.altKey || e.ctrlKey || e.metaKey) return;
  const index = +cell.dataset.cell, row = index >> 3, col = index & 7;
  const moves = { ArrowUp: row > 0 ? index - 8 : index, ArrowDown: row < 7 ? index + 8 : index, ArrowLeft: col > 0 ? index - 1 : index, ArrowRight: col < 7 ? index + 1 : index, Home: row * 8, End: row * 8 + 7 };
  if (e.key in moves) {
    e.preventDefault(); e.stopPropagation();
    focusSquare(moves[e.key]);
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!idle()) audioInit();
    activateSquare(sqOf(row, col));
  } else if (e.key === 'Escape' && SEL >= 0) {
    e.stopPropagation();
    resetDrag(); SEL = -1; renderBoard(); say('Selección cancelada.');
  }
});
function dragPoint(d, e) {
  const { left, top, width } = d.rect, s = width / 8;
  const x = (e.clientX - left) / s - .5, y = (e.clientY - top) / s - .5;
  const scale = reducedMotion() ? 1 : d.touch ? 1.22 : 1.08;
  return { x, y: d.touch ? Math.max(0, y - Math.min(.68, 30 / s)) : y, scale };
}
function markTarget(d, sq) {
  const [r, c] = rc(sq);
  const target = d.targets.has(sq) ? boardCells[r * 8 + c] : null;
  if (target === d.target) return;
  if (d.target) d.target.style.outline = d.target.style.outlineOffset = '';
  if (target) {
    target.style.outline = '3px solid light-dark(#753c12,#145746)';
    target.style.outlineOffset = '-3px';
  }
  d.target = target;
}
function resetDrag() {
  const d = DRAG;
  if (!d) return;
  DRAG = null;
  markTarget(d, -1);
  ghost.style.display = 'none';
  boardPieces[d.from]?.classList.remove('drag');
  if (boardEl.hasPointerCapture(d.id)) boardEl.releasePointerCapture(d.id);
}
boardEl.addEventListener('pointermove', e => {
  const d = DRAG;
  if (!d || e.pointerId !== d.id) return;
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 6 : 3)) return;
    if (!d.rect.width) { resetDrag(); return; }
    d.moved = true;
    const p = E.piece(d.from);
    ghost.innerHTML = '<div class="pc ' + (p > 0 ? 'w' : 'k') + '">' + glyph(p) + '</div>';
    ghost.style.display = 'block';
    boardPieces[d.from].classList.add('drag');
  }
  const point = dragPoint(d, e);
  ghost.style.transform = pose(point.x, point.y, point.scale);
  markTarget(d, sqFromPt(e.clientX, e.clientY, d.rect));
});
function endDrag(e, cancel) {
  const d = DRAG;
  if (!d || e.pointerId !== d.id) return;
  resetDrag();
  if (cancel || !canMove()) return;
  if (d.moved && !d.touch) d.rect = boardEl.getBoundingClientRect();
  const sq = sqFromPt(e.clientX, e.clientY, d.rect);
  if (sq !== d.from && d.targets.has(sq)) {
    const [r, c] = rc(sq);
    focusSquare(r * 8 + c, d.touch);
    attempt(d.from, sq, dragPoint(d, e));
  } else if (d.moved && d.rect.width && !reducedMotion() && ghost.animate) {
    const [r, c] = rc(d.from), p = dragPoint(d, e);
    glide(boardPieces[d.from], p.x - c, p.y - r, 95, 0, p.scale);
  } else if (!d.moved && d.was) { SEL = -1; renderBoard(); }
}
window.addEventListener('blur', resetDrag);
window.addEventListener('resize', resetDrag);
boardEl.addEventListener('pointerup', e => endDrag(e, false));
boardEl.addEventListener('pointercancel', e => endDrag(e, true));
boardEl.addEventListener('lostpointercapture', e => endDrag(e, true));
function attempt(from, to, release) {
  const ms = LEGAL.filter(m => (m & 127) === from && ((m >> 7) & 127) === to && (m >> 17) !== 4);
  if (!ms.length) return;
  if (ms.length > 1) { askPromo(ms); return; }
  userMove(ms[0], release);
}

function pgnText() {
  const d = new Date(G.date), date = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  const lv = LEVELS[G.level].name;
  const res = G.over ? (!G.over.winner ? '1/2-1/2' : G.over.winner > 0 ? '1-0' : '0-1') : '*';
  const opp = G.kind === 'play' && !G.title && !G.comp?.rival ? 'Computadora (' + lv + ')' : lb().oppCard.replace(/["\\]/g, '\\$&');
  const player = G.study ? 'Blancas' : 'Jugador';
  let h = '[Event "' + (G.study ? G.title : 'JaqueChess') + '"]\n[Site "jaquechess.com"]\n[Date "' + date + '"]\n[White "' + (G.me > 0 ? player : opp) + '"]\n[Black "' + (G.me > 0 ? opp : player) + '"]\n[Result "' + res + '"]\n';
  if (G.variant !== 'standard') h += '[Variant "' + VARS[G.variant].pgn + '"]\n';
  if (G.fen0 !== START || G.variant === 'chess960') h += '[SetUp "1"]\n[FEN "' + G.fen0 + '"]\n';
  const op = openingName();
  if (op) h += '[Opening "' + op + '"]\n';
  let mv = '';
  for (let i = 0; i < G.ucis.length; i++) {
    if (G.snaps[i].t > 0) mv += G.full0 + Math.floor((i + (G.snaps[0].t < 0 ? 1 : 0)) / 2) + '. ';
    else if (i === 0) mv += G.full0 + '... ';
    if (G.study) { mv += G.sans[i] + ' {' + G.study[i + 1] + '}\n'; continue; }
    const r = shownCls(i);
    mv += G.sans[i] + (!r ? '' : r.c === 'maestra' ? '!!' : r.c === 'impreciso' ? '?!' : r.c === 'malo' ? (gradeId(r) === 'grave' ? '??' : '?') : '') + ' ';
  }
  return h + '\n' + mv + res + '\n';
}
function copyPGN() {
  const txt = pgnText(), out = $('pgnOut');
  const fallback = () => { out.hidden = false; out.value = txt; out.focus(); out.select(); toast('Selecciona el texto y cópialo.'); };
  try { navigator.clipboard.writeText(txt).then(() => toast('Partida copiada en formato PGN.'), fallback); } catch (e) { fallback(); }
}
function downloadPGN() {
  const d = new Date(G.date), name = 'jaquechess-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.pgn';
  const data = pgnText();
  if (DL) {
    Promise.resolve().then(() => DL.save({ filename: name, data })).then(
      () => toast('Partida guardada en formato PGN.'),
      e => { if (e?.code !== 'declined') toast('No se pudo descargar. Usa «Copiar partida».'); }
    );
    return;
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/x-chess-pgn;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Descarga PGN iniciada.');
}
function importPGN() {
  if (compBusy()) return;
  const err = $('impErr'), r = parsePGN($('impTxt').value);
  if (!r.ok) { err.textContent = r.err; err.hidden = false; $('impTxt').setAttribute('aria-invalid', 'true'); return; }
  err.hidden = true; $('impTxt').removeAttribute('aria-invalid');
  setup(newG({ kind: 'import', mode: 'review', variant: r.variant, fen0: r.fen, me: S.imp === 'b' ? -1 : 1, level: 'medio', title: 'Partida importada', flip: S.imp === 'b' }), r.ucis);
  { const st = E.status(); if (st.over) G.over = { reason: st.reason, winner: st.winner || 0 }; else if (r.result) G.over = { reason: 'pgn', winner: r.result === '1-0' ? 1 : r.result === '0-1' ? -1 : 0 }; }
  render(); saveGame(); pump();
  const count = Math.ceil(r.ucis.length / 2);
  toast(count ? 'Partida importada: ' + count + (count === 1 ? ' jugada.' : ' jugadas.') + (fullAnalysis(G) ? ' Analizando…' : '') : 'Posición importada.');
  scrollToBoard();
}
function openHistory(id, ply) {
  if (compBusy()) return;
  const h = H.find(x => x.id === id);
  if (!h) return;
  const moves = h.ucis.split(' ').filter(Boolean), fen0 = h.fen0 || START;
  try { replaySession(h); } catch (e) { toast('No se pudo reconstruir esta partida del historial.'); return; }
  const pending = !RT && h.cmp === 'placement' && h.est == null && Math.ceil(moves.length / 2) >= PLACEMENT_MOVES;
  setup(newG({ kind: 'play', mode: 'review', title: h.riv, variant: h.variant, fen0, me: h.me, level: h.level, tc: h.tc, id: h.id, date: h.date, over: { reason: h.reason, winner: h.res === '1-0' ? 1 : h.res === '0-1' ? -1 : 0 }, recorded: true, accDone: !pending && h.acc != null, comp: pending ? { type: 'placement', done: false } : null, flip: h.me === -1 }), moves);
  G.view = Number.isInteger(ply) && ply >= 0 && ply < moves.length ? ply : Math.min(1, moves.length);
  render(); saveGame(); pump(); scrollToBoard();
}
function newPlay(o) {
  const me = o.me === -1 ? -1 : 1;
  setup(newG({ kind: 'play', mode: 'play', me, variant: o.variant || S.variant, level: o.level || S.level, tc: o.tc || 'none', flip: me < 0 }), []);
  initClock();
  render(); saveGame(); pump();
  if (E.turn() !== G.me) engineTurn();
}
function savedGame(candidate) {
  if (!candidate?.id || !Object.hasOwn(LB, candidate.kind) || !Array.isArray(candidate.ucis)) return null;
  // La conexión solo se restablece desde el servidor. Una partida terminada
  // se recupera como revisión, incluso con el formato antiguo sin rival.
  if (candidate.kind === 'online') {
    if (!candidate.over) return null;
    const h = H.find(h => h.id === candidate.id);
    return { ...candidate, kind: 'play', mode: 'review', title: h?.riv || 'Rival en línea', clock: null };
  }
  if (candidate.mode === 'puzzle') return PUZ.some(p => p.id === candidate.puz?.id) ? candidate : null;
  if (candidate.mode === 'review') return candidate;
  if (candidate.mode === 'play' && (candidate.ucis.length || candidate.comp || candidate.clock || candidate.v >= 3)) return candidate;
  return null;
}
function resumeGame() {
  if (!savedSession) return;
  try { restore(savedSession); }
  catch (e) {
    savedSession = null;
    setup(newG({ mode: 'idle', me: lobbyMe() }), []);
    render();
    $('bQuickStart').focus({ preventScroll: true });
    toast('No se pudo recuperar la partida. Puedes empezar otra.');
    return;
  }
  if (G.mode === 'play' && G.over && !G.recorded) finishGame(true);
  if (G.recorded) maybeFinalize();
  render(); saveGame(); pump();
  if (G.mode === 'play' && !G.over && E.turn() !== G.me) engineTurn();
  scrollToBoard(); focusSquare(boardCursor);
}

function startConfiguredGame() {
  const me = S.color === 'r' ? (Math.random() < 0.5 ? 1 : -1) : S.color === 'b' ? -1 : 1;
  const variant = S.variant;
  S.variant = 'standard';
  newPlay({ me, variant, level: S.level, tc: S.tc });
  const [row, col] = rc(nameSq(me > 0 ? 'e2' : 'e7'));
  scrollToBoard();
  focusSquare(row * 8 + col);
  say(me > 0 ? 'Partida iniciada. Juegas con blancas: es tu turno.' : 'Partida iniciada. Juegas con negras: la computadora mueve primero.');
}
function pressOption(group, value) {
  group.querySelectorAll('.opt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === value)));
}
const reasonText = o => ({ pgn: 'según el resultado registrado', mate: 'por jaque mate', stalemate: 'por rey ahogado', material: 'por material insuficiente', fifty: 'por la regla de los 50 movimientos', repetition: 'por triple repetición', time: 'por tiempo', hill: 'por llegar al centro con el rey', threecheck: 'por dar tres jaques', race: o.winner ? 'por llegar primero a la meta' : 'porque los dos reyes llegaron a la meta', horde: 'por capturar toda la horda', antichess: 'por quedarse sin piezas o sin jugadas', explosion: 'por hacer explotar al rey', abandon: 'por desconexión', aborted: 'porque se anuló', resign: o.winner === G.me ? 'porque ' + lb().opp + ' abandonó' : 'por abandono', agreement: 'de mutuo acuerdo' })[o.reason] || '';
let SUG = null;

function buildPrompt(kind) {
  const l = ['Eres un entrenador de ajedrez cercano y claro, que habla a jugadores principiantes. Responde en español, en texto plano sin markdown ni viñetas, en un máximo de 6 frases. Usa palabras sencillas y nombra las piezas en español.'];
  l.push('El alumno juega con ' + colName(G.me) + (G.kind === 'import' ? ' contra un rival humano.' : ' contra un motor de ajedrez de nivel ' + LEVELS[G.level].name + '.'));
  let mv = '';
  for (let i = 0; i < G.ucis.length; i++) mv += (G.snaps[i].t > 0 ? G.full0 + Math.floor((i + (G.snaps[0].t < 0 ? 1 : 0)) / 2) + '. ' : '') + G.sans[i] + ' ';
  l.push('Partida (PGN): ' + (mv.trim() || '(sin jugadas)'));
  const [fi] = focusIdx();
  if (kind === 'move' && fi >= 0) {
    const i = fi, r = classify(i), mine = G.snaps[i].t === G.me, b = G.an[i + 1];
    l.push('Jugada a explicar: ' + moveLabel(i) + (mine ? ' (del alumno).' : ' (del rival).'));
    if (r) l.push('El motor la clasificó como "' + clsLabel(r) + '". Probabilidad de ganar de quien movió: ' + Math.round(r.before) + '% antes y ' + Math.round(r.after) + '% después. Mejor jugada según el motor: ' + r.best + '.');
    if (b && b.bestSan) l.push('Mejor respuesta del otro bando según el motor: ' + b.bestSan + '.');
    l.push('Posición después de la jugada (FEN): ' + fenAt(i + 1));
    l.push('Explica qué idea tenía la jugada, por qué merece esa clasificación y qué debería aprender el alumno. Si fue mala, señala la amenaza concreta que no vio.');
  } else if (kind === 'plan' || fi < 0) {
    const a = G.an[G.view];
    l.push('Posición actual (FEN): ' + fenAt(G.view) + '. Juegan las ' + colName(G.snaps[G.view].t) + '.');
    if (a && a.bestSan) l.push('Mejor jugada según el motor: ' + a.bestSan + '. Probabilidad de ganar del alumno: ' + Math.round(winPct(a.score * G.me)) + '%.');
    l.push('Explica el plan que debería seguir el alumno en esta posición y qué debe vigilar.');
  } else {
    const sm = statsFor(G.me);
    l.push('Estado: ' + (G.over ? (G.over.winner ? (G.over.winner === G.me ? 'ganó el alumno ' : 'perdió el alumno ') : 'tablas ') + reasonText(G.over) : 'partida sin terminar') + '.');
    if (sm.acc != null) l.push('Precisión del alumno según el motor: ' + Math.round(sm.acc) + '%. Errores: ' + sm.cnt.malo + '. Imprecisiones: ' + sm.cnt.impreciso + '. Jugadas brillantes: ' + sm.cnt.maestra + '.');
    const km = keyMoments().map(([i, r]) => moveLabel(i) + ' (' + clsLabel(r) + (r.c === 'malo' ? ', mejor era ' + r.best : '') + ')');
    if (km.length) l.push('Momentos clave según el motor: ' + km.join('; ') + '.');
    l.push('Resume la partida en dos frases y da tres lecciones concretas numeradas como 1., 2. y 3.');
  }
  return l.join('\n');
}
async function askClaude(kind) {
  if (!SAMPLE || liveHidden()) return;
  if (ASK) ASK.abort();
  const ctrl = new AbortController();
  ASK = ctrl;
  const game = kind === 'game', box = game ? $('aiGame') : $('cAI'), out = game ? $('aiGameT') : $('cAIt');
  if (game && !$('mEnd').hidden) closeModals();
  if (!game) AIK = G.view;
  box.hidden = false; out.textContent = 'Claude está pensando…';
  if (game) box.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
  try {
    const r = await SAMPLE(buildPrompt(kind), { signal: ctrl.signal, modelTier: 'default', onText: ({ text }) => { if (ASK === ctrl) out.textContent = text; } });
    if (ASK === ctrl) out.textContent = r.text;
  } catch (e) {
    if (ctrl.signal.aborted) return;
    if (e && e.code === 'not_granted') { SAMPLE = null; out.textContent = 'El entrenador de Claude no está disponible en esta vista.'; render(); }
    else if (e && e.code === 'rate_limited') out.textContent = 'Claude está ocupado ahora mismo. Inténtalo de nuevo en un momento.';
    else out.textContent = 'No se pudo consultar a Claude. Inténtalo de nuevo.';
  }
}

let SAVET = 0;
let storageWarning = false;
function saveGame(defer = false) {
  clearTimeout(SAVET);
  if (G?.study) return;
  if (parkedGame() && !unfinishedLocal(G)) return;
  if (G && G.kind === 'online' && !G.over) return;
  if (!G || idle() || G.puz?.retry || G.mode === 'puzzle' && !G.puz.solved && E.turn() !== G.me) return;
  if (defer) { SAVET = setTimeout(() => saveGame(), 500); return; }
  const snapshot = serialize();
  if (!save('ajz-game', snapshot) && !storageWarning) {
    storageWarning = true;
    toast('El navegador no pudo guardar la partida. Puedes descargarla en PGN desde Analizar.');
  }
  dbWrite('current', snapshot);
}
window.addEventListener('pagehide', () => saveGame());
function persistStats() {
  save('ajz-stats', ST); save('ajz-hist', H);
  dbWrite('stats', ST); dbWrite('history', { items: H });
  if (ROUTE === 'progreso') renderStats();
  if (ROUTE === 'analizar') renderAnaPage();
  if (ROUTE === 'inicio') renderHome();
}
const DBQ = {};
function dbWrite(k, v) {
  if (!DBC) return;
  const q = DBQ[k] || (DBQ[k] = { busy: false, next: null });
  q.next = JSON.parse(JSON.stringify(v));
  if (q.busy) return;
  const run = () => { const val = q.next; q.next = null; if (!val) { q.busy = false; return; } q.busy = true; Promise.resolve().then(() => DBC.doc(k).set(val)).catch(() => {}).then(() => { q.busy = false; if (q.next) run(); }); };
  run();
}
async function initCaps() {
  const cl = window.claude;
  if (!cl || typeof cl.use !== 'function') return;
  cl.use('sample').then(s => { SAMPLE = s || null; if (G) render(); }, () => {});
  cl.use('downloads').then(d => { DL = d || null; if (G) renderAnalysis(); }, () => {});
  try {
    const [db, user] = await Promise.all([cl.use('db'), cl.use('user')]);
    if (!db || !user) return;
    const uid = await user.id();
    if (!uid) return;
    const col = db.collection('data/users/' + uid);
    let timer;
    const to = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timeout')), 10000); });
    const [s, h, c, z, rt, pf] = await Promise.race([Promise.all([col.doc('stats').get(), col.doc('history').get(), col.doc('current').get(), col.doc('puzzles').get(), col.doc('rating').get(), col.doc('profile').get()]), to]);
    if (rt && rt.exists) { const rr = normRT(rt.data()); if (rr && (!RT || rr.games >= RT.games)) { RT = rr; save('ajz-rt', RT); } }
    if (pf && pf.exists) { const pp = normProf(pf.data()); if (pp && !PROF) { PROF = pp; save('ajz-prof', PROF); } }
    clearTimeout(timer);
    if (s && s.exists) { const rs = normStats(s.data()); if (rs.played >= ST.played) ST = rs; }
    if (h && h.exists) { const items = (h.data() || {}).items; if (Array.isArray(items)) { const m = new Map(); items.concat(H).forEach(x => { if (x && x.id && typeof x.ucis === 'string' && !m.has(x.id)) m.set(x.id, x); }); H = [...m.values()].sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 30); } }
    if (z && z.exists) { const sv = (z.data() || {}).solved; if (Array.isArray(sv)) sv.forEach(x => { if (typeof x === 'string' && PUZ.some(p => p.id === x)) PZ.add(x); }); save('ajz-pz', [...PZ]); }
    DBC = col;
    if (c?.exists && idle() && !savedSession) savedSession = savedGame(c.data());
    persistStats(); savePz(); renderPuzzles();
    if (RT) dbWrite('rating', RT);
    if (PROF) dbWrite('profile', PROF);
    renderRanked(); renderHeaderChip(); if (G) render();
  } catch (e) {}
}

const avatarClass = size => size === 'card' ? 'av' : 'avt ' + (size || '');
function playerAvatar(p, size) {
  const name = p?.alias || p?.name || '';
  const color = AVC[p?.col] || AVC[(name.charCodeAt(0) || 0) % AVC.length];
  const piece = Number.isInteger(p?.av) && p.av >= 1 && p.av <= 6;
  const mark = piece ? '<span class="mp w">' + glyph(p.av) + '</span>' : name ? esc(initials(name)) : ic('user');
  const remote = /^j[a-f0-9]{12}$/.test(p?.id) && /^[a-f0-9]{16}$/.test(p?.pic) && /^https?:$/.test(location.protocol);
  const src = profilePhoto(p?.photo) || (remote ? '/api/avatar/' + p.id + '/' + p.pic + '.jpg' : '');
  const photo = src ? '<img class="avatarPhoto" alt="" draggable="false" src="' + esc(src) + '">' : '';
  return '<span aria-hidden="true" class="' + avatarClass(size) + ' playerAvatar" style="--tint:' + color + '">' + mark + photo + '</span>';
}
// Si el rival cambió o retiró su foto, el historial conserva su pieza.
document.addEventListener('error', e => { if (e.target.matches?.('img.avatarPhoto')) e.target.remove(); }, true);
function profAvatar(size) { return playerAvatar(PROF, size); }
function rivAvatar(r, size) {
  return '<span class="portrait ' + avatarClass(size) + '" aria-hidden="true"><svg viewBox="0 0 96 96"><use href="#rv-' + esc(r.id) + '"/></svg></span>';
}
function saveRT() { save('ajz-rt', RT); dbWrite('rating', RT); renderRanked(); renderHeaderChip(); }
function saveProf(profile) {
  if (!save('ajz-prof', profile)) return false;
  PROF = profile;
  dbWrite('profile', PROF); renderRanked(); renderHeaderChip();
  return true;
}
function ratedStarted(session) {
  if (session?.comp?.type !== 'rated' || session.mode !== 'play' || session.over) return false;
  const firstColor = session.fen0?.trim().split(/\s+/)[1] === 'b' ? -1 : 1;
  return session.ucis.length >= (session.me === firstColor ? 1 : 2);
}
function compBusy() {
  if (G?.kind === 'online' && !G.over) {
    toast('Tu partida en línea sigue en curso.');
    scrollToBoard();
    return true;
  }
  if (ratedStarted(parkedGame() || G)) {
    toast(idle() ? 'Tienes un reto con Elo guardado. Pulsa «Continuar partida» para retomarlo.' : 'Tienes un reto con Elo en curso. Termínalo o ríndete antes de abrir otra partida.');
    scrollToBoard();
    return true;
  }
  return false;
}
function leaveCheck() {
  if (!(G && G.comp && G.mode === 'play' && !G.over)) return;
  if (ratedStarted(G)) {
    GEN++; THINKING = false;
    G.over = { reason: 'resign', winner: -G.me };
    finishGame(true);
    toast('Abandonaste el reto: cuenta como derrota.');
  } else if (G.comp.type === 'placement' && G.ucis.length >= 1) toast('La nivelación quedó sin terminar. Puedes repetirla cuando quieras.');
}
function compFinish() {
  const c = G.comp;
  if (!c || c.done || c.type !== 'rated' || !RT || !G.over) return;
  const sc = !G.over.winner ? 0.5 : G.over.winner === G.me ? 1 : 0;
  const R = RT.elo, n = glickoStep(R, RT.rd, c.rival.elo, sc);
  RT.elo = n.elo; RT.rd = n.rd; RT.games++; RT[sc === 1 ? 'w' : sc === 0 ? 'l' : 'd']++; RT.peak = Math.max(RT.peak, RT.elo);
  RT.hist.push({ t: Date.now(), e: RT.elo }); RT.hist = RT.hist.slice(-60);
  c.done = true; c.delta = RT.elo - R; c.before = R; c.after = RT.elo;
  saveRT();
}
function placementDone(acc) {
  const c = G.comp;
  if (!c || c.done || c.skipped || !G.over || acc == null) return;
  if (RT) { c.done = true; c.est = RT.elo; return; }
  // Nivelación empezada antes del cambio: cuenta como una partida desde 800 contra su rival, sin precisión.
  const res = !G.over.winner ? 'd' : G.over.winner === G.me ? 'w' : 'l', n = glickoStep(800, 250, PLACE_ELO, res === 'w' ? 1 : res === 'd' ? .5 : 0), est = n.elo;
  RT = { elo: est, rd: n.rd, games: 1, w: +(res === 'w'), d: +(res === 'd'), l: +(res === 'l'), peak: est, hist: [{ t: Date.now(), e: est }] };
  c.done = true; c.est = est;
  saveRT();
  if (!$('mEnd').hidden) fillEnd();
  say('Tu Elo inicial es ' + est + ', provisional: ' + tierOf(est) + '.');
}
const pendingPlacement = () => !RT && H.find(h => h.cmp === 'placement' && h.est == null && Math.ceil(h.ucis.split(' ').filter(Boolean).length / 2) >= PLACEMENT_MOVES);
function startPlacement() {
  if (compBusy()) return;
  const pending = pendingPlacement();
  if (pending) {
    closeModals();
    if (G.id !== pending.id) openHistory(pending.id);
    else { pump(); scrollToBoard(); }
    toast('Revisión de tu nivelación. Tu Elo aparecerá cuando termine el análisis.');
    return;
  }
  closeModals();
  if (!RT) { go('clasificacion'); setTimeout(() => document.querySelector('.lvlB')?.focus(), 60); return; }
  setup(newG({ kind: 'play', mode: 'play', me: 1, level: 'medio', tc: 'none', comp: { type: 'placement', done: false }, eng: engineFor(PLACE_ELO) }), []);
  initClock(); render(); saveGame(); pump(); scrollToBoard();
}
function findRival(exclude) {
  if (!RT) { startPlacement(); return; }
  if (!PROF) { openProf(() => findRival()); return; }
  if (compBusy()) return;
  const pool = RIVALS.filter(r => r.id !== exclude).sort((a, b) => Math.abs(a.elo - RT.elo) - Math.abs(b.elo - RT.elo)).slice(0, 3);
  openVs(pool[Math.floor(Math.random() * pool.length)]);
}
function openVs(r) {
  if (!r) return;
  if (!RT) { toast('Primero juega tu partida de nivelación para tener Elo.'); startPlacement(); return; }
  if (!PROF) { openProf(() => openVs(r)); return; }
  if (compBusy()) return;
  VSR = r;
  const [dw, dd, dl] = [1, .5, 0].map(sc => glickoStep(RT.elo, RT.rd, r.elo, sc).elo - RT.elo);
  const sg = n => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
  $('vsMe').innerHTML = profAvatar('lg') + '<b class="vsN">' + esc(PROF.alias) + '</b><span>Elo ' + eloTx(RT) + '</span>' + (PROF.country ? '<span>' + esc(countryName(PROF.country)) + '</span>' : '');
  $('vsRiv').innerHTML = rivAvatar(r, 'lg') + '<b class="vsN">' + esc(r.name) + '</b><span>Elo ' + r.elo + '</span><span>' + esc(countryName(r.country)) + '</span>';
  $('vsStyle').textContent = r.style;
  $('vsE').innerHTML = '<span>Si ganas <b class="up">' + sg(dw) + '</b></span><span>Tablas <b>' + sg(dd) + '</b></span><span>Si pierdes <b class="down">' + sg(dl) + '</b></span>';
  renderVsTc();
  closeModals();
  openModal('mVs');
  setTimeout(() => $('vsPlay').focus(), 20);
}
function startRated() {
  const r = VSR;
  if (!r || !RT || !PROF) return;
  const me = Math.random() < 0.5 ? 1 : -1;
  closeModals();
  setup(newG({ kind: 'play', mode: 'play', me, level: nearestLevel(r.elo), tc: VSTC, flip: me < 0, comp: { type: 'rated', rival: { id: r.id, name: r.name, country: r.country, elo: r.elo, style: r.style }, done: false }, eng: engineFor(r.elo) }), []);
  initClock(); render(); saveGame(); pump(); scrollToBoard();
  say('Reto contra ' + r.name + '. Juegas con ' + colName(me) + '.');
  if (E.turn() !== G.me) engineTurn();
}
function drawEloChart() {
  const svg = $('eloChart');
  if (!svg || !RT) return;
  const W = svg.clientWidth, H = svg.clientHeight;
  if (!W || !H) return;
  const pts = RT.hist.length ? RT.hist : [{ e: RT.elo }], es = pts.map(p => p.e), mn = Math.min(...es) - 40, mx = Math.max(...es) + 40;
  const x = i => 10 + (pts.length > 1 ? i / (pts.length - 1) : 0.5) * (W - 20), y = e => 10 + (1 - (e - mn) / (mx - mn)) * (H - 20);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.e).toFixed(1)).join(' ');
  const last = pts.length - 1;
  svg.innerHTML = '<line x1="0" x2="' + W + '" y1="' + (H - 1) + '" y2="' + (H - 1) + '" stroke="var(--line)"/>' +
    (pts.length > 1 ? '<path d="' + d + ' L' + x(last).toFixed(1) + ' ' + H + ' L' + x(0).toFixed(1) + ' ' + H + ' Z" fill="color-mix(in srgb,var(--teal) 14%,transparent)"/><path d="' + d + '" fill="none" stroke="var(--teal)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' : '<text x="' + (W / 2).toFixed(0) + '" y="' + (H - 12) + '" text-anchor="middle" class="gt">Tu gráfica crece con cada clasificatoria</text>') +
    '<circle cx="' + x(last).toFixed(1) + '" cy="' + y(pts[last].e).toFixed(1) + '" r="5" fill="var(--teal)" stroke="var(--bg)" stroke-width="2"/>';
}
let PF = { col: 0, av: 2 }, PFNEXT = null;
function openProf(next) {
  closeModals();
  PFNEXT = typeof next === 'function' ? next : null;
  PF = { col: PROF?.col ?? 0, av: PROF?.av ?? 2, photo: PROF?.photo || '', country: PROF?.country || '' };
  $('pfAlias').value = PROF ? PROF.alias : '';
  closeCountryPicker();
  setText('pfCountryValue', countryName(PF.country) || 'Sin indicar');
  $('pfLead').hidden = !PFNEXT;
  $('pfLead').textContent = PFNEXT ? 'Elige un alias para jugar en línea o disputar retos con Elo.' : '';
  $('pfPrivacy').textContent = NET.ok ? 'Tu alias, país y avatar se verán en las partidas y la clasificación en línea.' : 'Tu perfil se guarda en este navegador.';
  $('pfSave').textContent = PROF ? 'Guardar cambios' : PFNEXT ? 'Continuar' : 'Crear perfil';
  $('pfErr').hidden = true; $('pfAlias').removeAttribute('aria-invalid');
  $('pfPhotoErr').hidden = true;
  showCrop(false);
  renderPfPick();
  initGoogleAccount();
  openModal('mProf');
  if (!countryData) (window.requestIdleCallback || window.setTimeout)(countries);
}
function saveProfile() {
  if ($('pfSave').disabled || $('pfForm').hidden) return;
  const a = $('pfAlias').value.trim().replace(/\s+/g, ' '), err = $('pfErr');
  if (a.length < 3 || a.length > 20 || !/^[\p{L}\p{N} _.-]+$/u.test(a)) { err.textContent = 'Usa entre 3 y 20 letras o números. También valen espacios, puntos y guiones.'; err.hidden = false; $('pfAlias').setAttribute('aria-invalid', 'true'); $('pfAlias').focus(); return; }
  const isNew = !PROF, nx = PFNEXT;
  if (!saveProf({ alias: a, country: PF.country, av: PF.av, col: PF.col, photo: PF.photo, created: PROF ? PROF.created : Date.now() })) {
    photoError('No se pudo guardar el perfil. Libera espacio en el navegador y vuelve a intentarlo.');
    return;
  }
  PFNEXT = null;
  if (ROUTE === 'inicio') renderHomeHistory();
  if (!liveGame()) netSyncName();
  closeModals();
  if (G) render();
  if (nx) { toast('Perfil creado. ¡Suerte, ' + a + '!'); nx(); return; }
  toast(isNew ? 'Perfil creado. ¡Bienvenido, ' + a + '!' : 'Perfil actualizado.');
}

const FEM = t => t === 4 || t === 5;
const loT = t => (FEM(t) ? 'la' : 'lo');
const oaT = t => (FEM(t) ? 'a' : 'o');
const MATEV = 100000, VALS = [0, 100, 300, 300, 500, 900, 20000];
function atPos(k, fn) {
  const n = G.ucis.length;
  for (let j = n; j > k; j--) E.unmake();
  try { return fn(); } finally { for (let j = k; j < n; j++) E.make(G.moves[j]); }
}
function moveFacts(i) {
  if (!G.facts) G.facts = [];
  if (G.facts[i]) return G.facts[i];
  const a = G.an[i], b = G.an[i + 1];
  if (!a || !b || a.failed || b.failed || i >= G.ucis.length) return null;
  const mover = G.snaps[i].t, m = G.moves[i], to = (m >> 7) & 127;
  const f = { mover, to };
  f.allowsMate = b.mate && Math.sign(b.mate) === -mover ? Math.abs(b.mate) : 0;
  f.hadMate = a.mate && Math.sign(a.mate) === mover ? Math.abs(a.mate) : 0;
  f.keptMate = !!f.hadMate && ((b.mate && Math.sign(b.mate) === mover) || b.over === 'mate');
  if (b.cap && b.gain >= 200 && b.capSq) {
    const sq = nameSq(b.capSq), moved = sq === to;
    const defAfter = atPos(i + 1, () => E.attackedBy(sq, mover));
    let kind = 'moved';
    if (!moved) {
      const defBefore = atPos(i, () => E.attackedBy(sq, mover)), attBefore = atPos(i, () => E.attackedBy(sq, -mover));
      kind = defBefore && !defAfter ? 'undefended' : attBefore ? 'ignored' : 'exposed';
    }
    f.hang = { t: b.cap, sq: b.capSq, kind, defended: defAfter, by: b.bestSan, byUci: b.best };
  }
  // La pieza que acaba de moverse y queda al alcance (b.lastSac) se nombra antes que otra que el rival
  // también podía capturar, si vale al menos lo mismo: es lo que la jugada regaló.
  const pt = Math.abs(G.snaps[i + 1].b[to] || 0);
  if ((m >> 17) < 3 && pt >= 2 && pt <= 5 && b.lastSac >= 200 && (!f.hang || (f.hang.kind !== 'moved' && b.lastSac >= b.gain))) {
    const take = atPos(i + 1, () => {
      let best = 0, bv = 1e9;
      for (const x of E.legal()) if (((x >> 7) & 127) === to && (x >> 17) < 3) { const v = VALS[Math.abs(E.piece(x & 127))]; if (v < bv) { bv = v; best = x; } }
      return best ? { san: E.san(best), uci: E.uci(best), def: E.attackedBy(to, mover) } : null;
    });
    if (take) f.hang = { t: pt, sq: E.sqName(to), kind: 'moved', defended: take.def, by: take.san, byUci: take.uci };
  }
  if (G.ucis[i] !== a.best && a.cap && a.gain >= 200 && a.capSq) f.missCap = { t: a.cap, sq: a.capSq, san: a.bestSan };
  f.replyChk = b.best ? atPos(i + 1, () => { const r = findUci(b.best); if (!r) return false; E.make(r); const c = E.inCheck(); E.unmake(); return c; }) : false;
  return (G.facts[i] = f);
}
function defendsAfter(m, s) {
  const from = m & 127, b = E.boardCopy(), hang = [];
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = b[sq];
    if (!p || (p > 0) !== (s > 0) || sq === from || Math.abs(p) === 6) continue;
    if (E.attackedBy(sq, -s) && !E.attackedBy(sq, s)) hang.push(sq);
  }
  if (!hang.length) return null;
  E.make(m);
  let best = null;
  for (const sq of hang) { const p = E.piece(sq); if (p && E.attackedBy(sq, s)) { const t = Math.abs(p); if (!best || PVAL[t] > PVAL[best.t]) best = { t, sq: E.sqName(sq) }; } }
  E.unmake();
  return best;
}
function purposeOf(u, k, own) {
  if (!u || u.length < 4) return '';
  const a = G.an[k], other = own === 'tu' ? 'su' : 'tu';
  return atPos(k, () => {
    const m = findUci(u);
    if (!m) return '';
    const from = m & 127, to = (m >> 7) & 127, pt = Math.abs(E.piece(from)), capT = Math.abs(E.piece(to)), fl = m >> 17, pr = (m >> 14) & 7, s = E.turn();
    if (a && a.best === u && a.mate && Math.sign(a.mate) === s) return Math.abs(a.mate) === 1 ? 'da jaque mate' : 'lleva a un mate en ' + Math.abs(a.mate);
    if (pr) return 'corona un peón';
    if (fl === 3) return 'pone a salvo a ' + own + ' rey con el enroque';
    const chk0 = E.inCheck();
    E.make(m); const chk = E.inCheck(); E.unmake();
    if (capT || fl === 2) {
      const g = a && a.best === u ? a.gain : E.seeAt(to);
      return (g >= 200 ? 'gana ' + other + ' ' + PNAME[capT || 1] : g >= 60 ? 'gana un peón' : chk0 ? 'captura la pieza que da jaque' : 'cambia piezas') + (chk ? ' con jaque' : '');
    }
    if (chk) return 'da jaque';
    if (chk0) return pt === 6 ? 'saca a ' + own + ' rey del jaque' : 'tapa el jaque';
    if (pt >= 2 && pt <= 5 && E.attackedBy(from, -s)) return 'saca ' + own + ' ' + PNAME[pt] + ' del ataque';
    const dfd = defendsAfter(m, s);
    if (dfd) return 'defiende ' + own + ' ' + PNAME[dfd.t] + ' de ' + dfd.sq;
    if (k < 24 && (pt === 2 || pt === 3) && (from >> 4) === (s > 0 ? 7 : 0)) return 'desarrolla ' + own + ' ' + PNAME[pt];
    if (k < 20 && pt === 1 && ((to & 7) === 3 || (to & 7) === 4)) return 'controla el centro';
    return '';
  });
}
function whyText(i, r, rIdx) {
  const f = moveFacts(i), b = G.an[i + 1], L = lb(), Opp = cap1(L.opp);
  const replied = rIdx >= 0 && b && G.ucis[rIdx] === b.best;
  // Con la partida decidida la probabilidad casi no cambia: se dice qué pasa con la ventaja.
  let t = r.wloss >= 8 ? 'Te cuesta ' + Math.round(r.wloss) + ' puntos de probabilidad de ganar.' : r.after >= 90 ? 'Sigues ganando, pero esta jugada regala parte de tu ventaja.' : r.before <= 10 ? 'Tu posición ya era difícil y esta jugada la empeora.' : 'Esta jugada empeora tu posición.';
  let named = false, why = '';
  if (f && f.allowsMate) why = f.allowsMate === 1 ? ' Ojo: deja un jaque mate en una jugada, ' + fig(b.bestSan) + '.' : ' Ojo: permite un mate en ' + f.allowsMate + ' jugadas, empezando con ' + fig(b.bestSan) + '.';
  else if (f && f.hadMate && !f.keptMate) { why = ' Tenías mate en ' + f.hadMate + (f.hadMate === 1 ? '' : ' jugadas') + ': ' + fig(r.best) + '.'; named = true; }
  // Tras un mate perdido, la pieza regalada también se explica cuando es lo que convierte la jugada en un error.
  if (f && f.hang && !f.allowsMate && (!named || r.mat === 'hang')) {
    const h = f.hang, took = rIdx >= 0 && G.ucis[rIdx] === h.byUci, P = PNAME[h.t], cap = loT(h.t) + (took ? ' capturó' : ' puede capturar'), how = h.defended ? ' y ganar material en el cambio' : ' gratis', by = fig(h.by);
    if (h.kind === 'moved') why += ' Pusiste tu ' + P + ' en ' + h.sq + ', donde ' + L.opp + ' ' + cap + (took ? (h.defended ? ' ganando material en el cambio' : ' gratis') : how) + ' con ' + by + '.';
    else if (h.kind === 'undefended') why += ' Al mover, dejaste sin defensa tu ' + P + ' de ' + h.sq + ': ' + L.opp + ' ' + cap + ' con ' + by + '.';
    else if (h.kind === 'ignored') why += ' Tu ' + P + ' de ' + h.sq + ' estaba atacad' + oaT(h.t) + ' y no ' + loT(h.t) + ' pusiste a salvo: ' + L.opp + ' ' + cap + ' con ' + by + '.';
    else why += ' Tu jugada deja expuest' + oaT(h.t) + ' tu ' + P + ' de ' + h.sq + ': ' + L.opp + ' ' + cap + ' con ' + by + '.';
  } else if (!why) {
    if (f && f.missCap) { why = ' Se te pasó ganar material: con ' + fig(f.missCap.san) + ' capturabas su ' + PNAME[f.missCap.t] + ' de ' + f.missCap.sq + '.'; named = f.missCap.san === r.best; }
    else if (b && b.cap && b.gain >= 60 && b.capSq) why = ' ' + Opp + (replied ? ' respondió ' : ' responde ') + fig(b.bestSan) + ' y gana tu ' + PNAME[b.cap] + ' de ' + b.capSq + (f && f.replyChk ? ' con jaque' : '') + '.';
    else if (b && b.bestSan && f && f.replyChk) why = ' ' + Opp + (replied ? ' lo aprovechó con un jaque: ' : ' tiene un jaque fuerte: ') + fig(b.bestSan) + '.';
    else if (b && b.bestSan) why = replied ? ' ' + Opp + ' lo aprovechó con ' + fig(b.bestSan) + '.' : ' ' + Opp + ' tiene una respuesta fuerte: ' + fig(b.bestSan) + '.';
  }
  t += why;
  if (r.best && !named) { const p = purposeOf(r.bestUci, i, 'tu'); t += ' Mejor era ' + fig(r.best) + (p ? ', que ' + p : '') + '.'; }
  return t;
}
function openingHabit() {
  if (G.fen0 !== START) return null;
  const me = G.me, idx = [];
  for (let i = 0; i < G.ucis.length; i++) if (G.snaps[i].t === me) idx.push(i);
  if (idx.length < 6) return null;
  const q = idx.slice(0, 5).find(i => G.meta[i].pc === 5 && !G.meta[i].cap);
  if (q != null) return { ic: 'book', t: 'Saca primero caballos y alfiles', d: 'Moviste la dama muy pronto, en ' + fig(moveLabel(q)) + '. Suele volverse blanco de ataques y pierdes tiempo.', refs: [q] };
  const pos = new Map();
  let rep = -1;
  for (const i of idx.slice(0, 8)) {
    const m = G.moves[i], from = m & 127, to = (m >> 7) & 127, c = (pos.get(from) || 0) + 1;
    pos.delete(from);
    if (!G.meta[i].cap && !G.meta[i].esc && G.meta[i].pc !== 1) { pos.set(to, c); if (c >= 3 && rep < 0) rep = i; } else pos.set(to, 0);
  }
  if (rep >= 0) return { ic: 'book', t: 'Mueve cada pieza una vez al empezar', d: 'Moviste la misma pieza tres veces en la apertura, hasta ' + fig(moveLabel(rep)) + '. Mientras, las demás se quedaron en casa.', refs: [rep] };
  if (idx.length >= 14 && !idx.slice(0, 12).some(i => (G.moves[i] >> 17) === 3)) {
    const k0 = G.snaps[idx[11] + 1], home = me > 0 ? 116 : 4;
    if (k0 && Math.abs(k0.b[home]) === 6) return { ic: 'book', t: 'Enroca pronto', d: 'Después de 12 jugadas tu rey seguía en el centro, donde es más fácil atacarlo. Enroca en las primeras 10 jugadas.', refs: [idx[11]] };
  }
  return null;
}
function lessonsList() {
  if (!G || !G.ucis.length || G.mode === 'puzzle' || liveHidden() || (G.mode === 'play' && !G.over)) return null;
  const me = G.me, A = { mate: [], hang: [], missMate: [], missCap: [], forcing: [] };
  let mine = 0, done = 0, good = 0, mae = 0;
  for (let i = 0; i < G.ucis.length; i++) {
    if (G.snaps[i].t !== me) continue;
    mine++;
    const r = classify(i);
    if (!r) continue;
    done++;
    if (r.c === 'excelente' || r.c === 'maestra') good++;
    if (r.c === 'maestra') mae++;
    if (r.c !== 'malo' && r.c !== 'impreciso' && r.c !== 'bueno') continue;
    const f = moveFacts(i);
    if (!f) continue;
    if (f.allowsMate) A.mate.push(i);
    // Un mate largo (más de 4 jugadas) que se pasa no es una lección de «busca el mate».
    else if (f.hadMate && !f.keptMate && f.hadMate <= 4) A.missMate.push(i);
    else if (f.hang && r.c === 'malo') A.hang.push(i);
    else if (f.missCap && (r.loss >= 8 || r.mat === 'miss')) A.missCap.push(i);
    else if (r.c === 'malo' && (f.replyChk || (G.an[i + 1] && G.an[i + 1].cap))) A.forcing.push(i);
  }
  if (!mine || done < mine) return null;
  const out = [], n = x => x.length;
  if (n(A.mate)) out.push({ ic: 'crown', t: 'Cuidado con el jaque mate', d: (n(A.mate) === 1 ? 'Una jugada tuya permitió' : n(A.mate) + ' jugadas tuyas permitieron') + ' un jaque mate. Antes de mover, mira qué jaques puede darte el rival.', refs: A.mate });
  if (n(A.hang)) out.push({ ic: 'eye', t: 'Cuida tus piezas', d: (n(A.hang) === 1 ? 'Dejaste una pieza' : n(A.hang) + ' veces dejaste una pieza') + ' al alcance del rival. Antes de soltar la pieza, pregúntate qué queda sin defensa.', refs: A.hang });
  if (n(A.missMate)) out.push({ ic: 'target', t: 'Busca el jaque mate', d: 'Tuviste mate y no lo viste' + (n(A.missMate) > 1 ? ' ' + n(A.missMate) + ' veces' : '') + '. Cuando el rey rival tiene pocas casillas, prueba todos los jaques.', refs: A.missMate });
  if (n(A.missCap)) out.push({ ic: 'check', t: 'Toma lo que te regalan', d: 'Se te ' + (n(A.missCap) === 1 ? 'pasó una pieza gratis' : 'pasaron ' + n(A.missCap) + ' piezas gratis') + '. Cada turno, repasa qué puedes capturar sin perder nada.', refs: A.missCap });
  if (n(A.forcing)) out.push({ ic: 'bolt', t: 'Mira los jaques y capturas del rival', d: (n(A.forcing) === 1 ? 'Después de una jugada tuya' : 'Después de ' + n(A.forcing) + ' jugadas tuyas') + ', tu rival tenía un jaque o una captura fuerte. Antes de soltar la pieza, pregúntate qué jaques y capturas le dejas.', refs: A.forcing });
  const op = openingHabit();
  if (op) out.push(op);
  if (!out.length) {
    const [i] = mistakesList();
    if (i != null) out.push({ ic: 'board', t: 'Compara las dos jugadas', d: 'En vez de ' + fig(moveLabel(i)) + ', el motor propone ' + fig(G.an[i].bestSan) + '. Vuelve a esa posición y mira qué cambia para tu rival.', refs: [i] });
  }
  if (mine < 3 && !out.length) return null;
  return { list: out.slice(0, 3), good, done, mae };
}
function lessonsHTML(compact) {
  const ls = lessonsList();
  if (!ls) return '';
  const refs = r => r.slice(0, 4).map(i => '<button class="lref" data-v="' + i + '">' + esc(fig(moveLabel(i))) + '</button>').join('');
  let h = ls.list.map(x => '<li class="les"><span class="lic">' + ic(x.ic) + '</span><div><b>' + esc(x.t) + '</b>' + (compact ? '' : '<p>' + esc(x.d) + '</p><div class="lrefs">' + refs(x.refs) + '</div>') + '</div></li>').join('');
  if (!ls.list.length) h = '<li class="les"><span class="lic ok">' + ic('check') + '</span><div><b>Sin errores graves</b>' + (compact ? '' : '<p>El motor no detectó pérdidas importantes de material ni oportunidades de mate desaprovechadas.</p>') + '</div></li>';
  const pos = ls.good ? '<p class="lessonPositive">' + ic('medal') + '<span><b>Jugadas excelentes:</b> ' + ls.good + ' de ' + ls.done + (ls.mae ? ', entre ellas ' + (ls.mae === 1 ? 'una jugada brillante' : ls.mae + ' jugadas brillantes') : '') + '.</span></p>' : '';
  return '<ol class="lesL">' + h + '</ol>' + pos;
}
function renderLessons() {
  const box = $('lessons');
  if (!box) return;
  const h = G.study ? '' : lessonsHTML(false), n = practiceCount();
  $('lesCard').hidden = !h && !n;
  if (box._html !== h) box.innerHTML = box._html = h;
  $('bPractice').hidden = !n;
  if (n) $('bPractice').innerHTML = ic('refresh') + (n === 1 ? 'Practicar este error' : 'Practicar ' + n + ' errores');
}
function perfFor(color) {
  if (G.study || !G.over || (G.kind === 'play' && color !== G.me)) return null;
  const s = statsFor(color);
  if (s.acc == null || s.n < 15) return null;
  const res = !G.over.winner ? 'd' : G.over.winner === color ? 'w' : 'l';
  return estimateElo(s.acc, res, s.n);
}
let PRACTICE = null;
function mistakesList() {
  if (!G || G.mode === 'puzzle') return [];
  const out = [];
  for (let i = 0; i < G.ucis.length; i++) {
    if (G.snaps[i].t !== G.me) continue;
    const r = classify(i);
    if (r && r.c === 'malo' && r.bestUci && G.an[i] && !G.an[i].failed) out.push(i);
  }
  return out.slice(0, 10);
}
function practiceCount() {
  if (!G || G.study || G.mode === 'puzzle' || (!G.over && G.mode !== 'review') || !allAnalyzed()) return 0;
  return mistakesList().length;
}
function startPractice() {
  if (!practiceCount()) return;
  const list = mistakesList();
  closeModals();
  saveGame();
  const source = savedGame(serialize());
  PRACTICE = { list, pos: 0, fixed: 0, source, sans: G.sans, done: false };
  practiceLoad();
  say('Repaso de ' + list.length + (list.length === 1 ? ' posición. ' : ' posiciones. ') + 'Busca una jugada mejor.');
}
function practiceLoad() {
  const P = PRACTICE, k = P.list[P.pos], { variant, fen0, me, ucis, an } = P.source, a = an[k];
  setup(newG({ kind: 'puzzle', mode: 'puzzle', variant, fen0, me, flip: me < 0, id: 'pr-' + k + '-' + Date.now(), level: S.level, puz: { id: 'pr', retry: true, n: 1, left: 1, tries: 0, solved: false, ok: false, title: 'Practica tus errores', played: P.sans[k], best: a.best, bestSan: a.bestSan, score: a.score } }), ucis.slice(0, k));
  G.an = an.slice(0, k + 1);
  render(); saveGame(); scrollToBoard();
}
// La jugada nueva se juzga como en la revisión: el mismo motor que analizó la partida (Stockfish si
// está) y la misma nota. Vale si no pierde más que una jugada «Buena»; así regalar otra pieza en una
// posición ya decidida no cuenta como corrección aunque la probabilidad de ganar casi no cambie.
function practiceCheck() {
  const P = G.puz, k = G.ucis.length, u = G.ucis[k - 1], game = G, a = G.an[k - 1];
  if (u === P.best) { practiceGood(true); return; }
  PZBUSY = true; note('Comprobando tu jugada…'); renderCards();
  const local = () => ana.call({ type: 'analyze', variant: G.variant, fen0: G.fen0, ucis: G.ucis.slice(), time: 650 });
  (a?.sf && SF.ok ? sfAnalyze(k, 650).catch(local) : local()).then(res => {
    if (G !== game || G.ucis.length !== k) return;
    PZBUSY = false;
    const r = a && !a.failed ? gradeMove(a, res, u, G.me, G.meta[k - 1], false) : null;
    const ok = r ? r.c === 'maestra' || r.c === 'excelente' || r.c === 'muybueno' || r.c === 'bueno' : winPct(P.score * G.me) - winPct(res.score * G.me) <= 4;
    if (ok) practiceGood(false); else practiceBad(k);
  }, () => { if (G === game) { PZBUSY = false; practiceBad(k); } });
}
function practiceGood(exact) {
  const P = G.puz;
  P.solved = true; P.ok = true;
  PRACTICE.fixed++; ST.fixes++; markDay(); persistStats();
  sfx('maestra');
  note((exact ? '¡Exacto! Es la mejor jugada.' : '¡Bien! También es una buena jugada.') + ' En la partida jugaste ' + fig(P.played) + '.');
  render(); saveGame();
}
function practiceBad(k) {
  const P = G.puz, game = G;
  P.tries++;
  sfx('bad');
  note('Esa jugada tampoco mejora la posición. ' + (P.tries >= 2 ? 'Prueba otra o mira la solución.' : 'Prueba otra.'));
  PZBUSY = true; renderCards();
  setTimeout(() => {
    if (G !== game) return;
    while (G.ucis.length >= k) popMove();
    G.view = G.ucis.length; LEGAL = E.legal(); PZBUSY = false; NOTEK = G.view;
    render(); saveGame();
  }, 1100);
}
function practiceSolution() {
  const P = G.puz;
  if (!P || !P.retry || P.solved || PZBUSY) return;
  P.solved = true;
  ARROWS = [{ u: P.best, c: 'best' }];
  const p = purposeOf(P.best, G.ucis.length, 'tu');
  note('La mejor era ' + fig(P.bestSan) + (p ? ', que ' + p : '') + '.');
  render();
}
function practiceNext() {
  if (!PRACTICE) return;
  if (PRACTICE.pos < PRACTICE.list.length - 1) { PRACTICE.pos++; practiceLoad(); return; }
  PRACTICE.done = true; NOTE = '';
  render();
}
function leavePractice() {
  const source = PRACTICE?.source;
  if (!source) return;
  PRACTICE = null;
  restore(source);
  render(); setTab('analisis'); saveGame(); pump();
  $('tabAnalisis').focus({ preventScroll: true });
  scrollToBoard();
}
let SF = { w: null, ok: false, queue: [], cur: null, pv: [], ver: '', startTimer: 0, extra: [] };
// Safari en iPhone y iPad informa como mucho 2 núcleos (por privacidad) aunque el aparato tenga 6.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Cuántos Stockfish pueden trabajar a la vez al revisar: uno por núcleo libre, hasta cuatro (uno con poca memoria;
// cada uno reserva 128 MB). Safari no dice la memoria: dos solo en los iPhone de pantalla alargada (desde el X,
// todos con 3 GB o más, sus dos núcleos rápidos); en los anteriores, de 2 GB, y en el iPad, uno.
const SF_MAX = (() => {
  const two = /iPhone/.test(navigator.userAgent) && Math.max(screen.width, screen.height) >= 812;
  const cores = Math.max(navigator.hardwareConcurrency || 2, two ? 3 : 0), mem = navigator.deviceMemory || 4;
  return Math.max(1, Math.min(cores - 1, mem <= 2 ? 1 : 4));
})();
// Mientras piensa la computadora también se analiza si sobran núcleos (desde cuatro, y en iPhone y iPad):
// así la nota de tu jugada llega antes, sin esperar a su respuesta.
const SF_PAR = SF_MAX >= 3 || IOS;
// Tope de profundidad: en posiciones sencillas la búsqueda acaba antes del tiempo y no cambia la nota.
const SF_DEPTH = 16;
let stockfishStarted = false;
function sfFail() {
  const worker = SF.w;
  if (!worker) return;
  clearTimeout(SF.startTimer);
  const jobs = SF.cur ? [SF.cur, ...SF.queue] : SF.queue;
  SF.w = null; SF.ok = false; SF.cur = null; SF.queue = [];
  worker.terminate();
  for (const h of SF.extra.splice(0)) { clearTimeout(h.cur?.timer); if (h.cur) jobs.push(h.cur); h.w.terminate(); }
  for (const job of jobs) {
    clearTimeout(job.timer);
    job.rej(new Error('Stockfish no disponible'));
  }
  $('sfNote').hidden = true;
  if (G) renderAnalysis();
}
function sfInit() {
  if (stockfishStarted) return;
  stockfishStarted = true;
  if (window.claude || NOWORKER || location.protocol === 'file:' || typeof Worker === 'undefined') return;
  let w;
  try { w = new Worker(siteUrl('/*STOCKFISH_PATH*/stockfish/stockfish-19-lite-single.js')); } catch (e) { return; }
  SF.w = w;
  let stage = 0;
  sfWatch(SF, 'startTimer', 15000, sfFail);
  w.onerror = ev => { ev.preventDefault(); sfFail(); };
  w.onmessage = e => {
    const line = String(e.data || '').trim();
    if (line.startsWith('id name')) SF.ver = line.slice(8);
    if (stage === 0 && line === 'uciok') { stage = 1; w.postMessage('setoption name MultiPV value 2'); w.postMessage('isready'); return; }
    if (stage === 1 && line === 'readyok') {
      stage = 2;
      sfRun({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', time: 400 }).then(r => {
        clearTimeout(SF.startTimer);
        if (r.best === 'a1a8' && r.l1 && r.l1.t === 'mate' && r.l1.v === 1) { SF.ok = true; sfReady(); } else sfFail();
      }, sfFail);
      return;
    }
    sfLine(SF, line);
  };
  try { w.postMessage('uci'); } catch (e) { sfFail(); }
}
// Plazo de Stockfish que no vence mientras el celular tiene la página suspendida (pantalla bloqueada u
// otra app en el iPhone): el aviso llega entonces tarde y no significa que Stockfish haya fallado, así que
// se vuelve a esperar el plazo entero. Antes se apagaba y el resto de la sesión analizaba el motor propio.
function sfWatch(owner, key, ms, fail) {
  const due = performance.now() + ms;
  owner[key] = setTimeout(() => { if (performance.now() - due > 1000) sfWatch(owner, key, ms, fail); else fail(); }, ms);
}
function sfRun(q) { return new Promise((res, rej) => { if (!SF.w) { rej(new Error('sf')); return; } SF.queue.push({ q, res, rej }); sfPump(); }); }
// Reparte la cola entre el Stockfish principal y los ayudantes libres.
function sfPump() {
  for (const slot of [SF, ...SF.extra]) {
    if (!SF.queue.length) break;
    if (!slot.cur && slot.w && slot.ready !== false) sfStart(slot, SF.queue.shift());
  }
  if (SF.queue.length) sfGrow();
  clearTimeout(SF.idleTimer);
  if (SF.extra.length) SF.idleTimer = setTimeout(sfShrink, 30000);
}
function sfStart(slot, job) {
  slot.cur = job; slot.pv = [];
  const time = Math.max(80, Math.round(job.q.time)), fail = () => (slot === SF ? sfFail() : sfDrop(slot));
  sfWatch(job, 'timer', time + 5000, fail);
  try {
    const chess960 = !!job.q.chess960;
    if (chess960 !== slot.chess960) {
      slot.w.postMessage('setoption name UCI_Chess960 value ' + chess960);
      slot.chess960 = chess960;
    }
    slot.w.postMessage('position fen ' + job.q.fen);
    slot.w.postMessage('go depth ' + SF_DEPTH + ' movetime ' + time);
  } catch (e) { fail(); }
}
// Al revisar una partida se suman ayudantes (el mismo Stockfish en otro hilo) hasta SF_MAX.
// Durante una partida no: la computadora necesita su núcleo.
function sfGrow() {
  if (!SF.ok || SF.extra.length + 1 >= SF_MAX || (G && G.mode === 'play' && !G.over)) return;
  let w;
  try { w = new Worker(siteUrl('/*STOCKFISH_PATH*/stockfish/stockfish-19-lite-single.js')); } catch (e) { return; }
  const h = { w, ready: false, cur: null, pv: [], chess960: false };
  SF.extra.push(h);
  w.onerror = ev => { ev.preventDefault(); sfDrop(h); };
  w.onmessage = e => {
    const line = String(e.data || '').trim();
    if (!h.ready && line === 'uciok') { w.postMessage('setoption name MultiPV value 2'); w.postMessage('isready'); return; }
    if (!h.ready && line === 'readyok') { h.ready = true; sfPump(); return; }
    sfLine(h, line);
  };
  try { w.postMessage('uci'); } catch (e) { sfDrop(h); }
}
// Un ayudante que falla se retira; su posición vuelve a la cola.
function sfDrop(h) {
  const i = SF.extra.indexOf(h);
  if (i < 0) return;
  SF.extra.splice(i, 1);
  clearTimeout(h.cur?.timer);
  if (h.cur) SF.queue.unshift(h.cur);
  try { h.w.terminate(); } catch (e) {}
  sfPump();
}
// Sin trabajo, los ayudantes se apagan para no ocupar memoria.
function sfShrink() {
  if (SF.queue.length || SF.extra.some(h => h.cur)) return;
  for (const h of SF.extra.splice(0)) h.w.terminate();
}
function sfLine(slot, line) {
  const c = slot.cur;
  if (!c) return;
  if (line.startsWith('info ') && line.indexOf(' score ') > 0 && line.indexOf(' pv ') > 0) {
    if (/ (upperbound|lowerbound)/.test(line)) return;
    const mp = line.match(/ multipv (\d+)/), sc = line.match(/ score (cp|mate) (-?\d+)/), pv = line.match(/ pv (.+)$/);
    if (!sc) return;
    slot.pv[mp ? +mp[1] : 1] = { t: sc[1], v: +sc[2], first: pv ? pv[1].split(' ')[0] : '', line: pv ? pv[1].split(' ', 6) : [] };
  } else if (line.startsWith('bestmove')) {
    slot.cur = null;
    clearTimeout(c.timer);
    const bm = line.split(/\s+/)[1] || '';
    c.res({ best: bm === '(none)' ? '' : bm, l1: slot.pv[1] || null, l2: slot.pv[2] || null });
    sfPump();
  }
}
function sfAnalyze(k, time, cached) {
  const game = G, position = game.snaps[k];
  const base = atPos(k, () => {
    const lm = E.legal(), chk = E.inCheck(), turn = E.turn();
    const r = { n: lm.length, chk, turn, score: 0, mate: 0, best: '', bestSan: '', depth: 0, second: null, cap: 0, capSq: '', gain: 0, lastSac: 0, over: '', sf: true };
    if (k > 0 && (G.moves[k - 1] >> 17) < 3) {
      const m = G.moves[k - 1], to = (m >> 7) & 127;
      const capV = (m >> 17) === 2 ? 100 : VALS[Math.abs(G.snaps[k - 1].b[to])];
      r.lastSac = E.seeAt(to) - capV;
    }
    const status = E.status();
    if (status.over) { r.over = status.reason; r.score = status.reason === 'mate' ? -MATEV * turn : 0; }
    r.fen = E.fen();
    return r;
  });
  const fen = base.fen;
  delete base.fen;
  if (base.over) return Promise.resolve(base);
  const result = cached ? Promise.resolve(cached) : sfRun({ fen, time, chess960: game.variant === 'chess960' }).then(o => {
    const t = base.turn, conv = l => (l.t === 'mate' ? (l.v > 0 ? MATEV - (2 * l.v - 1) : -MATEV + 2 * -l.v) : l.v) * t;
    if (!o.best || !o.l1) throw new Error('sf empty');
    return { best: o.best, score: conv(o.l1), mate: o.l1.t === 'mate' ? o.l1.v * t : 0, second: o.l2 ? conv(o.l2) : null, line: o.l1.line };
  });
  return result.then(o => {
    Object.assign(base, o);
    delete base.line;
    if (G === game && G.snaps[k] === position) atPos(k, () => {
      const m = findUci(o.best);
      if (!m) throw new Error('Stockfish devolvió una jugada no válida');
      base.bestSan = E.san(m);
      // bl: material que gana (o pierde, si es negativo) el bando que mueve en la línea del motor: su jugada,
      // la respuesta y las capturas que sigan hasta que el cambio termine. Sirve para no culpar a una jugada
      // de una pérdida que también llegaba con la mejor y para distinguir un sacrificio de un cambio.
      if (o.line && o.line[0] === o.best) {
        let bl = 0, made = 0, took = true;
        try {
          for (const u of o.line) {
            const x = findUci(u);
            if (!x || (made >= 2 && !took)) break;
            const fl = x >> 17, pr = (x >> 14) & 7, v = (fl === 2 ? 100 : fl < 3 ? VALS[Math.abs(E.piece((x >> 7) & 127))] : 0) + (pr ? VALS[pr] - 100 : 0);
            bl += made % 2 ? -v : v;
            took = v > 0;
            E.make(x); made++;
          }
        } finally { while (made--) E.unmake(); }
        base.bl = bl; base.reply = o.line[1] || '';
      }
      if ((m >> 17) === 3) return;
      const to = (m >> 7) & 127, cp = E.piece(to);
      if (cp || (m >> 17) === 2) { base.cap = (m >> 17) === 2 ? 1 : Math.abs(cp); base.capSq = E.sqName(to); base.gain = (m >> 17) === 2 ? 100 : E.seeAt(to); }
    });
    return base;
  });
}
// Nombre visible del motor: la compilación se llama «Stockfish 19 Lite WASM» (red NNUE pequeña), pero se muestra como Stockfish.
const SF_LABEL = 'Stockfish';
function sfReady() {
  const el = $('sfNote');
  if (el) {
    el.hidden = false;
    el.innerHTML = 'Análisis con ' + SF_LABEL + ' · <a href="https://github.com/official-stockfish/Stockfish" target="_blank" rel="noopener">Código fuente (GPLv3)</a>';
  }
  if (G) { renderAnalysis(); pump(); }
}

// Centring can leave the board half a pixel off the screen grid, which blurs every edge.

const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
on('pgrid', 'click', e => {
  const b = e.target.closest('[data-lesson]');
  if (b) loadLesson(+b.dataset.lesson);
});
on('lessonBoard', 'keydown', e => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key];
  if (!step) return;
  e.preventDefault();
  const from = +e.target.dataset.cell, to = from + step;
  if (to < 0 || to >= 25 || Math.abs(from % 5 - to % 5) > 1) return;
  e.target.tabIndex = -1;
  const next = $('lessonBoard').children[to];
  next.tabIndex = 0; next.focus();
});
on('lessonBoard', 'click', e => {
  const b = e.target.closest('[data-cell]');
  if (!b || b === draggedLesson && e.detail) return;
  if (+b.dataset.cell !== lessonSquare) moveLesson(+b.dataset.cell);
});
let draggedLesson = null;
on('lessonBoard', 'pointerdown', e => {
  draggedLesson = null;
  const b = e.target.closest('.origin');
  if (!b || e.button !== 0 || !e.isPrimary) return;
  b.setPointerCapture(e.pointerId);
  const piece = b.firstElementChild;
  b.onpointermove = ev => { piece.style.transform = `translate(${ev.clientX - e.clientX}px,${ev.clientY - e.clientY}px)`; };
  b.onlostpointercapture = () => { piece.style.transform = ''; b.onpointermove = b.onpointerup = b.onlostpointercapture = null; };
  b.onpointerup = ev => {
    const dest = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-cell]');
    if (dest && dest !== b) { draggedLesson = b; moveLesson(+dest.dataset.cell); }
    else if (!dest) draggedLesson = b;
  };
});
on('lessonReset', 'click', () => loadLesson(lessonIndex));
on('lessonHint', 'click', () => {
  lessonHint = lessonStep();
  if (lessonHint < 0) return;
  paintLesson();
  $('lessonStatus').textContent = 'Mueve a ' + lessonCell(lessonHint) + ', la casilla resaltada.';
});
on('lessonNext', 'click', () => {
  if (lessonIndex === lessons.length - 1) { go('ejercicios'); return; }
  loadLesson(lessonIndex + 1);
  $('pgrid').children[lessonIndex].focus({ preventScroll: true });
});
on('bQuickStart', 'click', () => { audioInit(); if (idle() && ratedStarted(savedSession)) restore(savedSession); startConfiguredGame(); });
on('bResume', 'click', () => { if ((!idle() && !parkedGame()) || !savedSession) return; audioInit(); resumeGame(); });
on('bSettings', 'click', () => { renderSettings(); openModal('mSet'); });
for (const id of ['cardTop', 'cardBot']) on(id, 'click', e => {
  const b = e.target.closest('[data-drop]');
  if (!b || b.disabled || !canMove()) return;
  const t = +b.dataset.drop;
  DROP = DROP === t ? 0 : t; SEL = -1;
  renderBoard(); renderCards();
  say(DROP ? PNAME[t] + ' de la reserva elegido. Toca una casilla vacía para colocarlo.' : 'Selección cancelada.');
});
on('bFirst', 'click', () => setView(0));
on('bPrev', 'click', () => setView(G.view - 1));
on('bNext', 'click', () => { audioInit(); setView(G.view + 1); });
on('bLast', 'click', () => setView(G.ucis.length, false));
on('bResumeBoard', 'click', () => { setView(G.ucis.length, false); focusSquare(boardCursor); });
on('bHint', 'click', () => hint());
on('bThreat', 'click', () => threat());
on('bUndo', 'click', () => undo());
on('bFlip', 'click', () => { G.flip = !G.flip; render(); saveGame(); });
on('bDraw', 'click', () => offerDraw());
on('bResign', 'click', () => resign());
on('bSummary', 'click', () => openEnd());
on('cBest', 'click', showBest);
on('cHere', 'click', playFromHere);
on('cUndo', 'click', () => undo());
on('cNext', 'click', () => { if (G.mode === 'puzzle' && G.puz.retry) practiceNext(); else nextPuzzle(); });
on('cSol', 'click', practiceSolution);
on('cLeavePractice', 'click', leavePractice);
on('bPractice', 'click', startPractice);
on('lessons', 'click', e => { const b = e.target.closest('.lref'); if (b) { setView(+b.dataset.v + 1, false); if (isPhone()) scrollToBoard(); } });
on('cRetry', 'click', () => startPuzzle(G.puz.id));
on('cAsk', 'click', () => askClaude(focusIdx()[0] >= 0 ? 'move' : 'plan'));
on('bAskGame', 'click', () => askClaude('game'));
on('bCopy', 'click', copyPGN);
on('bDl', 'click', downloadPGN);
on('bPgnFile', 'click', () => $('pgnFile').click());
async function loadPgnFile(file) {
  if (!file) return;
  if (!/\.(pgn|txt)$/i.test(file.name)) { toast('Elige una partida en formato .pgn o .txt.'); return; }
  if (file.size > 512 * 1024) { toast('Abre un PGN de una sola partida, de hasta 512 KB.'); return; }
  try {
    const text = await file.text();
    $('impTxt').value = text;
    $('impTxt').dispatchEvent(new Event('input'));
    $('impTxt').focus();
    toast('Archivo cargado. Elige tu color y pulsa «Analizar».');
  } catch (e) { toast('No se pudo leer el archivo PGN.'); }
}
on('pgnFile', 'change', e => {
  loadPgnFile(e.currentTarget.files[0]);
  e.currentTarget.value = '';
});
on('importCard', 'dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  e.currentTarget.classList.add('dragging');
});
on('importCard', 'dragleave', e => {
  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('dragging');
});
on('importCard', 'drop', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  e.currentTarget.classList.remove('dragging');
  if (e.dataTransfer.files.length !== 1) { toast('Arrastra un solo archivo de partida.'); return; }
  loadPgnFile(e.dataTransfer.files[0]);
});
on('bImp', 'click', importPGN);
on('bRetryAnalysis', 'click', () => {
  G.an.forEach((a, i) => { if (a?.failed) delete G.an[i]; });
  render();
  pump();
});
on('impTxt', 'input', () => { $('impErr').hidden = true; $('impTxt').removeAttribute('aria-invalid'); });
on('segImp', 'click', e => { const b = e.target.closest('.opt'); if (!b) return; S.imp = b.dataset.v; save('ajz-set', S); document.querySelectorAll('#segImp .opt').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
document.querySelectorAll('#segImp .opt').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === S.imp)));
on('sheet', 'click', e => { const b = e.target.closest('.mv'); if (b) setView(+b.dataset.i + 1, false); });
on('keys', 'click', e => { const b = e.target.closest('.km'); if (b) { setView(+b.dataset.v, false); if (isPhone()) scrollToBoard(); } });
document.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) { audioInit(); openHistory(b.dataset.h, Number(b.dataset.ply)); } });
on('pzGrid', 'click', e => { const b = e.target.closest('[data-p]'); if (b) { audioInit(); startPuzzle(b.dataset.p); if (G.mode === 'puzzle' && G.puz.id === b.dataset.p) focusSquare(boardCursor); } });
on('pzNext', 'click', () => { audioInit(); nextPuzzle(); });
on('pzFilters', 'click', e => {
  const b = e.target.closest('[data-filter]');
  if (!b) return;
  puzzleFilter = b.dataset.filter;
  $('pzFilters').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderPuzzles();
});
on('bReset', 'click', e => {
  const b = e.currentTarget, l = b.querySelector('span');
  if (b.dataset.armed !== '1') { b.dataset.armed = '1'; l.textContent = 'Toca otra vez para borrar'; b.classList.add('warnb'); setTimeout(() => { b.dataset.armed = ''; l.textContent = 'Borrar estadísticas'; b.classList.remove('warnb'); }, 4000); return; }
  b.dataset.armed = ''; l.textContent = 'Borrar estadísticas'; b.classList.remove('warnb');
  ST = normStats(null); H = []; PZ = new Set(); DAYS = []; save('ajz-dias', DAYS);
  persistStats(); savePz(); renderPuzzles(); toast('Estadísticas, historial y ejercicios borrados.');
});
on('graph', 'click', e => {
  const r = $('graph').getBoundingClientRect(), n = G.ucis.length;
  if (!n || liveHidden()) return;
  const f = (e.clientX - r.left - 44) / (r.width - 58);
  setView(Math.round(Math.max(0, Math.min(1, f)) * n), false);
});
on('moveRange', 'input', e => setView(+e.target.value, false));
on('themes', 'click', e => { const b = e.target.closest('.thO'); if (!b) return; S.theme = b.dataset.v; save('ajz-set', S); renderSettings(); applyAppearance(); });
on('appearance', 'click', e => { const b = e.target.closest('.opt'); if (!b) return; S.appearance = b.dataset.v; save('ajz-set', S); renderSettings(); applyAppearance(); });
['sound', 'anim', 'coords', 'bar', 'live', 'learn'].forEach(k => on('s_' + k, 'change', e => { S[k] = e.target.checked; save('ajz-set', S); if (k === 'sound') audioInit(); if (k === 'anim') applyAppearance(); render(); }));
document.addEventListener('click', e => {
  const tk = e.target.closest('[data-act="top"]');
  if (tk) { $('rkNet').dataset.key = tk.dataset.key; renderRanked(); return; }
  const b = e.target.closest('[data-act],[data-rv]');
  if (!b) return;
  audioInit();
  if (b.dataset.rv) { openVs(RIVALS.find(r => r.id === b.dataset.rv)); return; }
  const a = b.dataset.act;
  if (a === 'lvl') startLevel(+b.dataset.e); else if (a === 'place') startPlacement(); else if (a === 'prof') openProf(); else if (a === 'find') findRival(); else if (a === 'online') openOnline();
});
on('bProf', 'click', () => openProf());
on('vsPlay', 'click', startRated);
on('vsOther', 'click', () => findRival(VSR && VSR.id));
on('vsTc', 'click', e => { const b = e.target.closest('.tcO'); if (!b) return; VSTC = b.dataset.v; PP.tcOpen.vs = false; renderVsTc(); $('vsTc').querySelector('.tcSum')?.focus(); });
on('pfSave', 'click', saveProfile);
on('pfAlias', 'keydown', e => { if (e.key === 'Enter' && !e.isComposing) saveProfile(); });
on('pfAlias', 'input', () => { $('pfErr').hidden = true; $('pfAlias').removeAttribute('aria-invalid'); renderPfPreview(true); });
window.addEventListener('resize', () => drawEloChart());
document.addEventListener('keydown', e => {
  // El selector desplegado recibe Escape y Tab antes que la ventana que lo contiene.
  if (e.target.closest?.('option') || (e.target.tagName === 'SELECT' && CSS.supports('selector(select:open)') && e.target.matches(':open'))) return;
  if (e.key === 'Escape') {
    if (PROMO) resolvePromotion(0);
    else if (!$('mProf').hidden && !$('pfCrop').hidden) cancelCrop();
    else if (document.querySelector('.modal:not([hidden])')) closeModals();
    else if (!$('mEnd').hidden) closeEnd();
    else if (RESIGNT) clearResign();
    return;
  }
  const dialog = document.querySelector('.modal:not([hidden])') || (PROMO ? $('promo') : null);
  if (dialog) { keepDialogFocus(e, dialog); return; }
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
  if (e.key === '?') { e.preventDefault(); openModal('mKeys'); return; }
  if (ROUTE !== 'jugar' || !G || idle()) return;
  if (e.target !== document.body && e.target !== $('main') && !e.target.closest('#v-jugar')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); setView(G.view - 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); audioInit(); setView(G.view + 1); }
  else if (e.key === 'Home') { e.preventDefault(); setView(0); }
  else if (e.key === 'End') { e.preventDefault(); setView(G.ucis.length, false); }
  else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); G.flip = !G.flip; render(); saveGame(); }
});
/*INTERFAZ*/
// ───── App instalable: manifiesto (solo con servidor) y service worker (solo en contextos seguros).
function pwaInit() {
  if (window.claude || !/^https?:$/.test(location.protocol) || /prueba[\w-]*\.html$/.test(location.pathname)) return;
  const l = document.createElement('link'); l.rel = 'manifest'; l.href = siteUrl('manifest.webmanifest'); document.head.append(l);
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register(siteUrl('sw.js')).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const sw = navigator.serviceWorker.controller;
    if (!had || !sw) return;
    // La página se pide a la red al abrirla, así que tras publicar casi siempre ya es la versión que trae el
    // service worker nuevo (build.py pone la misma versión aquí y en sw.js). Solo hay que recargar si esta
    // página vino de la copia vieja (sin conexión o con la red muy lenta).
    const ch = new MessageChannel();
    ch.port1.onmessage = e => { if (!String(e.data).endsWith('__JC_BUILD__')) toast('Hay una versión nueva de JaqueChess: recarga la página para usarla.'); };
    try { sw.postMessage('version', [ch.port2]); } catch (e) {}
  });
}
/*EN_LINEA*/
const RO = new ResizeObserver(() => sizeBoard());
RO.observe($('app'));
const RG = new ResizeObserver(scheduleGraph);
RG.observe($('fig'));
window.addEventListener('resize', sizeBoard);
window.addEventListener('load', sizeBoard);
// The view slides in with a transform: measure the board again when it settles (and once the fonts are in).
document.addEventListener('animationend', e => { if (e.target === $('v-jugar') && ROUTE === 'jugar') snapBoard(); });
try { document.fonts.ready.then(() => sizeBoard()); } catch (e) {}
// Coach text that does not fit (short screens) fades at the bottom while there is more to read.
const coachFade = () => {
  if (LAY === 'match' || ROUTE !== 'jugar' || idle()) return;
  const m = $('cMain'), c = $('coach'), more = $('coachMore');
  m.classList.toggle('ovf', m.scrollHeight - m.scrollTop - m.clientHeight > 2);
  const compact = c.classList.contains('compact');
  const hidden = LAY !== 'phone' || G?.mode === 'puzzle' || (compact && ![$('cTx'), $('cRe')].some(t => t.scrollHeight > t.clientHeight + 2));
  if (more.hidden !== hidden) more.hidden = hidden;
  if (hidden) return;
  more.setAttribute('aria-expanded', String(!compact));
  const label = compact ? 'Ver más' : 'Ver menos';
  if (more.textContent !== label) more.textContent = label;
};
let coachRaf = 0;
const coachLater = () => { cancelAnimationFrame(coachRaf); coachRaf = requestAnimationFrame(coachFade); };
$('cMain').addEventListener('scroll', coachFade, { passive: true });
new MutationObserver(coachLater).observe($('cMain'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
new ResizeObserver(coachLater).observe($('coach'));
// Move list: a row half-hidden at the top fades out (class .sc while scrolled).
$('sheet').addEventListener('scroll', () => $('sheet').classList.toggle('sc', $('sheet').scrollTop > 2), { passive: true });
try { matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)').addEventListener('change', sizeBoard); } catch (e) {}

function start(hot) {
  railState();
  applyAppearance();
  savedSession = savedGame(hot?.game) || savedGame(load('ajz-game'));
  setup(newG({ mode: 'idle', me: lobbyMe() }), []);
  renderHeaderChip();
  onRoute();
  render();
  try { if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => ({ game: parkedGame() || (idle() ? savedSession : serialize()) })); } catch (e) {}
  initCaps();
  netStart();
  pwaInit();
  window.__ajz = { get G() { return G; }, E, setView, render, startPuzzle, um: u => userMove(findUci(u)), get RT() { return RT; }, get PROF() { return PROF; } };
}
const hot = window.claude && window.claude.hot;
if (hot && typeof hot.ready === 'function') hot.ready(start); else start(hot && hot.data ? hot.data : {});
}
