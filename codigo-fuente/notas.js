// Todas las evaluaciones llegan desde blancas. La nota se calcula desde el
// bando que acaba de mover, tanto en la partida como en la revisión y el repaso.
const MATEV = 100000, VALS = [0, 100, 300, 300, 500, 900, 20000];
const winPct = cp => 100 / (1 + Math.exp(-0.00368208 * cp));
const accOf = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

function materialAtStake(a, b, uci, meta) {
  // Al coronar solo se arriesga el peón. Descontar también la captura
  // realizada y el material que se perdía incluso con la mejor jugada.
  const promo = uci.length > 4 ? VALS['nbrq'.indexOf(uci[4]) + 2] - 100 : 0;
  const took = VALS[meta.ct || 0] + promo, dest = uci.slice(2, 4);
  let hang = Math.max((b.lastSac || 0) - promo, b.cap && b.capSq !== dest ? b.gain - took : 0);
  if (a.reply && b.best === a.reply && a.bl != null && b.bl != null) hang = Math.min(hang, a.bl - (took - b.bl));
  const miss = a.cap && uci !== a.best && a.capSq !== dest ? a.gain - took : 0;
  return { hang, miss, took };
}

// Una ventaja decisiva satura la curva de probabilidad. Conservar sensibilidad
// al perder varios peones de evaluación, sin contar el ruido de +40 a +30.
function positionalLoss(cp, next) {
  const clamp = score => Math.max(-1600, Math.min(1600, score));
  const margin = Math.max(25, Math.min(Math.abs(cp), Math.abs(next)) * .1);
  return Math.min(7.5, Math.max(0, clamp(cp) - clamp(next) - margin) / 45);
}

function gradeMove(a, b, uci, mover, meta, recap, late = false) {
  const cp = a.score * mover, next = b.score * mover, cpLoss = Math.max(0, cp - next);
  const before = winPct(cp), after = winPct(next);
  const forced = a.n === 1, mate = b.over === 'mate', draw = !!b.over && !mate;
  const isBest = uci === a.best, hadMate = a.mate * mover > 0, keptMate = b.mate * mover > 0;
  const matedAnyway = a.mate * mover < 0, allowsMate = b.mate * mover < 0;
  const wloss = isBest || mate || forced ? 0 : Math.max(0, before - after);
  // El atacante ya gastó una de sus jugadas; al defenderse todavía le
  // quedan al rival las mismas. Mates y centipeones no son intercambiables.
  const delay = hadMate && keptMate ? 1 + Math.abs(b.mate) - Math.abs(a.mate) : 0;
  const sooner = matedAnyway && allowsMate ? Math.abs(a.mate) - Math.abs(b.mate) : 0;
  let loss = wloss, why = '', mat = '';
  if (!isBest && !mate && !forced) {
    if (!a.mate && !b.mate) {
      loss = Math.max(loss, after > 10 && after < 90 ? (winPct(cpLoss) - 50) * .5 : positionalLoss(cp, next));
    }
    if (delay > 0) {
      const short = Math.abs(a.mate) <= 4;
      loss = Math.abs(a.mate) === 1 ? 6.5 : Math.min(short ? 7 : 4.5, delay * (short ? 2 : 1));
      why = 'slower';
    }
    if (sooner > 0) {
      loss = Math.min(6, sooner * 1.5);
      why = 'sooner';
    }
    // Entrar en una tabla de finales puede revelar un mate largo que la
    // búsqueda anterior aún no veía en una posición ya perdida.
    if (allowsMate && !matedAnyway && !(b.tb && before <= 2.5 && Math.abs(b.mate) > 3)) {
      loss = Math.max(loss, before >= 25 ? 25 : before > 2.5 || Math.abs(b.mate) <= 3 ? 10 : 6);
    }
    if (hadMate && !keptMate) {
      loss = Math.max(loss, after >= 97.5 || Math.abs(a.mate) > 4 ? 6 : 8.5);
      why = 'missed';
    }
    if (!keptMate && !matedAnyway) {
      const { hang, miss } = materialAtStake(a, b, uci, meta);
      const cost = v => {
        if (late && v === 100 && !a.mate && !b.mate && cpLoss >= 85) return 5.5;
        if (v < 200 || (!hadMate && cpLoss < v / 2)) return 0;
        return (winPct(Math.min(v, hadMate ? 900 : cpLoss, 900)) - 50) * .5;
      };
      const mh = cost(hang), mm = after >= 97.5 || before <= 2.5 ? Math.min(cost(miss), 7.5) : cost(miss);
      if (Math.max(mh, mm) > loss) { loss = Math.max(mh, mm); mat = mh >= mm ? 'hang' : 'miss'; }
    }
  }

  // La segunda línea solo acredita ESA jugada, no todas las jugadas que
  // parecen iguales al volver a buscar desde la posición siguiente.
  const comparable = a.second != null && (a.secondDepth == null || Math.abs(a.depth - a.secondDepth) <= 1);
  const gap = comparable ? (a.score - a.second) * mover : null;
  const second = comparable ? winPct(a.second * mover) : null;
  const deciding = late || before >= 95 || before <= 5 || hadMate || matedAnyway || draw;
  const tied = !deciding && a.secondUci === uci && comparable && gap >= 0 && gap <= 3 &&
    !b.mate && Math.abs(cp - next) <= 5 && loss <= .4 && !!a.sf === !!b.sf &&
    (a.secondDepth == null || a.depth === a.secondDepth);
  // La primera opción de una lista de tablas o mates equivalentes no es
  // especial. Reservar la estrella para una diferencia que importe.
  const precise = comparable && (hadMate ? keptMate && delay <= 0 && gap >= 2 :
    gap >= 25 && before - second >= 2 && second < 95);
  const consistent = !matedAnyway && !allowsMate && (!hadMate || keptMate && delay <= 0) &&
    (!draw || before <= 52) && before - after <= 2.5 && (!late || cpLoss <= 50 || keptMate);
  const standout = isBest && consistent && (!deciding || precise);
  let c = forced ? 'forzada' : mate || standout || tied ? 'excelente' :
    loss <= 1.6 ? 'muybueno' : loss <= 5 ? 'bueno' : loss <= 8 ? 'impreciso' : 'malo';
  if (c === 'excelente' && isBest && !mate && !recap && after >= 38 && a.n > 1 && !a.tb && !draw) {
    const regained = meta.esc && meta.cap && b.bl != null && materialAtStake(a, b, uci, meta).took - b.bl > -200;
    const sac = meta.pc >= 2 && meta.pc <= 5 && b.lastSac >= 200 && !regained && (before < 96 || (second != null && second < 85));
    const only = second != null && second < 30 && before - second >= 22 && !meta.cap && !meta.chk && !meta.esc && after <= 93;
    if (sac || only) { c = 'maestra'; why = sac ? 'sac' : 'only'; }
  }
  if (!forced && !mate && !why && c === 'muybueno') {
    if (hadMate && keptMate && delay === 0) why = 'sameMate';
    else if (matedAnyway && allowsMate && sooner === 0) why = 'defense';
    else if (a.tb && b.tb && cp === 0 && next === 0) why = 'holds';
    else if (isBest) why = 'preferred';
  }
  return { c, loss, wloss, before, after, isBest, why, mat, best: a.bestSan, bestUci: a.best, mover };
}
