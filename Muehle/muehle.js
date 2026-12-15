// Mühle – Regeln und Computergegner, 1:1 aus Regeln.cs der Windows-App (F:\Claude\Spielesammlung\Muehle\src\Regeln.cs).
// 24 Punkte: außen 0–7, Mitte 8–15, innen 16–23, je Quadrat im Uhrzeigersinn ab der Ecke oben links.
// Stellung = { pt: Array(24) (1 Weiß, −1 Schwarz), side, hw, hb (Steine in der Hand), quiet }.
// Zug = { from (−1 = setzen), to, cap (−1 = kein Schlag) }
'use strict';
const Muehle = (function () {
  const COL = [], ROW = [], ADJ = [], MILLS = [], MILLS_OF = [];
  for (let r = 0; r < 3; r++) {
    const o = r, e = 6 - r, cs = [o, 3, e, e, e, 3, o, o], rs = [o, o, o, 3, e, e, e, 3];
    for (let k = 0; k < 8; k++) { COL[r * 8 + k] = cs[k]; ROW[r * 8 + k] = rs[k]; }
  }
  for (let r = 0; r < 3; r++) for (let k = 0; k < 8; k += 2) MILLS.push([r * 8 + k, r * 8 + k + 1, r * 8 + (k + 2) % 8]);
  for (let k = 1; k < 8; k += 2) MILLS.push([k, 8 + k, 16 + k]);
  for (let i = 0; i < 24; i++) {
    const r = Math.floor(i / 8), k = i % 8, a = [r * 8 + (k + 1) % 8, r * 8 + (k + 7) % 8];
    if (k % 2 === 1) { if (r > 0) a.push(i - 8); if (r < 2) a.push(i + 8); }
    ADJ[i] = a;
    MILLS_OF[i] = MILLS.map((m, j) => m.indexOf(i) >= 0 ? j : -1).filter(j => j >= 0);
  }

  const name = i => 'abcdefg'[COL[i]] + (7 - ROW[i]);
  const fromName = s => { for (let i = 0; i < 24; i++) if (name(i) === s) return i; return -1; };
  const start = () => ({ pt: new Array(24).fill(0), side: 1, hw: 9, hb: 9, quiet: 0 });
  const hand = (p, side) => side === 1 ? p.hw : p.hb;
  const onBoard = (p, side) => { let n = 0; for (let i = 0; i < 24; i++) if (p.pt[i] === side) n++; return n; };
  const total = (p, side) => onBoard(p, side) + hand(p, side);
  const placing = p => hand(p, p.side) > 0;
  const flying = (p, side) => hand(p, side) === 0 && onBoard(p, side) === 3;

  function inMill(p, i, side) {
    for (const mi of MILLS_OF[i]) { const m = MILLS[mi]; if (p.pt[m[0]] === side && p.pt[m[1]] === side && p.pt[m[2]] === side) return true; }
    return false;
  }
  function makesMill(p, from, to, side) {
    for (const mi of MILLS_OF[to]) {
      let all = true;
      for (const q of MILLS[mi]) if (q !== to && (q === from || p.pt[q] !== side)) { all = false; break; }
      if (all) return true;
    }
    return false;
  }
  function capturable(p, victim) {
    const free = [], all = [];
    for (let i = 0; i < 24; i++) if (p.pt[i] === victim) { all.push(i); if (!inMill(p, i, victim)) free.push(i); }
    return free.length ? free : all;
  }

  function legalMoves(p) {
    const res = [];
    if (total(p, p.side) < 3 || total(p, -p.side) < 3) return res;
    let caps = null;
    const add = (from, to) => {
      if (makesMill(p, from, to, p.side)) {
        if (!caps) caps = capturable(p, -p.side);
        for (const c of caps) res.push({ from, to, cap: c });
        if (!caps.length) res.push({ from, to, cap: -1 });
      } else res.push({ from, to, cap: -1 });
    };
    if (placing(p)) { for (let t = 0; t < 24; t++) if (p.pt[t] === 0) add(-1, t); return res; }
    const fly = flying(p, p.side);
    for (let f = 0; f < 24; f++) {
      if (p.pt[f] !== p.side) continue;
      if (fly) { for (let t = 0; t < 24; t++) if (p.pt[t] === 0) add(f, t); }
      else for (const t of ADJ[f]) if (p.pt[t] === 0) add(f, t);
    }
    return res;
  }

  function make(p, m) {
    const q = { pt: p.pt.slice(), side: -p.side, hw: p.hw, hb: p.hb, quiet: 0 };
    if (m.from < 0) { if (p.side === 1) q.hw--; else q.hb--; } else q.pt[m.from] = 0;
    q.pt[m.to] = p.side;
    if (m.cap >= 0) q.pt[m.cap] = 0;
    q.quiet = m.cap >= 0 || p.hw + p.hb > 0 ? 0 : p.quiet + 1;
    return q;
  }

  function notation(m) { const s = m.from < 0 ? name(m.to) : name(m.from) + '-' + name(m.to); return m.cap >= 0 ? s + 'x' + name(m.cap) : s; }
  function parse(p, s) { for (const m of legalMoves(p)) if (notation(m) === s) return m; return null; }
  const same = (a, b) => !!a && !!b && a.from === b.from && a.to === b.to && a.cap === b.cap;
  function key(p) { return p.pt.map(v => v === 1 ? 'w' : v === -1 ? 'b' : '.').join('') + (p.side > 0 ? 'W' : 'B') + p.hw + '/' + p.hb; }

  // ---------------------------------------------------------------- Computergegner: Alpha-Beta mit iterativer Vertiefung
  function evaluate(p) {
    let s = 0;
    for (let side = 1; side >= -1; side -= 2) {
      let v = total(p, side) * 120, closed = 0, two = 0;
      for (const m of MILLS) {
        let own = 0, empty = 0;
        for (const q of m) { if (p.pt[q] === side) own++; else if (p.pt[q] === 0) empty++; }
        if (own === 3) closed++; else if (own === 2 && empty === 1) two++;
      }
      v += closed * 25 + two * 18;
      if (!flying(p, side) && hand(p, side) === 0) {
        let mob = 0, blocked = 0;
        for (let i = 0; i < 24; i++) {
          if (p.pt[i] !== side) continue;
          let free = 0;
          for (const t of ADJ[i]) if (p.pt[t] === 0) free++;
          mob += free; if (free === 0) blocked++;
        }
        v += mob * 6 - blocked * 8;
        if (mob === 0) v -= 5000;
      } else if (hand(p, side) > 0) {
        for (let i = 0; i < 24; i++) if (p.pt[i] === side) v += ADJ[i].length * 3;
      }
      s += side * v;
    }
    return s * p.side;
  }

  const capFirst = (a, b) => (b.cap >= 0 ? 1 : 0) - (a.cap >= 0 ? 1 : 0);

  // seen = Liste von Stellungsschlüsseln der Partie: dorthin zurück zählt wie Remis
  function findBest(p, maxDepth, timeMs, noise, seen) {
    const deadline = Date.now() + timeMs;
    const seenSet = new Set(seen || []);
    let stop = false, nodes = 0;
    function search(q, depth, alpha, beta, ply) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) stop = true;
      if (stop) return 0;
      if (total(q, q.side) < 3) return -100000 + ply;
      if (q.quiet >= 100) return 0;
      const moves = legalMoves(q);
      if (!moves.length) return -100000 + ply;
      if (depth <= 0) return evaluate(q);
      moves.sort(capFirst);
      for (const m of moves) {
        const sc = -search(make(q, m), depth - 1, -beta, -alpha, ply + 1);
        if (stop) return 0;
        if (sc > alpha) { alpha = sc; if (alpha >= beta) break; }
      }
      return alpha;
    }
    let moves = legalMoves(p);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];
    moves.sort(capFirst);
    let best = moves[0];
    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -1000000, bestNow = null, bestScore = -1000000;
      for (const m of moves) {
        const child = make(p, m);
        let sc = -search(child, depth - 1, -1000000, -alpha, 1);
        if (stop) break;
        if (seenSet.has(key(child)) && Math.abs(sc) < 90000) sc = Math.min(sc, 0) - 1;
        if (noise > 0) sc += Math.floor(Math.random() * noise);
        if (sc > bestScore) { bestScore = sc; bestNow = m; }
        if (sc > alpha) alpha = sc;
      }
      if (stop) break;
      if (bestNow) best = bestNow;
      moves = [best].concat(moves.filter(m => m !== best));
      if (Math.abs(bestScore) > 90000) break;
      if (Date.now() - deadline > -timeMs / 3 && depth >= 2) break;
    }
    return best;
  }

  return { COL, ROW, ADJ, MILLS, name, fromName, start, hand, onBoard, total, placing, flying, inMill, legalMoves, make,
           notation, parse, same, key, evaluate, findBest };
})();
if (typeof module !== 'undefined') module.exports = Muehle;
