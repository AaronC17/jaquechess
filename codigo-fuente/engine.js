function createEngine() {
  const KN = [-33, -31, -18, -14, 14, 18, 31, 33], KG = [-17, -16, -15, -1, 1, 15, 16, 17], BD = [-17, -15, 15, 17], RD = [-16, -1, 1, 16];
  const MATE = 100000, INF = 1000000, MB = MATE - 1000, MAXPLY = 64, STK = 4096, FILES = 'abcdefgh';
  // Variants, as Lichess names them. 0 is ordinary chess.
  const VARIANTS = ['standard', 'chess960', 'kingofthehill', 'threecheck', 'racingkings', 'horde', 'antichess', 'atomic', 'crazyhouse'];
  const STD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const STARTS = {
    standard: STD, kingofthehill: STD, atomic: STD,
    threecheck: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1',
    racingkings: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1',
    horde: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1',
    antichess: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1',
    crazyhouse: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1'
  };
  let V = 0;
  const board = new Int8Array(128), kingSq = new Int32Array(2), cnt = new Int32Array(13);
  const kStart = new Int32Array(2), crook = new Int32Array(4), CM = new Int8Array(128);
  const promoted = new Uint8Array(128), pocket = new Int32Array(13), checks = new Int32Array(2);
  let side = 1, castle = 0, ep = -1, half = 0, full = 1, sp = 0, h1 = 0, h2 = 0, expTop = 0;
  const uMove = new Int32Array(STK), uCap = new Int8Array(STK), uCas = new Int8Array(STK), uEp = new Int16Array(STK), uHalf = new Int16Array(STK), uH1 = new Int32Array(STK), uH2 = new Int32Array(STK);
  const uK = new Int32Array(STK * 2), uChk = new Int8Array(STK), uProm = new Int8Array(STK), uExp = new Int32Array(STK);
  let expSq, expPc;
  let seed = 0x2545F491;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const Z1 = new Int32Array(1664), Z2 = new Int32Array(1664), ZC1 = new Int32Array(16), ZC2 = new Int32Array(16), ZE1 = new Int32Array(128), ZE2 = new Int32Array(128);
  for (let i = 0; i < 1664; i++) { Z1[i] = rnd(); Z2[i] = rnd(); }
  for (let i = 0; i < 16; i++) { ZC1[i] = rnd(); ZC2[i] = rnd(); }
  for (let i = 0; i < 128; i++) { ZE1[i] = rnd(); ZE2[i] = rnd(); }
  const ZS1 = rnd(), ZS2 = rnd();
  const ZK1 = new Int32Array(16), ZK2 = new Int32Array(16), ZP1 = new Int32Array(13 * 24), ZP2 = new Int32Array(13 * 24);
  for (let i = 0; i < 16; i++) { ZK1[i] = rnd(); ZK2[i] = rnd(); }
  for (let i = 0; i < 13 * 24; i++) { ZP1[i] = rnd(); ZP2[i] = rnd(); }
  const xp = (p, s) => { const i = (p + 6) * 128 + s; h1 ^= Z1[i]; h2 ^= Z2[i]; };
  const sqName = s => FILES[s & 7] + (8 - (s >> 4));
  const nameSq = n => (8 - (n.charCodeAt(1) - 48)) * 16 + (n.charCodeAt(0) - 97);
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const near = (a, b) => Math.abs((a >> 4) - (b >> 4)) <= 1 && Math.abs((a & 7) - (b & 7)) <= 1;

  function pocketAdd(p) {
    const i = (p + 6) * 24, c = pocket[p + 6];
    if (c < 23) { h1 ^= ZP1[i + c] ^ ZP1[i + c + 1]; h2 ^= ZP2[i + c] ^ ZP2[i + c + 1]; }
    pocket[p + 6] = c + 1;
  }
  function pocketSub(p) {
    const i = (p + 6) * 24, c = pocket[p + 6];
    if (c <= 23) { h1 ^= ZP1[i + c] ^ ZP1[i + c - 1]; h2 ^= ZP2[i + c] ^ ZP2[i + c - 1]; }
    pocket[p + 6] = c - 1;
  }

  function load(fen, variant) {
    V = typeof variant === 'number' ? variant : Math.max(0, VARIANTS.indexOf(variant || 'standard'));
    if (V === 7 && !expSq) { expSq = new Int16Array(STK * 10); expPc = new Int8Array(STK * 10); }
    board.fill(0); cnt.fill(0); promoted.fill(0); pocket.fill(0); checks.fill(0);
    kingSq[0] = kingSq[1] = -1;
    let s = String(fen).trim(), pk = '';
    const br = s.match(/^([^\s\[]+)\[([^\]]*)\]/);
    if (br) { pk = br[2]; s = br[1] + s.slice(br[0].length); }
    const parts = s.split(/\s+/);
    let rows = parts[0].split('/');
    if (rows.length === 9) { pk = rows[8]; rows = rows.slice(0, 8); }
    for (let r = 0; r < 8; r++) {
      let f = 0;
      const row = rows[r] || '';
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch >= '1' && ch <= '8') { f += ch.charCodeAt(0) - 48; continue; }
        if (ch === '~') { if (f > 0) promoted[r * 16 + f - 1] = 1; continue; }
        const lo = ch.toLowerCase(), t = 'pnbrqk'.indexOf(lo) + 1;
        if (!t || f > 7) continue;
        const p = ch === lo ? -t : t, sq = r * 16 + f;
        board[sq] = p; cnt[p + 6]++;
        if (t === 6 && kingSq[p > 0 ? 0 : 1] < 0) kingSq[p > 0 ? 0 : 1] = sq;
        f++;
      }
    }
    for (const ch of pk) { const lo = ch.toLowerCase(), t = 'pnbrq'.indexOf(lo) + 1; if (t) pocket[(ch === lo ? -t : t) + 6]++; }
    side = parts[1] === 'b' ? -1 : 1;
    parseCastle(parts[2] || '-');
    ep = parts[3] && parts[3] !== '-' ? nameSq(parts[3]) : -1;
    let k = 4;
    if (parts[k] && /^\d\+\d$/.test(parts[k])) { const c = parts[k].split('+'); checks[0] = Math.max(0, 3 - c[0]); checks[1] = Math.max(0, 3 - c[1]); k++; }
    half = parseInt(parts[k] || '0', 10) || 0;
    full = parseInt(parts[k + 1] || '1', 10) || 1;
    const tail = parts[k + 2] && parts[k + 2].match(/^\+(\d)\+(\d)$/);
    if (tail) { checks[0] = Math.min(3, +tail[1]); checks[1] = Math.min(3, +tail[2]); }
    sp = 0; expTop = 0;
    rehash();
  }

  function parseCastle(c) {
    castle = 0; crook.fill(-1);
    kStart[0] = kingSq[0]; kStart[1] = kingSq[1];
    if (V !== 4 && V !== 6 && c !== '-') {
      for (const ch of c) {
        const white = ch !== ch.toLowerCase(), si = white ? 0 : 1, k = kingSq[si], rank = white ? 112 : 0, rook = white ? 4 : -4, lo = ch.toLowerCase();
        if (k < 0 || (k & 0x70) !== rank) continue;
        let rs = -1, ks = false;
        if (lo === 'k' || lo === 'q') {
          ks = lo === 'k';
          if (V !== 1) { rs = rank + (ks ? 7 : 0); if (board[rs] !== rook || k !== rank + 4) rs = -1; }
          else if (ks) { for (let f = 7; f > (k & 7); f--) if (board[rank + f] === rook) { rs = rank + f; break; } }
          else { for (let f = 0; f < (k & 7); f++) if (board[rank + f] === rook) { rs = rank + f; break; } }
        } else if (lo >= 'a' && lo <= 'h') {
          const f = lo.charCodeAt(0) - 97;
          if (board[rank + f] === rook && f !== (k & 7)) { rs = rank + f; ks = f > (k & 7); }
        }
        if (rs < 0) continue;
        const bit = si * 2 + (ks ? 0 : 1);
        castle |= 1 << bit; crook[bit] = rs;
      }
    }
    CM.fill(15);
    if (kStart[0] >= 0) CM[kStart[0]] &= 12;
    if (kStart[1] >= 0) CM[kStart[1]] &= 3;
    for (let b = 0; b < 4; b++) if (crook[b] >= 0) CM[crook[b]] &= 15 ^ (1 << b);
  }

  function rehash() {
    h1 = 0; h2 = 0;
    for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && board[sq]) xp(board[sq], sq);
    h1 ^= ZC1[castle]; h2 ^= ZC2[castle];
    toggleEpHash();
    if (side < 0) { h1 ^= ZS1; h2 ^= ZS2; }
    if (V === 3) { h1 ^= ZK1[checks[0] * 4 + checks[1]]; h2 ^= ZK2[checks[0] * 4 + checks[1]]; }
    if (V === 8) for (let p = -5; p <= 5; p++) if (p) { const i = (p + 6) * 24 + Math.min(23, pocket[p + 6]); h1 ^= ZP1[i]; h2 ^= ZP2[i]; }
  }

  // nk: kings do not count as attackers (atomic chess, where a king cannot capture).
  function attacked(sq, by, nk) {
    let s;
    if (by > 0) {
      s = sq + 15; if (!(s & 0x88) && board[s] === 1) return true;
      s = sq + 17; if (!(s & 0x88) && board[s] === 1) return true;
    } else {
      s = sq - 15; if (!(s & 0x88) && board[s] === -1) return true;
      s = sq - 17; if (!(s & 0x88) && board[s] === -1) return true;
    }
    const n = 2 * by, k = 6 * by, b = 3 * by, r = 4 * by, q = 5 * by;
    for (let i = 0; i < 8; i++) {
      s = sq + KN[i]; if (!(s & 0x88) && board[s] === n) return true;
      if (!nk) { s = sq + KG[i]; if (!(s & 0x88) && board[s] === k) return true; }
    }
    for (let i = 0; i < 4; i++) {
      let d = BD[i]; s = sq + d;
      while (!(s & 0x88)) { const c = board[s]; if (c) { if (c === b || c === q) return true; break; } s += d; }
      d = RD[i]; s = sq + d;
      while (!(s & 0x88)) { const c = board[s]; if (c) { if (c === r || c === q) return true; break; } s += d; }
    }
    return false;
  }

  function toggleEpHash() {
    if (ep < 0 || board[ep]) return;
    const victim = ep + side * 16;
    if (board[victim] !== -side) return;
    for (let offset = -1; offset <= 1; offset += 2) {
      const from = victim + offset;
      if ((from & 0x88) || board[from] !== side) continue;
      const k = kingSq[side > 0 ? 0 : 1];
      board[from] = 0; board[victim] = 0; board[ep] = side;
      const legalCapture = k < 0 || V === 6 || !attacked(k, -side, V === 7);
      board[from] = side; board[victim] = -side; board[ep] = 0;
      if (legalCapture) { h1 ^= ZE1[ep]; h2 ^= ZE2[ep]; return; }
    }
  }

  function promos(ms, n, from, to, caps) {
    ms[n++] = from | to << 7 | 5 << 14;
    if (!caps) {
      ms[n++] = from | to << 7 | 4 << 14;
      ms[n++] = from | to << 7 | 3 << 14;
      ms[n++] = from | to << 7 | 2 << 14;
      if (V === 6) ms[n++] = from | to << 7 | 6 << 14;
    }
    return n;
  }

  // Reuse each ply's storage without truncating it or capping Crazyhouse drops.
  // Only the first n entries returned by gen are valid for the current position.
  const buffers = [];
  function plyBuffer(ply) { return buffers[ply] ||= { ms: [], sc: [] }; }

  function gen(caps, ms) {
    const us = side, kc = V !== 7;
    let n = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = board[sq];
      if (!p || (p > 0) !== (us > 0)) continue;
      const t = p > 0 ? p : -p;
      if (t === 1) {
        const dir = us > 0 ? -16 : 16, rk = sq >> 4, promo = rk === (us > 0 ? 1 : 6), one = sq + dir;
        if (!(one & 0x88) && !board[one]) {
          if (promo) n = promos(ms, n, sq, one, caps);
          else if (!caps) { ms[n++] = sq | one << 7; if ((rk === (us > 0 ? 6 : 1) || (V === 5 && us > 0 && rk === 7)) && !board[one + dir]) ms[n++] = sq | (one + dir) << 7 | 1 << 17; }
        }
        for (let k = -1; k <= 1; k += 2) {
          const to = one + k;
          if (to & 0x88) continue;
          const c = board[to];
          if (c && (c > 0) !== (us > 0)) {
            if (promo) n = promos(ms, n, sq, to, caps);
            else ms[n++] = sq | to << 7;
          } else if (to === ep && !c && board[to - dir] === -us) ms[n++] = sq | to << 7 | 2 << 17;
        }
      } else if (t === 2 || t === 6) {
        const D = t === 2 ? KN : KG;
        for (let i = 0; i < 8; i++) {
          const to = sq + D[i];
          if (to & 0x88) continue;
          const c = board[to];
          if (!c) { if (!caps) ms[n++] = sq | to << 7; }
          else if ((c > 0) !== (us > 0) && (kc || t === 2)) ms[n++] = sq | to << 7;
        }
        if (t === 6 && !caps && castle) {
          const si = us > 0 ? 0 : 1;
          if (sq === kStart[si]) for (let b = si * 2; b < si * 2 + 2; b++) {
            if (!(castle & (1 << b))) continue;
            const rs = crook[b], ks = !(b & 1), rank = sq & 0x70;
            if (rs < 0 || board[rs] !== 4 * us) continue;
            const kt = rank + (ks ? 6 : 2), rt = rank + (ks ? 5 : 3);
            const lo = Math.min(sq, kt, rs, rt), hi = Math.max(sq, kt, rs, rt);
            let ok = true;
            for (let s = lo; s <= hi && ok; s++) if (s !== sq && s !== rs && board[s]) ok = false;
            if (!ok) continue;
            const step = kt > sq ? 1 : -1;
            for (let s = sq; ; s += step) { if (attacked(s, -us, V === 7)) { ok = false; break; } if (s === kt) break; }
            if (ok) ms[n++] = sq | (V === 1 ? rs : kt) << 7 | 3 << 17;
          }
        }
      } else {
        const D = t === 3 ? BD : t === 4 ? RD : KG;
        for (let i = 0; i < D.length; i++) {
          const d = D[i];
          let to = sq + d;
          while (!(to & 0x88)) {
            const c = board[to];
            if (!c) { if (!caps) ms[n++] = sq | to << 7; }
            else { if ((c > 0) !== (us > 0)) ms[n++] = sq | to << 7; break; }
            to += d;
          }
        }
      }
    }
    if (V === 8 && !caps) {
      for (let t = 1; t <= 5; t++) {
        if (!pocket[us * t + 6]) continue;
        for (let s = 0; s < 128; s++) {
          if (s & 0x88) { s += 7; continue; }
          if (board[s] || (t === 1 && (s < 8 || s >= 112))) continue;
          ms[n++] = t | s << 7 | 4 << 17;
        }
      }
    }
    if (V === 6) {
      // Antichess: if you can capture, you must.
      let captures = 0;
      for (let i = 0; i < n; i++) {
        const m = ms[i];
        if (board[(m >> 7) & 127] || (m >> 17) === 2) ms[captures++] = m;
      }
      if (captures) return captures;
    }
    return n;
  }

  // Atomic chess: a capture blows up the capturing piece and every piece around the
  // square except pawns.
  function explode(c) {
    for (let i = -1; i < 8; i++) {
      const s = i < 0 ? c : c + KG[i];
      if (s & 0x88) continue;
      const q = board[s];
      if (!q || (i >= 0 && (q === 1 || q === -1))) continue;
      expSq[expTop] = s; expPc[expTop] = q; expTop++;
      board[s] = 0; xp(q, s); cnt[q + 6]--;
      if (q === 6) kingSq[0] = -1; else if (q === -6) kingSq[1] = -1;
      const nc = castle & CM[s];
      if (nc !== castle) { h1 ^= ZC1[castle] ^ ZC1[nc]; h2 ^= ZC2[castle] ^ ZC2[nc]; castle = nc; }
    }
  }

  function castleSquares(from, to, si) {
    const ks = (to & 7) > (from & 7), rank = from & 0x70;
    return [crook[si * 2 + (ks ? 0 : 1)], rank + (ks ? 6 : 2), rank + (ks ? 5 : 3)];
  }

  function make(m) {
    const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >> 17, mover = side;
    uMove[sp] = m; uCas[sp] = castle; uEp[sp] = ep; uHalf[sp] = half; uH1[sp] = h1; uH2[sp] = h2;
    uK[sp * 2] = kingSq[0]; uK[sp * 2 + 1] = kingSq[1]; uChk[sp] = checks[0] * 4 + checks[1]; uExp[sp] = expTop; uProm[sp] = 0; uCap[sp] = 0;
    sp++;
    toggleEpHash();
    let pawnOrCap = false;
    if (fl === 4) {
      const p = from * side;
      pocketSub(p); board[to] = p; xp(p, to); cnt[p + 6]++;
    } else if (fl === 3) {
      const si = side > 0 ? 0 : 1, c = castleSquares(from, to, si), K = board[from], R = board[c[0]];
      xp(K, from); xp(R, c[0]); board[from] = 0; board[c[0]] = 0;
      board[c[1]] = K; board[c[2]] = R; xp(K, c[1]); xp(R, c[2]);
      kingSq[si] = c[1];
    } else {
      const p = board[from], cap = board[to];
      uCap[sp - 1] = cap;
      if (V === 8) uProm[sp - 1] = promoted[from] | promoted[to] << 1;
      xp(p, from);
      board[from] = 0;
      if (cap) {
        xp(cap, to); cnt[cap + 6]--;
        if (V === 8) pocketAdd(side * (promoted[to] ? 1 : cap > 0 ? cap : -cap));
        if (cap === 6) kingSq[0] = -1; else if (cap === -6) kingSq[1] = -1;
      }
      let np = p;
      if (pr) { np = pr * side; cnt[p + 6]--; cnt[np + 6]++; }
      board[to] = np; xp(np, to);
      if (V === 8) { promoted[to] = pr ? 1 : promoted[from]; promoted[from] = 0; }
      if (fl === 2) {
        const cs = to + (side > 0 ? 16 : -16);
        xp(board[cs], cs); cnt[board[cs] + 6]--; board[cs] = 0;
        if (V === 8) pocketAdd(side);
      }
      if (np === 6 || np === -6) kingSq[side > 0 ? 0 : 1] = to;
      pawnOrCap = p === 1 || p === -1 || !!cap;
      if (V === 7 && (cap || fl === 2)) explode(to);
    }
    const nc = fl === 4 ? castle : castle & CM[from] & CM[to];
    if (nc !== castle) { h1 ^= ZC1[castle] ^ ZC1[nc]; h2 ^= ZC2[castle] ^ ZC2[nc]; castle = nc; }
    ep = -1;
    if (fl === 1) {
      const ap = -side;
      if ((!((to - 1) & 0x88) && board[to - 1] === ap) || (!((to + 1) & 0x88) && board[to + 1] === ap)) ep = (from + to) >> 1;
    }
    half = pawnOrCap ? 0 : half + 1;
    if (side < 0) full++;
    side = -side; h1 ^= ZS1; h2 ^= ZS2;
    toggleEpHash();
    if (V === 3) {
      const k = kingSq[side > 0 ? 0 : 1];
      if (k >= 0 && attacked(k, mover)) {
        const o = checks[0] * 4 + checks[1], i = mover > 0 ? 0 : 1;
        if (checks[i] < 3) checks[i]++;
        const n = checks[0] * 4 + checks[1];
        h1 ^= ZK1[o] ^ ZK1[n]; h2 ^= ZK2[o] ^ ZK2[n];
      }
    }
  }

  function unmake() {
    sp--;
    const m = uMove[sp], from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >> 17;
    side = -side;
    if (side < 0) full--;
    while (expTop > uExp[sp]) { expTop--; const q = expPc[expTop]; board[expSq[expTop]] = q; cnt[q + 6]++; }
    if (fl === 4) {
      const p = board[to]; board[to] = 0; cnt[p + 6]--; pocket[p + 6]++;
    } else if (fl === 3) {
      const c = castleSquares(from, to, side > 0 ? 0 : 1), K = board[c[1]], R = board[c[2]];
      board[c[1]] = 0; board[c[2]] = 0; board[from] = K; board[c[0]] = R;
    } else {
      let p = board[to];
      if (pr) { cnt[p + 6]--; p = side; cnt[p + 6]++; }
      board[from] = p;
      const cap = uCap[sp];
      board[to] = cap;
      if (cap) cnt[cap + 6]++;
      if (fl === 2) { const cs = to + (side > 0 ? 16 : -16); board[cs] = -side; cnt[-side + 6]++; }
      if (V === 8) {
        promoted[from] = uProm[sp] & 1; promoted[to] = (uProm[sp] >> 1) & 1;
        if (cap) pocket[side * (promoted[to] ? 1 : cap > 0 ? cap : -cap) + 6]--;
        if (fl === 2) pocket[side + 6]--;
      }
    }
    kingSq[0] = uK[sp * 2]; kingSq[1] = uK[sp * 2 + 1];
    checks[0] = uChk[sp] >> 2; checks[1] = uChk[sp] & 3;
    castle = uCas[sp]; ep = uEp[sp]; half = uHalf[sp]; h1 = uH1[sp]; h2 = uH2[sp];
  }

  function makeNull() {
    uMove[sp] = 0; uCap[sp] = 0; uCas[sp] = castle; uEp[sp] = ep; uHalf[sp] = half; uH1[sp] = h1; uH2[sp] = h2;
    uK[sp * 2] = kingSq[0]; uK[sp * 2 + 1] = kingSq[1]; uChk[sp] = checks[0] * 4 + checks[1]; uExp[sp] = expTop; uProm[sp] = 0;
    sp++;
    toggleEpHash(); ep = -1;
    half = 0; side = -side; h1 ^= ZS1; h2 ^= ZS2;
  }

  function unmakeNull() {
    sp--; side = -side;
    castle = uCas[sp]; ep = uEp[sp]; half = uHalf[sp]; h1 = uH1[sp]; h2 = uH2[sp];
  }

  function inCheck() {
    if (V === 6) return false;
    const k = kingSq[side > 0 ? 0 : 1];
    if (k < 0) return false;
    if (V === 7) { const o = kingSq[side > 0 ? 1 : 0]; return o >= 0 && !near(k, o) && attacked(k, -side, true); }
    return attacked(k, -side);
  }

  // After make(): is the move that was just played illegal?
  function bad() {
    const mk = kingSq[side > 0 ? 1 : 0];
    switch (V) {
      case 6: return false;
      case 5: return mk >= 0 && attacked(mk, side);
      case 4: return attacked(mk, side) || attacked(kingSq[side > 0 ? 0 : 1], -side);
      case 7: {
        if (mk < 0) return true;
        const ok = kingSq[side > 0 ? 0 : 1];
        if (ok < 0 || near(mk, ok)) return false;
        return attacked(mk, side, true);
      }
      default: return attacked(mk, side);
    }
  }

  function raceEnd() {
    const w8 = kingSq[0] >= 0 && kingSq[0] < 8, b8 = kingSq[1] >= 0 && kingSq[1] < 8;
    if (w8 && b8) return { reason: 'race', winner: 0 };
    if (b8) return { reason: 'race', winner: -1 };
    if (!w8) return null;
    if (side < 0) {
      // Black still has one move to reach the last rank as well and draw.
      const k = kingSq[1];
      for (let i = 0; i < 3; i++) {
        const to = k + KG[i];
        if ((to & 0x88) || to >= 8 || board[to] < 0) continue;
        make(k | to << 7);
        const ok = !bad();
        unmake();
        if (ok) return null;
      }
    }
    return { reason: 'race', winner: 1 };
  }

  function variantEnd() {
    switch (V) {
      case 2:
        for (let si = 0; si < 2; si++) { const k = kingSq[si]; if (k === 67 || k === 68 || k === 51 || k === 52) return { reason: 'hill', winner: si ? -1 : 1 }; }
        return null;
      case 3:
        if (checks[0] >= 3) return { reason: 'threecheck', winner: 1 };
        if (checks[1] >= 3) return { reason: 'threecheck', winner: -1 };
        return null;
      case 4: return raceEnd();
      case 5: return cnt[7] + cnt[8] + cnt[9] + cnt[10] + cnt[11] + cnt[12] ? null : { reason: 'horde', winner: -1 };
      case 7:
        if (kingSq[0] < 0) return { reason: 'explosion', winner: -1 };
        if (kingSq[1] < 0) return { reason: 'explosion', winner: 1 };
        return null;
    }
    return null;
  }

  function terminal(ply) {
    const e = variantEnd();
    if (!e) return null;
    if (!e.winner) return 0;
    return e.winner === side ? MATE - ply : -MATE + ply;
  }

  // Without an output list, stop at the first legal move (status, check suffix).
  // This scratch list is separate from active search plies and public results.
  const pseudo = [];
  function findLegal(out) {
    if (V > 1 && variantEnd()) return false;
    const count = gen(false, pseudo);
    for (let i = 0; i < count; i++) {
      const m = pseudo[i];
      make(m);
      const ok = !bad();
      unmake();
      if (!ok) continue;
      if (!out) return true;
      out.push(m);
    }
    return !!out && out.length > 0;
  }

  function legal() {
    const out = [];
    findLegal(out);
    return out;
  }

  function perft(d) {
    if (d === 0) return 1;
    if (V > 1 && variantEnd()) return 0;
    const ms = plyBuffer(d).ms, count = gen(false, ms);
    let n = 0;
    for (let i = 0; i < count; i++) { make(ms[i]); if (!bad()) n += perft(d - 1); unmake(); }
    return n;
  }

  function repCount() {
    let c = 0;
    for (let i = sp - 2; i >= 0 && i >= sp - half; i -= 2) if (uH1[i] === h1 && uH2[i] === h2) c++;
    return c;
  }

  function isRep() {
    for (let i = sp - 2; i >= 0 && i >= sp - half; i -= 2) if (uH1[i] === h1 && uH2[i] === h2) return true;
    return false;
  }

  const insufficient = () => !(cnt[7] || cnt[5] || cnt[10] || cnt[2] || cnt[11] || cnt[1]) && cnt[8] + cnt[9] + cnt[4] + cnt[3] <= 1;
  const onlyKings = () => { for (let i = 1; i < 12; i++) if (i !== 6 && cnt[i]) return false; return true; };
  const drawn = () => V <= 1 ? insufficient() : (V === 3 || V === 7) && onlyKings();

  function deadPosition() {
    if (V > 1) return drawn();
    if (insufficient()) return true;
    if (cnt[7] || cnt[5] || cnt[10] || cnt[2] || cnt[11] || cnt[1] || cnt[8] || cnt[4]) return false;
    let colors = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      if (board[sq] === 3 || board[sq] === -3) colors |= 1 << (((sq >> 4) + (sq & 7)) & 1);
    }
    return colors !== 3;
  }

  const hasPieces = c => c > 0 ? cnt[8] + cnt[9] + cnt[10] + cnt[11] > 0 : cnt[4] + cnt[3] + cnt[2] + cnt[1] > 0;

  const PST = [null,
    [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20]
  ];
  const KMG = [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20];
  const KEG = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
  const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];
  const HILL = [0, 230, 95, 30], CHK = [0, 110, 420, 0], PKV = [0, 110, 330, 330, 520, 950];
  const wpc = new Int8Array(8), bpc = new Int8Array(8), wmax = new Int8Array(8), bmin = new Int8Array(8);

  function mop(wk, lk) {
    const lr = lk >> 4, lf = lk & 7, wr = wk >> 4, wf = wk & 7;
    return (Math.max(3 - lr, lr - 4) + Math.max(3 - lf, lf - 4)) * 10 + (14 - Math.abs(lr - wr) - Math.abs(lf - wf)) * 4;
  }
  function hill(k) {
    if (k < 0) return 0;
    const r = k >> 4, f = k & 7, d = Math.max(r < 3 ? 3 - r : r > 4 ? r - 4 : 0, f < 3 ? 3 - f : f > 4 ? f - 4 : 0);
    return HILL[d];
  }

  function variantEval(s) {
    switch (V) {
      case 2: return s + hill(kingSq[0]) - hill(kingSq[1]);
      case 3: return s + CHK[checks[0]] - CHK[checks[1]];
      case 4: {
        const w = kingSq[0] >= 0 ? 7 - (kingSq[0] >> 4) : 0, b = kingSq[1] >= 0 ? 7 - (kingSq[1] >> 4) : 0;
        return (s >> 1) + 120 * (w - b) + 9 * (w * w - b * b);
      }
      case 5: return s + cnt[7] * 12;
      case 6: {
        let nw = 0, nb = 0;
        for (let i = 7; i <= 12; i++) nw += cnt[i];
        for (let i = 0; i <= 5; i++) nb += cnt[i];
        return (nb - nw) * 70;
      }
      case 8: {
        let v = s;
        for (let t = 1; t <= 5; t++) v += (pocket[t + 6] - pocket[6 - t]) * PKV[t];
        return v;
      }
    }
    return s;
  }

  function evaluate() {
    if (V === 6) return variantEval(0); // Antichess only counts pieces.
    wpc.fill(0); bpc.fill(0); wmax.fill(-1); bmin.fill(8);
    for (let r = 1; r < 7; r++) for (let f = 0; f < 8; f++) {
      const p = board[r * 16 + f];
      if (p === 1) { wpc[f]++; if (r > wmax[f]) wmax[f] = r; }
      else if (p === -1) { bpc[f]++; if (r < bmin[f]) bmin[f] = r; }
    }
    let s = 0, pas = 0, ph = 0, wb = 0, bb = 0, wk = -1, bk = -1, wm = 0, bm = 0;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = r * 16 + f, p = board[sq];
      if (!p) continue;
      if (p > 0) {
        const i = r * 8 + f;
        switch (p) {
          case 1:
            s += 100 + PST[1][i];
            if (bmin[f] >= r && (f === 0 || bmin[f - 1] >= r) && (f === 7 || bmin[f + 1] >= r)) pas += PASSED[7 - r];
            if (wpc[f] > 1) s -= 10;
            if ((f === 0 || !wpc[f - 1]) && (f === 7 || !wpc[f + 1])) s -= 12;
            break;
          case 2: s += 320 + PST[2][i]; ph += 1; wm += 320; break;
          case 3: s += 330 + PST[3][i]; ph += 1; wm += 330; wb++; break;
          case 4: s += 500 + PST[4][i]; ph += 2; wm += 500; if (!wpc[f]) s += bpc[f] ? 8 : 16; break;
          case 5: s += 900 + PST[5][i]; ph += 4; wm += 900; break;
          case 6: if (wk < 0) wk = sq; break;
        }
      } else {
        const i = (7 - r) * 8 + f;
        switch (p) {
          case -1:
            s -= 100 + PST[1][i];
            if (wmax[f] <= r && (f === 0 || wmax[f - 1] <= r) && (f === 7 || wmax[f + 1] <= r)) pas -= PASSED[r];
            if (bpc[f] > 1) s += 10;
            if ((f === 0 || !bpc[f - 1]) && (f === 7 || !bpc[f + 1])) s += 12;
            break;
          case -2: s -= 320 + PST[2][i]; ph += 1; bm += 320; break;
          case -3: s -= 330 + PST[3][i]; ph += 1; bm += 330; bb++; break;
          case -4: s -= 500 + PST[4][i]; ph += 2; bm += 500; if (!bpc[f]) s -= wpc[f] ? 8 : 16; break;
          case -5: s -= 900 + PST[5][i]; ph += 4; bm += 900; break;
          case -6: if (bk < 0) bk = sq; break;
        }
      }
    }
    if (ph > 24) ph = 24;
    if (wk >= 0 && bk >= 0 && V !== 6) {
      const wi = (wk >> 4) * 8 + (wk & 7), bi = (7 - (bk >> 4)) * 8 + (bk & 7);
      s += ((KMG[wi] - KMG[bi]) * ph + (KEG[wi] - KEG[bi]) * (24 - ph)) / 24;
      if (ph <= 6 && V <= 3) {
        const d = wm - bm;
        if (d >= 300) s += mop(wk, bk); else if (d <= -300) s -= mop(bk, wk);
      }
    }
    s += pas * (48 - ph) / 24;
    if (wb >= 2) s += 30;
    if (bb >= 2) s -= 30;
    if (V <= 3 || V === 7) {
      if (s > 0 && !cnt[7] && wm - bm < 400) s /= 4;
      else if (s < 0 && !cnt[5] && bm - wm < 400) s /= 4;
    }
    if (V > 1) s = variantEval(s);
    return s | 0;
  }

  const TTB = 1 << 19, TTM = TTB - 1;
  let ttK, ttMv, ttS, ttD, ttF, killers, hist;
  let nodes = 0, nodeCap = 0, stop = false, deadline = 0, timed = false, rootBest = 0, lastDepth = 0, lastScore = 0, rootExclude = 0;
  const VAL = [0, 100, 300, 300, 500, 900, 20000];

  // Engines used only for rules, diagrams and replays never need the search tables.
  function initSearch() {
    if (hist) return;
    ttK = new Int32Array(TTB); ttMv = new Int32Array(TTB); ttS = new Int32Array(TTB);
    ttD = new Int8Array(TTB); ttF = new Int8Array(TTB);
    killers = new Int32Array(MAXPLY * 2); hist = new Int32Array(32768);
  }

  function scoreMoves(ms, sc, count, ttm, ply) {
    const k1 = killers[ply * 2], k2 = killers[ply * 2 + 1], hb = side > 0 ? 0 : 16384;
    for (let i = 0; i < count; i++) {
      const m = ms[i];
      if (m === ttm) { sc[i] = 3000000; continue; }
      const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >> 17;
      if (fl === 4) { sc[i] = m === k1 ? 1800000 : m === k2 ? 1700000 : hist[hb + (from << 7) + to] - 2000; continue; }
      const v = fl === 2 ? 1 : fl === 3 ? 0 : Math.abs(board[to]);
      if (v) sc[i] = 2000000 + v * 100 - Math.abs(board[from]) + pr * 10;
      else if (pr) sc[i] = 1900000 + pr;
      else if (m === k1) sc[i] = 1800000;
      else if (m === k2) sc[i] = 1700000;
      else sc[i] = hist[hb + (from << 7) + to];
    }
  }

  function pick(ms, sc, count, i) {
    let bi = i, bs = sc[i];
    for (let j = i + 1; j < count; j++) if (sc[j] > bs) { bs = sc[j]; bi = j; }
    if (bi !== i) { let t = ms[i]; ms[i] = ms[bi]; ms[bi] = t; t = sc[i]; sc[i] = sc[bi]; sc[bi] = t; }
  }

  function qs(alpha, beta, ply) {
    if ((++nodes & 2047) === 0 && timed && (now() > deadline || (nodeCap && nodes > nodeCap))) stop = true;
    if (stop) return 0;
    if (V > 1) { const tv = terminal(ply); if (tv !== null) return tv; }
    const stand = evaluate() * side;
    if (ply >= MAXPLY - 1) return stand;
    // In antichess a capture is compulsory, so there is no "stand pat" while one exists.
    if (V !== 6 && stand >= beta) return stand;
    const { ms, sc } = plyBuffer(ply), count = gen(true, ms);
    if (!count) return stand;
    const forced = V === 6;
    if (!forced && stand > alpha) alpha = stand;
    scoreMoves(ms, sc, count, 0, ply);
    let best = forced ? -INF : stand;
    for (let i = 0; i < count; i++) {
      pick(ms, sc, count, i);
      make(ms[i]);
      if (bad()) { unmake(); continue; }
      const s = -qs(-beta, -alpha, ply + 1);
      unmake();
      if (stop) return 0;
      if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
    }
    return best === -INF ? stand : best;
  }

  function search(depth, alpha, beta, ply, nullOk) {
    if ((++nodes & 2047) === 0 && timed && (now() > deadline || (nodeCap && nodes > nodeCap))) stop = true;
    if (stop) return 0;
    const pv = beta - alpha > 1;
    if (ply > 0) {
      if (V > 1) { const tv = terminal(ply); if (tv !== null) return tv; }
      if (half >= 100 && V !== 8) return inCheck() && !findLegal() ? -MATE + ply : 0;
      if (isRep() || drawn()) return 0;
      if (ply >= MAXPLY - 1) return evaluate() * side;
    }
    const chk = inCheck();
    if (chk) depth++;
    if (depth <= 0) return qs(alpha, beta, ply);
    const ti = h1 & TTM;
    let ttm = 0;
    if (ttF[ti] && ttK[ti] === h2) {
      ttm = ttMv[ti];
      if (ply > 0 && !pv && ttD[ti] >= depth) {
        let s = ttS[ti];
        if (s > MB) s -= ply; else if (s < -MB) s += ply;
        const f = ttF[ti];
        if (f === 1 || (f === 2 && s >= beta) || (f === 3 && s <= alpha)) return s;
      }
    }
    if (nullOk && !pv && !chk && depth >= 3 && ply > 0 && (V <= 3 || V === 8) && hasPieces(side) && evaluate() * side >= beta) {
      makeNull();
      const s = -search(depth - 3, -beta, -beta + 1, ply + 1, false);
      unmakeNull();
      if (stop) return 0;
      if (s >= beta) return s > MB ? beta : s;
    }
    const { ms, sc } = plyBuffer(ply), count = gen(false, ms);
    scoreMoves(ms, sc, count, ttm, ply);
    let n = 0, best = -INF, bestM = 0;
    const a0 = alpha;
    for (let i = 0; i < count; i++) {
      pick(ms, sc, count, i);
      const m = ms[i];
      if (ply === 0 && m === rootExclude) continue;
      make(m);
      if (bad()) { unmake(); continue; }
      n++;
      const quiet = !uCap[sp - 1] && !((m >> 14) & 7) && (m >> 17) !== 2;
      let s;
      if (n === 1) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let rd = 0;
        if (depth >= 3 && n > 3 && quiet && !chk && sc[i] < 1700000 && !inCheck()) rd = n > 8 ? 2 : 1;
        s = -search(depth - 1 - rd, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && rd) s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && s < beta) s = -search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake();
      if (stop) return 0;
      if (s > best) {
        best = s; bestM = m;
        if (ply === 0) rootBest = m;
        if (s > alpha) {
          alpha = s;
          if (s >= beta) {
            if (quiet) {
              if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
              const hi = (side > 0 ? 0 : 16384) + ((m & 127) << 7) + ((m >> 7) & 127);
              hist[hi] += depth * depth;
              if (hist[hi] > 1000000) for (let j = 0; j < hist.length; j++) hist[j] >>= 1;
            }
            break;
          }
        }
      }
    }
    if (!n) return V === 6 ? MATE - ply : chk ? -MATE + ply : 0;
    let st = best;
    if (st > MB) st += ply; else if (st < -MB) st -= ply;
    ttK[ti] = h2; ttMv[ti] = bestM; ttS[ti] = st; ttD[ti] = depth; ttF[ti] = best >= beta ? 2 : best > a0 ? 1 : 3;
    return best;
  }

  function think(o) {
    const lm = legal();
    lastDepth = 0; lastScore = 0;
    if (!lm.length) return 0;
    if (lm.length === 1) return lm[0];
    initSearch();
    // Con «nodes» la fuerza no depende de la velocidad del aparato: la búsqueda para al llegar a ese
    // número de posiciones (el tiempo queda como tope de seguridad).
    const t0 = now(), budget = o.time || 2000;
    stop = false; nodes = 0; nodeCap = o.nodes || 0; timed = false; deadline = t0 + budget;
    killers.fill(0);
    for (let j = 0; j < hist.length; j++) hist[j] >>= 2;
    if (o.noise) {
      let sc = null;
      for (let d = 1; d <= o.depth; d++) {
        timed = d > 1;
        const cur = [];
        for (let i = 0; i < lm.length; i++) {
          make(lm[i]);
          const s = -search(d - 1, -INF, INF, 1, true);
          unmake();
          if (stop) break;
          cur.push(s);
        }
        if (stop) break;
        sc = cur; lastDepth = d;
      }
      let bi = 0, bs = -Infinity;
      for (let i = 0; i < lm.length; i++) { const s = sc[i] + (Math.random() * 2 - 1) * o.noise; if (s > bs) { bs = s; bi = i; } }
      lastScore = sc[bi];
      return lm[bi];
    }
    let best = lm[0];
    for (let d = 1; d <= o.depth; d++) {
      timed = d > 1;
      rootBest = 0;
      const s = search(d, -INF, INF, 0, false);
      if (stop) break;
      if (rootBest) { best = rootBest; lastScore = s; lastDepth = d; }
      if (Math.abs(s) > MB) break;
      if (now() - t0 > budget * 0.45 || (nodeCap && nodes > nodeCap * 0.45)) break;
    }
    return best;
  }

  function seeAt(sq) {
    if (!board[sq]) return 0;
    const lm = legal();
    let bm = 0, bv = 1e9;
    for (let i = 0; i < lm.length; i++) {
      const m = lm[i];
      if (((m >> 7) & 127) !== sq || (m >> 17) >= 3) continue;
      const v = VAL[Math.abs(board[m & 127])];
      if (v < bv) { bv = v; bm = m; }
    }
    if (!bm) return 0;
    const g = VAL[Math.abs(board[sq])];
    make(bm);
    const r = g - seeAt(sq);
    unmake();
    return r > 0 ? r : 0;
  }

  function idSearch(time, excl) {
    stop = false; nodes = 0; nodeCap = 0; timed = false;
    const t0 = now();
    deadline = t0 + time;
    killers.fill(0);
    rootExclude = excl;
    let best = 0, bs = 0, bd = 0;
    for (let d = 1; d <= 40; d++) {
      timed = d > 1;
      rootBest = 0;
      const s = search(d, -INF, INF, 0, false);
      if (stop) break;
      if (rootBest) { best = rootBest; bs = s; bd = d; }
      if (Math.abs(s) > MB || now() - t0 > time * 0.5) break;
    }
    rootExclude = 0;
    if (!best) { const lm = legal(); for (let i = 0; i < lm.length; i++) if (lm[i] !== excl) { best = lm[i]; break; } }
    return { move: best, score: bs, depth: bd };
  }

  function analyze(o) {
    const lm = legal(), chk = inCheck(), time = o.time || 600;
    const res = { n: lm.length, chk, turn: side, score: 0, mate: 0, best: '', bestSan: '', depth: 0, second: null, cap: 0, capSq: '', gain: 0, lastSac: 0, over: '', threat: '', threatSan: '' };
    if (sp > 0 && uMove[sp - 1] && (uMove[sp - 1] >> 17) < 3) {
      const m = uMove[sp - 1], to = (m >> 7) & 127;
      const capV = (m >> 17) === 2 ? 100 : VAL[Math.abs(uCap[sp - 1])];
      res.lastSac = seeAt(to) - capV;
    }
    const outcome = positionStatus(lm.length, chk);
    if (outcome.over) { res.over = outcome.reason; res.score = outcome.winner ? MATE * outcome.winner : 0; return res; }
    initSearch();
    for (let j = 0; j < hist.length; j++) hist[j] >>= 2;
    const r = idSearch(time, 0);
    res.best = uci(r.move); res.bestSan = san(r.move); res.depth = r.depth; res.score = r.score * side;
    if (Math.abs(r.score) > MB) res.mate = Math.sign(r.score) * side * Math.ceil((MATE - Math.abs(r.score)) / 2);
    const bto = (r.move >> 7) & 127, bfl = r.move >> 17;
    if (bfl < 3 && (board[bto] || bfl === 2)) { res.cap = bfl === 2 ? 1 : Math.abs(board[bto]); res.capSq = sqName(bto); res.gain = bfl === 2 ? 100 : seeAt(bto); }
    if (o.second && lm.length > 1) {
      const r2 = idSearch(time * 0.5, r.move);
      res.second = r2.score * side; res.secondUci = uci(r2.move); res.secondDepth = r2.depth;
    }
    if (o.threat && !chk && V !== 6) {
      makeNull();
      const r3 = idSearch(time * 0.6, 0);
      if (r3.move) {
        const tto = (r3.move >> 7) & 127, tfl = r3.move >> 17;
        res.threat = uci(r3.move); res.threatSan = san(r3.move);
        res.threatCap = tfl < 3 && board[tto] ? Math.abs(board[tto]) : 0;
        res.threatGain = res.threatCap ? seeAt(tto) : 0;
        res.threatMate = Math.abs(r3.score) > MB && r3.score > 0;
      }
      unmakeNull();
    }
    return res;
  }

  function san(m) {
    const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >> 17;
    let s;
    if (fl === 4) s = 'PNBRQ'[from - 1] + '@' + sqName(to);
    else if (fl === 3) s = (to & 7) > (from & 7) ? 'O-O' : 'O-O-O';
    else {
      const p = board[from], t = p > 0 ? p : -p, cap = board[to] !== 0 || fl === 2;
      if (t === 1) { s = (cap ? FILES[from & 7] + 'x' : '') + sqName(to); if (pr) s += '=' + 'NBRQK'[pr - 2]; }
      else {
        let amb = false, sf = false, sr = false;
        const lm = legal();
        for (let i = 0; i < lm.length; i++) {
          const o = lm[i], of = o & 127;
          if (o === m || (o >> 17) >= 3 || ((o >> 7) & 127) !== to || board[of] !== p) continue;
          amb = true;
          if ((of & 7) === (from & 7)) sf = true;
          if ((of >> 4) === (from >> 4)) sr = true;
        }
        const dis = !amb ? '' : !sf ? FILES[from & 7] : !sr ? String(8 - (from >> 4)) : sqName(from);
        s = 'NBRQK'[t - 2] + dis + (cap ? 'x' : '') + sqName(to);
      }
    }
    make(m);
    const e = V > 1 ? variantEnd() : null;
    if (e && e.winner && (V === 3 || V === 7)) s += '#';
    else if (inCheck()) s += findLegal() ? '+' : '#';
    unmake();
    return s;
  }

  function castleText() {
    let c = '';
    for (let b = 0; b < 4; b++) {
      if (!(castle & (1 << b))) continue;
      const white = b < 2, ks = !(b & 1), rs = crook[b];
      let letter = ks ? 'k' : 'q';
      if (V === 1) {
        const rank = rs & 0x70, rook = white ? 4 : -4;
        let outer = true;
        if (ks) { for (let f = (rs & 7) + 1; f < 8; f++) if (board[rank + f] === rook) outer = false; }
        else { for (let f = 0; f < (rs & 7); f++) if (board[rank + f] === rook) outer = false; }
        if (!outer) letter = FILES[rs & 7];
      }
      c += white ? letter.toUpperCase() : letter;
    }
    return c;
  }

  function fen() {
    let s = '';
    for (let r = 0; r < 8; r++) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = board[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        const c = 'pnbrqk'[(p > 0 ? p : -p) - 1];
        s += p > 0 ? c.toUpperCase() : c;
        if (V === 8 && promoted[r * 16 + f]) s += '~';
      }
      if (e) s += e;
      if (r < 7) s += '/';
    }
    if (V === 8) {
      let pk = '';
      for (let t = 1; t <= 5; t++) pk += 'PNBRQ'[t - 1].repeat(pocket[t + 6]);
      for (let t = 1; t <= 5; t++) pk += 'pnbrq'[t - 1].repeat(pocket[6 - t]);
      s += '[' + pk + ']';
    }
    const c = castleText();
    return s + ' ' + (side > 0 ? 'w' : 'b') + ' ' + (c || '-') + ' ' + (ep >= 0 ? sqName(ep) : '-') + (V === 3 ? ' ' + (3 - checks[0]) + '+' + (3 - checks[1]) : '') + ' ' + half + ' ' + full;
  }

  function positionStatus(legalCount, chk) {
    if (V > 1) { const e = variantEnd(); if (e) return { over: true, reason: e.reason, winner: e.winner }; }
    if (!legalCount) {
      if (V === 6) return { over: true, reason: 'antichess', winner: side };
      return chk ? { over: true, reason: 'mate', winner: -side } : { over: true, reason: 'stalemate' };
    }
    if (deadPosition()) return { over: true, reason: 'material' };
    if (half >= 100 && V !== 8) return { over: true, reason: 'fifty' };
    if (repCount() >= 2) return { over: true, reason: 'repetition' };
    return { over: false, check: chk };
  }
  const status = () => positionStatus(findLegal(), inCheck());

  const uci = m => {
    const to = (m >> 7) & 127, pr = (m >> 14) & 7;
    if ((m >> 17) === 4) return 'PNBRQ'[(m & 127) - 1] + '@' + sqName(to);
    return sqName(m & 127) + sqName(to) + (pr ? 'nbrqk'[pr - 2] : '');
  };

  // Chess960 starting position number n (0-959) in the usual numbering; 518 is the normal setup.
  function fen960(n) {
    n = ((n | 0) % 960 + 960) % 960;
    const r = new Array(8).fill('');
    r[(n % 4) * 2 + 1] = 'B'; n = Math.floor(n / 4);
    r[(n % 4) * 2] = 'B'; n = Math.floor(n / 4);
    const free = () => r.map((c, i) => c ? -1 : i).filter(i => i >= 0);
    r[free()[n % 6]] = 'Q'; n = Math.floor(n / 6);
    const KNT = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][n], f1 = free();
    r[f1[KNT[0]]] = 'N'; r[f1[KNT[1]]] = 'N';
    const f2 = free();
    r[f2[0]] = 'R'; r[f2[1]] = 'K'; r[f2[2]] = 'R';
    const w = r.join('');
    return w.toLowerCase() + '/pppppppp/8/8/8/8/PPPPPPPP/' + w + ' w KQkq - 0 1';
  }

  function startFen(name, n) {
    if (name === 'chess960') return fen960(n == null ? Math.floor(Math.random() * 960) : n);
    return STARTS[name] || STD;
  }

  return {
    // build.py añade aquí la búsqueda reanudable para navegadores sin Worker.
    /*BUSQUEDA_LOCAL*/
    load, legal, make, unmake, san, uci, fen, status, think, perft, evaluate, sqName, analyze, seeAt, startFen,
    boardCopy: () => board.slice(), attackedBy: (sq, by) => attacked(sq, by, V === 7),
    turn: () => side, piece: sq => board[sq], king: () => kingSq[side > 0 ? 0 : 1], inCheck,
    variant: () => VARIANTS[V], variants: VARIANTS.slice(), pocket: () => Array.from(pocket), checks: () => [checks[0], checks[1]],
    promotedAt: sq => promoted[sq], isDrop: m => (m >> 17) === 4,
    clearTT: () => { if (hist) { ttF.fill(0); hist.fill(0); } }, info: () => ({ depth: lastDepth, score: lastScore, nodes }),
    hash: () => [h1, h2], rehash: () => { const a = h1, b = h2; rehash(); const ok = a === h1 && b === h2; h1 = a; h2 = b; return ok; }
  };
}
