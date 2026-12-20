// Analizar · el visor solo lee el historial. La partida cambia al pulsar «Revisar».
const archive = { latest: null, game: null, frames: [], ply: 0, page: 0, result: '', importing: false };
const gamesPerPage = 5;
const foldSearch = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const gameOpening = g => g.variant && g.variant !== 'standard' ? VARS[g.variant]?.name : opName(g.op);
function archiveOpponent(g) {
  if (g.cmp === 'online') return historyRival(g) + (g.rated === false ? ' · Amistosa' : ' · En línea');
  if (g.cmp === 'rated') return 'Reto contra ' + historyRival(g);
  return historyRival(g);
}
function archiveRow(g) {
  const outcome = gameOutcome(g), who = archiveOpponent(g), opening = gameOpening(g);
  const moves = g.ucis.split(' ').filter(Boolean), n = Math.ceil(moves.length / 2);
  const tc = tcObj(g.tc), me = g.me === -1 ? 'Negras' : 'Blancas';
  const time = tc.base ? tc.name : 'Sin reloj';
  const source = opening ? who : tc.base ? TCAT[tcCat(tc)] : 'Ajedrez estándar';
  const date = new Date(g.date), today = new Date();
  const day = isNaN(date) ? '' : dayKey(today) === dayKey(date) ? 'Hoy' :
    date.toLocaleDateString('es', { day: 'numeric', month: 'short', year: today.getFullYear() === date.getFullYear() ? undefined : 'numeric' });
  const hour = isNaN(date) ? '' : date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  const acc = typeof g.acc === 'number' ? '<b>' + g.acc + ' %</b><small>Precisión</small>' : '';
  const delta = typeof g.d === 'number' ? (g.d >= 0 ? '+' : '−') + Math.abs(g.d) + ' Elo' :
    typeof g.est === 'number' ? 'Elo ' + g.est : '';
  const id = esc(g.id), title = esc(opening || who);
  return '<div class="archiveRow">' +
    '<button type="button" class="archivePick" data-preview="' + id + '" aria-controls="anaLast" aria-pressed="' + (g === archive.game) + '">' +
    '<span class="sr-only">Vista previa: </span>' + miniBoard(fenOfSession(g), g.me === -1, moves.at(-1)) +
    '<span class="archiveTitle"><b title="' + title + '">' + title + '</b><span title="' + esc(source) + '">' + esc(source) + '</span>' +
    '<small><i class="side' + (g.me === -1 ? ' black' : '') + '" title="' + me + '"></i><span class="sr-only">' + me + ', </span>' +
    n + (n === 1 ? ' jugada' : ' jugadas') + ' · ' + time + '</small></span>' +
    '<span class="archiveAcc">' + acc + '</span><span class="archiveResult" title="' + day + ' ' + hour + '"><b class="' + outcome + '">' + resultNames[outcome] +
    '</b><span>' + (delta || day) + '</span><small>' + (delta ? day : hour) + '</small></span></button>' +
    '<button type="button" class="archiveOpen" data-h="' + id + '" title="Revisar partida" aria-label="Revisar partida: ' +
    esc(who + ', ' + day + ' ' + hour) + '">' + ic('arrow') + '</button></div>';
}
function renderHistory() {
  const q = foldSearch($('anaSearch').value.trim());
  const matches = !q ? H : H.filter(g => foldSearch([archiveOpponent(g), gameOpening(g), tcObj(g.tc).name].join(' ')).includes(q));
  for (const b of $('anaFilters').children) {
    const key = b.dataset.result;
    b.setAttribute('aria-pressed', String(key === archive.result));
    b.firstElementChild.textContent = key ? matches.filter(g => gameOutcome(g) === key).length : matches.length;
  }
  const list = archive.result ? matches.filter(g => gameOutcome(g) === archive.result) : matches;
  const n = list.length;
  archive.page = Math.max(0, Math.min(archive.page, Math.ceil(n / gamesPerPage) - 1));
  const first = archive.page * gamesPerPage, page = list.slice(first, first + gamesPerPage);
  const selected = page.includes(archive.game) ? archive.game : page[0] || archive.game;
  showDiagram(selected);
  $('anaHist').innerHTML = page.map(archiveRow).join('');
  $('anaNone').hidden = n !== 0;
  $('anaPages').hidden = n <= gamesPerPage;
  $('anaPagePrev').disabled = !first;
  $('anaPageNext').disabled = first + page.length >= n;
  $('anaPage').textContent = n ? (first + 1) + '–' + (first + page.length) + ' de ' + n : '';
  $('anaCount').textContent = n + (n === 1 ? ' partida' : ' partidas') + (n > gamesPerPage ? '. Página ' + (archive.page + 1) : '');
}

function showDiagram(g) {
  const review = $('anaReview'), info = $('anaInfo');
  const changed = archive.game !== g || !archive.frames.length;
  archive.game = g;
  if (changed) {
    const frames = [];
    try {
      replaySession(g || { ucis: legalExample.moves }, frames);
    } catch {
      frames.length = 0;
    }
    archive.frames = frames;
    archive.ply = g ? Math.max(0, frames.length - 1) : 9;
  }
  if (g) {
    const winner = g.res === '1-0' ? 1 : g.res === '0-1' ? -1 : 0;
    const reason = g.reason === 'resign' ? 'por abandono' : reasonText({ reason: g.reason, winner });
    const outcome = gameOutcome(g), score = winner === 1 ? ['1', '0'] : winner === -1 ? ['0', '1'] : ['½', '½'];
    const title = historyRival(g);
    const name = !g.riv && !g.cmp ? '<span>Computadora · </span>' + esc((LEVELS[g.level] || LEVELS.medio).name) : esc(title);
    info.innerHTML = historyAvatar(g) + '<div><h2 id="anaName" title="' + esc(title) + '">' + name + '</h2>' +
      '<p><strong class="' + outcome + '">' + resultNames[outcome] + '</strong> ' + esc(reason) + '</p></div>' +
      '<div class="anaTally"><span class="anaScore" role="img" aria-label="Blancas ' + score[0] + ', negras ' + score[1] + '">' +
      '<b>' + score[0] + '</b><b>' + score[1] + '</b></span>' +
      (typeof g.acc === 'number' ? '<small>' + g.acc + ' % <span>precisión</span></small>' : '') + '</div>';
    review.dataset.h = g.id;
    delete review.dataset.home;
    review.innerHTML = 'Revisar partida' + ic('arrow');
  } else {
    info.innerHTML = '<div><p>Partida comentada</p><h2 id="anaName">' + esc(legalExample.title) + '</h2></div>';
    delete review.dataset.h;
    review.dataset.home = 'example';
    review.innerHTML = 'Estudiar partida' + ic('arrow');
  }
  const valid = archive.frames.length > 0;
  $('anaLast').classList.toggle('example', !g);
  $('anaNote').hidden = !!g && valid;
  review.disabled = !valid;
  $('anaRange').max = Math.max(0, archive.frames.length - 1);
  $('anaRange').disabled = archive.frames.length < 2;
  setDiagramPly(archive.ply);
  if (changed && !reducedMotion()) $('anaBoard').firstChild.animate([{ opacity: .48 }, { opacity: 1 }], { duration: 170 });
}
function setDiagramPly(ply, slide = false) {
  const last = Math.max(0, archive.frames.length - 1);
  const previous = archive.ply;
  const k = archive.ply = Math.min(last, Math.max(0, ply));
  const frame = archive.frames[k], flip = archive.game?.me === -1;
  const board = $('anaBoard'), fen = frame?.fen || START;
  const pieces = miniPieces(fen);
  if (!board.firstChild) board.innerHTML = miniBoard(fen, flip, frame?.u);
  const cells = board.firstChild.children;
  if (board._flip !== flip) {
    board._flip = flip;
    for (let i = 0; i < 8; i++) {
      cells[i * 8].dataset.rank = flip ? i + 1 : 8 - i;
      cells[56 + i].dataset.file = 'abcdefgh'[flip ? 7 - i : i];
    }
  }
  // Actualizar desde el FEN, incluso al saltar entre capturas, enroques y variantes.
  for (let i = 0; i < 64; i++) {
    const j = flip ? 63 - i : i, cell = cells[i];
    if (cell._piece !== undefined && cell._piece !== pieces[j]) cell.innerHTML = miniPiece(pieces[j]);
    cell._piece = pieces[j];
    cell.classList.toggle('last', !!frame?.u?.includes('abcdefgh'[j & 7] + (8 - (j >> 3))));
  }
  if (slide && Math.abs(k - previous) === 1 && !reducedMotion()) {
    const move = archive.frames[Math.max(k, previous)];
    if (!move.u.includes('@') && !move.label.includes('O-O')) {
      // Al deshacer una captura vuelven dos piezas. La UCI indica cuál se desplaza.
      const indexOf = offset => {
        const index = (8 - Number(move.u[offset + 1])) * 8 + 'abcdefgh'.indexOf(move.u[offset]);
        return flip ? 63 - index : index;
      };
      const start = indexOf(k > previous ? 0 : 2), dest = indexOf(k > previous ? 2 : 0);
      const piece = cells[dest].firstElementChild;
      if (piece) {
        const x = ((start & 7) - (dest & 7)) / .95, y = ((start >> 3) - (dest >> 3)) / .95;
        piece.style.zIndex = 1;
        const motion = piece.animate([{ transform: pose(x, y, 1) }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
        motion.onfinish = motion.oncancel = () => piece.style.removeProperty('z-index');
      }
    }
  }
  const focused = document.activeElement;
  $('anaFirst').disabled = $('anaPrev').disabled = !k;
  $('anaNext').disabled = $('anaEnd').disabled = k === last;
  $('anaReview').dataset.ply = k;
  const range = $('anaRange');
  if (focused?.disabled && focused.closest('.anaSteps')) range.focus({ preventScroll: true });
  range.value = k;
  range.style.setProperty('--played', (last ? 100 * k / last : 0) + '%');
  const label = frame?.label || 'Sin posición';
  range.setAttribute('aria-valuetext', label + ' · ' + k + ' de ' + last);
  $('anaMove').textContent = label;
  if (!frame) $('anaNote').textContent = 'No se pudo reconstruir esta partida.';
  else if (!archive.game) $('anaNote').textContent = legalExample.notes[k];
}
on('anaRange', 'input', e => setDiagramPly(e.target.valueAsNumber));
on('anaFirst', 'click', () => setDiagramPly(0));
on('anaPrev', 'click', () => setDiagramPly(archive.ply - 1, true));
on('anaNext', 'click', () => setDiagramPly(archive.ply + 1, true));
on('anaEnd', 'click', () => setDiagramPly(archive.frames.length - 1));
on('v-analizar', 'keydown', e => {
  if (e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  setDiagramPly(archive.ply + (e.key === 'ArrowLeft' ? -1 : 1), true);
});
on('anaHist', 'click', e => {
  const b = e.target.closest('[data-preview]');
  if (!b) return;
  const g = H.find(x => x.id === b.dataset.preview);
  if (!g) return;
  for (const a of $('anaHist').querySelectorAll('[data-preview]')) a.setAttribute('aria-pressed', String(a === b));
  showDiagram(g);
  const viewer = $('anaLast'), rect = viewer.getBoundingClientRect();
  if (rect.top < $('topbar').offsetHeight || rect.bottom > innerHeight - $('tabbar').offsetHeight) {
    viewer.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
});
function filterArchive(result) {
  archive.result = result;
  archive.page = 0;
  renderHistory();
}
on('anaSearch', 'input', () => filterArchive(archive.result));
on('anaFilters', 'click', e => {
  const b = e.target.closest('[data-result]');
  if (b) filterArchive(b.dataset.result);
});
on('anaClear', 'click', () => {
  $('anaSearch').value = '';
  filterArchive('');
  $('anaSearch').focus();
});
function turnArchivePage(step) {
  archive.page += step;
  renderHistory();
  $('anaLibT').focus({ preventScroll: true });
  if ($('anaLibrary').getBoundingClientRect().top < $('topbar').offsetHeight) $('anaLibrary').scrollIntoView({ block: 'start' });
}
on('anaPagePrev', 'click', () => turnArchivePage(-1));
on('anaPageNext', 'click', () => turnArchivePage(1));

function archivePane(importing) {
  const inline = H.length <= 2;
  archive.importing = importing && !inline;
  $('anaLibrary').hidden = !H.length || archive.importing;
  $('anaSwitch').classList.toggle('jump', inline);
  $('anaSwitch').innerHTML = archive.importing ? ic('prev') + 'Tus partidas' : ic('upload') + 'Importar PGN';
  $('importCard').hidden = !inline && !archive.importing;
  $('anaStudies').hidden = !!H.length && !archive.importing;
  if (!$('anaStudies').hidden && !$('anaLines').firstChild) {
    $('anaLines').innerHTML = openings.map((s, i) => '<button type="button" data-line="' + i + '">' +
      sessionMini({ ucis: s.moves.slice(0, 5) }) + '<span>' + esc(s.title) + '</span>' + ic('next') + '</button>').join('');
  }
}
on('anaLines', 'click', e => {
  const b = e.target.closest('[data-line]');
  if (b) openStudy(openings[b.dataset.line], 5);
});
on('anaSwitch', 'click', () => {
  const toGames = archive.importing;
  archivePane(!toGames);
  const target = $(toGames ? 'anaLibT' : 'impTxt');
  target.focus({ preventScroll: true });
  $(toGames ? 'anaLibrary' : 'importCard').scrollIntoView({ block: 'nearest' });
});
function renderAnaPage(importing = archive.importing) {
  if (archive.latest !== H[0]?.id) {
    archive.latest = H[0]?.id;
    archive.game = null;
    archive.frames = [];
    archive.result = '';
    archive.page = 0;
    $('anaSearch').value = '';
  }
  $('anaQuery').hidden = $('anaFilters').hidden = H.length < 3;
  archivePane(importing);
  $('pgnExport').hidden = !G || idle() || G.mode === 'puzzle' || !G.ucis.length;
  $('pgnTitle').textContent = G?.study ? G.title + ' · PGN con comentarios' : 'Partida actual';
  $('pgnOut').hidden = true;
  renderHistory();
}
