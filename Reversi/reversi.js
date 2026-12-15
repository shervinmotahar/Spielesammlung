// Reversi – Regeln und Computergegner, 1:1 aus Regeln.cs der Windows-App (F:\Claude\Spielesammlung\Reversi\src\Regeln.cs).
// Stellung = { b: Array(64) (Feld 0 = a8; 1 Weiß, −1 Schwarz), side }. Schwarz beginnt. Zug = { sq } (sq −1 = passen).
'use strict';
const Reversi = (function () {
  const DR = [-1, -1, -1, 0, 0, 1, 1, 1], DC = [-1, 0, 1, -1, 1, -1, 0, 1];
  const name = i => 'abcdefgh'[i & 7] + (8 - (i >> 3));
  const fromName = s => { if (!s || s.length !== 2) return -1; const c = s.charCodeAt(0) - 97, r = 8 - (s.charCodeAt(1) - 48); return c >= 0 && c < 8 && r >= 0 && r < 8 ? r * 8 + c : -1; };
  function start() { const b = new Array(64).fill(0); b[fromName('d4')] = 1; b[fromName('e5')] = 1; b[fromName('d5')] = -1; b[fromName('e4')] = -1; return { b, side: -1 }; }
  const count = (p, side) => { let n = 0; for (let i = 0; i < 64; i++) if (p.b[i] === side) n++; return n; };
  const empty = p => count(p, 0);

  function flips(p, i, side) {
    if (p.b[i] !== 0) return 0;
    const r0 = i >> 3, c0 = i & 7;
    let total = 0;
    for (let d = 0; d < 8; d++) {
      let r = r0 + DR[d], c = c0 + DC[d], n = 0;
      while (r >= 0 && r < 8 && c >= 0 && c < 8 && p.b[r * 8 + c] === -side) { r += DR[d]; c += DC[d]; n++; }
      if (n > 0 && r >= 0 && r < 8 && c >= 0 && c < 8 && p.b[r * 8 + c] === side) total += n;
    }
    return total;
  }
  function canMove(p, side) { for (let i = 0; i < 64; i++) if (p.b[i] === 0 && flips(p, i, side) > 0) return true; return false; }
  function legalMoves(p) {
    const res = [];
    for (let i = 0; i < 64; i++) if (p.b[i] === 0 && flips(p, i, p.side) > 0) res.push({ sq: i });
    if (!res.length && canMove(p, -p.side)) res.push({ sq: -1 });
    return res;
  }
  function make(p, m) {
    const q = { b: p.b.slice(), side: -p.side };
    if (m.sq < 0) return q;
    const r0 = m.sq >> 3, c0 = m.sq & 7;
    q.b[m.sq] = p.side;
    for (let d = 0; d < 8; d++) {
      let r = r0 + DR[d], c = c0 + DC[d], n = 0;
      while (r >= 0 && r < 8 && c >= 0 && c < 8 && p.b[r * 8 + c] === -p.side) { r += DR[d]; c += DC[d]; n++; }
      if (n === 0 || r < 0 || r > 7 || c < 0 || c > 7 || p.b[r * 8 + c] !== p.side) continue;
      for (let k = 1; k <= n; k++) q.b[(r0 + DR[d] * k) * 8 + c0 + DC[d] * k] = p.side;
    }
    return q;
  }
  function flippedBy(p, m) {
    if (m.sq < 0) return [];
    const q = make(p, m), l = [];
    for (let i = 0; i < 64; i++) if (i !== m.sq && p.b[i] === -p.side && q.b[i] === p.side) l.push(i);
    return l;
  }
  const notation = m => m.sq < 0 ? 'pass' : name(m.sq);
  function parse(p, s) { for (const m of legalMoves(p)) if (notation(m) === s) return m; return null; }
  const same = (a, b) => !!a && !!b && a.sq === b.sq;

  // ---------------------------------------------------------------- Computergegner
  const W = [
    120, -25, 20, 5, 5, 20, -25, 120,
    -25, -45, -5, -5, -5, -5, -45, -25,
    20, -5, 15, 3, 3, 15, -5, 20,
    5, -5, 3, 3, 3, 3, -5, 5,
    5, -5, 3, 3, 3, 3, -5, 5,
    20, -5, 15, 3, 3, 15, -5, 20,
    -25, -45, -5, -5, -5, -5, -45, -25,
    120, -25, 20, 5, 5, 20, -25, 120];
  const CORNERS = [0, 7, 56, 63], NEAR = [[1, 8, 9], [6, 15, 14], [57, 48, 49], [62, 55, 54]];
  function evaluate(p) {
    const me = p.side, w = W.slice();
    for (let k = 0; k < 4; k++) if (p.b[CORNERS[k]] !== 0) for (const n of NEAR[k]) w[n] = 5;
    let s = 0;
    for (let i = 0; i < 64; i++) if (p.b[i] !== 0) s += w[i] * (p.b[i] === me ? 1 : -1);
    let my = 0, op = 0;
    for (let i = 0; i < 64; i++) { if (p.b[i] !== 0) continue; if (flips(p, i, me) > 0) my++; if (flips(p, i, -me) > 0) op++; }
    s += (my - op) * 8;
    const e = empty(p);
    if (e < 16) s += (count(p, me) - count(p, -me)) * (16 - e);
    return s;
  }
  const order = moves => moves.sort((a, b) => (b.sq < 0 ? -999 : W[b.sq]) - (a.sq < 0 ? -999 : W[a.sq]));

  function findBest(p, maxDepth, timeMs, noise, exact) {
    const deadline = Date.now() + timeMs;
    let stop = false, nodes = 0;
    function search(q, depth, alpha, beta, solve) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) stop = true;
      if (stop) return 0;
      const moves = legalMoves(q);
      if (!moves.length) { const d = count(q, q.side) - count(q, -q.side); return d > 0 ? 100000 + d : d < 0 ? -100000 + d : 0; }
      if (!solve && depth <= 0) return evaluate(q);
      if (moves.length > 1) order(moves);
      for (const m of moves) {
        const sc = -search(make(q, m), depth - 1, -beta, -alpha, solve);
        if (stop) return 0;
        if (sc > alpha) { alpha = sc; if (alpha >= beta) break; }
      }
      return alpha;
    }
    let moves = legalMoves(p);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    order(moves);
    let best = moves[0];
    const solve = empty(p) <= exact;
    for (let depth = solve ? 64 : 1; depth <= (solve ? 64 : maxDepth); depth++) {
      let alpha = -1000000, bestScore = -1000000, bestNow = null;
      for (const m of moves) {
        let sc = -search(make(p, m), depth - 1, -1000000, -alpha, solve);
        if (stop) break;
        if (noise > 0) sc += Math.floor(Math.random() * noise);
        if (sc > bestScore) { bestScore = sc; bestNow = m; }
        if (sc > alpha) alpha = sc;
      }
      if (stop) break;
      if (bestNow) best = bestNow;
      moves = [best].concat(moves.filter(m => m !== best));
      if (Date.now() - deadline > -timeMs / 3 && depth >= 2) break;
    }
    return best;
  }

  return { name, fromName, start, count, empty, flips, legalMoves, make, flippedBy, notation, parse, same, evaluate, findBest };
})();
if (typeof module !== 'undefined') module.exports = Reversi;
