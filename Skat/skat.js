// Skat – Regeln und Computer-Mitspieler, 1:1 aus Regeln.cs der Windows-App (F:\Claude\Spielesammlung\Skat\src\Regeln.cs).
// Karte = 0–31: Farbe · 8 + Wert. Farben 0 Karo, 1 Herz, 2 Pik, 3 Kreuz; Werte 0–7 = 7, 8, 9, 10, B, D, K, A.
// Spielart 0–3 Farbe, 4 Grand, 5 Null. Sitz 0 = du (unten), 1 = links, 2 = rechts; gespielt wird 0 → 1 → 2.
'use strict';
const Skat = (function () {
  const SUITS = ['Karo', 'Herz', 'Pik', 'Kreuz'], RANKS = ['7', '8', '9', '10', 'B', 'D', 'K', 'A'];
  const RANK_LONG = ['7', '8', '9', '10', 'Bube', 'Dame', 'König', 'Ass'];
  const PTS = [0, 0, 0, 10, 2, 3, 4, 11], NORMAL = [0, 1, 2, 5, -1, 3, 4, 6], NULLORD = [0, 1, 2, 3, 4, 5, 6, 7];
  const BASE = [9, 10, 11, 12, 24];
  const suit = c => c >> 3, rank = c => c & 7, points = c => PTS[c & 7], isJack = c => (c & 7) === 4;
  const cardName = c => SUITS[c >> 3] + ' ' + RANK_LONG[c & 7];
  const code = c => 'KHPX'[c >> 3] + '789ZBDKA'[c & 7];
  const fromCode = s => { if (!s || s.length !== 2) return -1; const a = 'KHPX'.indexOf(s[0]), b = '789ZBDKA'.indexOf(s[1]); return a < 0 || b < 0 ? -1 : a * 8 + b; };
  const isTrump = (c, g) => g === 5 ? false : isJack(c) ? true : g < 4 && suit(c) === g;
  const follow = (c, g) => isTrump(c, g) ? 4 : suit(c);
  const power = (c, g) => g === 5 ? NULLORD[rank(c)] : isJack(c) ? 20 + suit(c) : NORMAL[rank(c)] + (isTrump(c, g) ? 10 : 0);
  function beats(a, b, lead, g) {
    const fl = follow(lead, g), ta = isTrump(a, g), tb = isTrump(b, g);
    if (ta !== tb) return ta;
    if (!ta && follow(a, g) !== follow(b, g)) return follow(a, g) === fl;
    return power(a, g) > power(b, g);
  }
  function trickWinner(cards, g) { let best = 0; for (let i = 1; i < cards.length; i++) if (beats(cards[i], cards[best], cards[0], g)) best = i; return best; }
  function legal(hand, lead, g) { if (lead < 0) return hand.slice(); const f = follow(lead, g), l = hand.filter(c => follow(c, g) === f); return l.length ? l : hand.slice(); }
  function sorted(hand, game) {
    const g = game < 0 ? 4 : game;
    const key = c => g === 5 ? suit(c) * 10 - NULLORD[rank(c)] : isJack(c) ? -100 - suit(c) : (suit(c) === g ? -50 : suit(c) * 10) - NORMAL[rank(c)];
    return hand.slice().sort((a, b) => key(a) - key(b));
  }

  // ---------------------------------------------------------------- Ansage und Spielwert
  const contract = () => ({ game: -1, hand: false, schneiderAnn: false, schwarzAnn: false, ouvert: false });
  function gameName(c) {
    if (c.game < 0) return '–';
    let s = c.game < 4 ? SUITS[c.game] : c.game === 4 ? 'Grand' : 'Null';
    if (c.hand) s += ' Hand';
    if (c.ouvert) s += ' ouvert';
    if (c.schwarzAnn) s += ', Schwarz angesagt'; else if (c.schneiderAnn) s += ', Schneider angesagt';
    return s;
  }
  const nullValue = c => c.hand ? (c.ouvert ? 59 : 35) : (c.ouvert ? 46 : 23);
  function matadors(cards12, game) {
    const set = new Set(cards12), order = [3 * 8 + 4, 2 * 8 + 4, 1 * 8 + 4, 4];
    if (game < 4) for (const r of [7, 3, 6, 5, 2, 1, 0]) order.push(game * 8 + r);
    const withM = set.has(order[0]);
    let n = 0;
    for (const c of order) { if (set.has(c) === withM) n++; else break; }
    return withM ? n : -n;
  }
  function value(c, cards12, schneider, schwarz) {
    if (c.game === 5) return nullValue(c);
    let m = Math.abs(matadors(cards12, c.game)) + 1;
    if (c.hand) m++; if (schneider) m++; if (c.schneiderAnn) m++; if (schwarz) m++; if (c.schwarzAnn) m++; if (c.ouvert) m++;
    return BASE[c.game] * m;
  }
  const baseValue = (c, cards12) => value(c, cards12, false, false);
  const BIDS = (() => {
    const s = new Set([23, 35, 46, 59]);
    for (const b of [9, 10, 11, 12]) for (let m = 2; m <= 18; m++) if (b * m <= 264) s.add(b * m);
    for (let m = 2; m <= 11; m++) s.add(24 * m);
    return [...s].filter(v => v >= 18).sort((a, b) => a - b);
  })();
  const nextBid = v => { for (const x of BIDS) if (x > v) return x; return -1; };

  // ---------------------------------------------------------------- Ablauf eines Spiels (wie Deal in Regeln.cs)
  const PHASES = ['bidding', 'skat', 'discard', 'declare', 'play', 'done'];
  function shuffle(dealer, rnd) {
    const deck = [...Array(32).keys()];
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    return fromCards(dealer, [deck.slice(0, 10), deck.slice(10, 20), deck.slice(20, 30)], deck.slice(30, 32));
  }
  function fromCards(dealer, hands, skat) {
    const d = { dealer, hands: hands.map(h => h.slice()), skat: skat.slice(), dropped: [], phase: 'bidding',
                bidder: 0, listener: 0, bid: 0, stage: 1, bidderToSpeak: true, passed: [false, false, false], said: ['', '', ''],
                declarer: -1, c: contract(), leader: 0, turn: 0, trickNo: 0, trick: [], won: [[], [], []], tricks: [],
                voids: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], result: null, lastTrick: null };
    d.bidder = mittelhand(d); d.listener = vorhand(d);
    return d;
  }
  const vorhand = d => (d.dealer + 1) % 3, mittelhand = d => (d.dealer + 2) % 3, hinterhand = d => d.dealer;
  const bidTurn = d => d.bidderToSpeak ? d.bidder : d.listener;
  function bidderAct(d, say) {
    if (say) { d.bid = nextBid(d.bid); d.said[d.bidder] = String(d.bid); d.bidderToSpeak = false; }
    else { d.passed[d.bidder] = true; d.said[d.bidder] = 'Passe'; nextStage(d, d.listener); }
  }
  function listenerAct(d, hold) {
    if (hold) { d.said[d.listener] = 'Ja'; d.bidderToSpeak = true; }
    else { d.passed[d.listener] = true; d.said[d.listener] = 'Passe'; nextStage(d, d.bidder); }
  }
  function nextStage(d, winner) {
    if (d.stage === 1) { d.stage = 2; d.bidder = hinterhand(d); d.listener = winner; d.bidderToSpeak = true; return; }
    if (d.bid === 0 && !d.passed[winner] && d.stage === 2) { d.stage = 3; d.bidder = winner; d.listener = -1; d.bidderToSpeak = true; return; }
    finish(d, winner);
  }
  function lastAct(d, say) {
    if (say) { d.bid = 18; d.said[d.bidder] = '18'; finish(d, d.bidder); }
    else { d.passed[d.bidder] = true; d.said[d.bidder] = 'Passe'; finish(d, -1); }
  }
  function finish(d, winner) {
    if (winner < 0 || (d.passed[winner] && d.bid === 0)) { d.phase = 'done'; d.result = { declarer: -1, passed: true, text: 'Alle haben gepasst – das Spiel wird neu gegeben.' }; return; }
    d.declarer = winner;
    if (d.bid === 0) d.bid = 18;
    d.phase = 'skat';
  }
  function takeSkat(d) { d.hands[d.declarer].push(...d.skat); d.skat = []; d.c.hand = false; d.phase = 'discard'; }
  function playHand(d) { d.c.hand = true; d.phase = 'declare'; }
  function discard(d, a, b) { const h = d.hands[d.declarer]; h.splice(h.indexOf(a), 1); h.splice(h.indexOf(b), 1); d.dropped = [a, b]; d.phase = 'declare'; }
  const declarerCards12 = d => d.hands[d.declarer].concat(d.skat, d.dropped);
  function declare(d, c) { d.c = c; d.phase = 'play'; d.leader = vorhand(d); d.turn = d.leader; d.trickNo = 0; d.trick = []; }
  const lead = d => d.trick.length ? d.trick[0] : -1;
  const legalFor = (d, p) => legal(d.hands[p], lead(d), d.c.game);
  function play(d, card) {
    const p = d.turn;
    if (lead(d) >= 0 && follow(card, d.c.game) !== follow(lead(d), d.c.game)) d.voids[p][follow(lead(d), d.c.game)] = 1;
    d.hands[p].splice(d.hands[p].indexOf(card), 1);
    d.trick.push(card);
    d.turn = (d.turn + 1) % 3;
    return d.trick.length === 3;
  }
  function collectTrick(d) {
    const t = d.trick.slice(), w = (d.leader + trickWinner(t, d.c.game)) % 3;
    d.won[w].push(...t);
    d.lastTrick = [d.leader, t[0], t[1], t[2], w];
    d.tricks.push(d.lastTrick);
    d.trick = []; d.leader = w; d.turn = w; d.trickNo++;
    if ((d.c.game === 5 && w === d.declarer) || d.trickNo === 10) settle(d);
    return w;
  }
  const declarerPoints = d => d.won[d.declarer].concat(d.skat, d.dropped).reduce((s, c) => s + points(c), 0);
  const declarerTricks = d => d.tricks.filter(t => t[4] === d.declarer).length;
  function originalCards12(d) {
    const l = d.hands[d.declarer].slice();
    for (const t of d.tricks) for (let k = 0; k < 3; k++) if ((t[0] + k) % 3 === d.declarer) l.push(t[1 + k]);
    for (let k = 0; k < d.trick.length; k++) if ((d.leader + k) % 3 === d.declarer) l.push(d.trick[k]);
    return l.concat(d.skat, d.dropped);
  }
  function settle(d) {
    d.phase = 'done';
    const c = d.c, r = { declarer: d.declarer, bid: d.bid, c, won: false, value: 0, schneider: false, schwarz: false, overbid: false, passed: false };
    const pts = declarerPoints(d), tr = declarerTricks(d);
    if (c.game === 5) { r.won = tr === 0; r.value = nullValue(c); }
    else {
      r.schneider = pts >= 90 || pts <= 30; r.schwarz = tr === 10 || tr === 0;
      r.won = pts >= 61;
      if (c.schneiderAnn && pts < 90) r.won = false;
      if (c.schwarzAnn && tr < 10) r.won = false;
      r.value = value(c, originalCards12(d), r.schneider, r.schwarz);
    }
    r.declPoints = pts; r.declTricks = tr;
    if (r.value < d.bid) {
      r.overbid = true; r.won = false;
      if (c.game === 5) r.value = d.bid; else { let v = r.value; while (v < d.bid) v += BASE[c.game]; r.value = v; }
    }
    r.score = r.won ? r.value : -2 * r.value;
    d.result = r;
  }

  // ---------------------------------------------------------------- Computer-Mitspieler
  function strength(hand, game) {
    if (game === 5) return nullStrength(hand);
    let s = 0;
    const jacks = hand.filter(isJack).length;
    if (game < 4) {
      const trumps = hand.filter(c => isTrump(c, game)).length;
      s += trumps + jacks * 0.6;
      if (hand.includes(3 * 8 + 4)) s += 0.5;
      if (hand.includes(game * 8 + 7)) s += 0.4;
      if (hand.includes(game * 8 + 3)) s += 0.25;
      if (trumps < 5) s -= (5 - trumps) * 0.8;
    } else {
      s += jacks * 1.5;
      if (hand.includes(3 * 8 + 4)) s += 0.6;
      if (jacks < 2) s -= 3;
    }
    for (let su = 0; su < 4; su++) {
      if (game < 4 && su === game) continue;
      const cs = hand.filter(c => suit(c) === su && !isJack(c));
      const ace = cs.some(c => rank(c) === 7), ten = cs.some(c => rank(c) === 3);
      if (ace) s += game === 4 ? 1.4 : 1.1;
      if (ten) s += ace ? (game === 4 ? 1.0 : 0.7) : (cs.length >= 3 ? 0.1 : -0.4);
      if (cs.length === 0 && game < 4) s += 0.6;
      if (game === 4 && ace && cs.length >= 4) s += 0.8;
      if (!ace && cs.length >= 1 && game === 4) s -= 0.3 * cs.filter(c => rank(c) < 3).length;
    }
    return s;
  }
  function nullStrength(hand) {
    let risk = 0;
    for (let su = 0; su < 4; su++) {
      const rs = hand.filter(c => suit(c) === su).map(c => power(c, 5)).sort((a, b) => a - b);
      for (let k = 0; k < rs.length; k++) if (rs[k] > 2 * k) risk += (rs[k] - 2 * k) * 0.6;
    }
    return 10 - risk;
  }
  function bidLimit(hand, level, rnd) {
    const need = level === 1 ? 7.0 : level === 3 ? 7.8 : 7.5;
    let best = 0;
    for (let g = 0; g <= 5; g++) {
      const st = strength(hand, g) + (level === 1 ? rnd() * 2 - 1 : 0);
      if (g === 5) { if (st >= 9.2) best = Math.max(best, 23); continue; }
      if (st < need) continue;
      let m = Math.abs(matadors(hand, g)) + 1;
      if (m > 4 && matadors(hand, g) < 0) m = 4;
      best = Math.max(best, BASE[g] * m);
    }
    return best;
  }
  const wantsBid = (hand, v, level, rnd) => v <= bidLimit(hand, level, rnd);
  function playsHand(hand, bid, level) {
    if (level === 1) return false;
    for (let g = 0; g <= 4; g++) { const c = contract(); c.game = g; c.hand = true; if (strength(hand, g) >= 11 && baseValue(c, hand) >= bid) return true; }
    return false;
  }
  function chooseGame(hand12, bid) {
    let bestS = -Infinity, best = null, drop = [hand12[0], hand12[1]];
    for (let g = 0; g <= 5; g++) {
      const c = contract(); c.game = g;
      const v = g === 5 ? 23 : baseValue(c, hand12);
      for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
        const a = hand12[i], b = hand12[j];
        if (g < 5 && (isTrump(a, g) || isTrump(b, g))) continue;
        const h = hand12.filter(x => x !== a && x !== b);
        let s = strength(h, g) + (g < 5 ? (points(a) + points(b)) * 0.06 : 0);
        if (v < bid) s -= 100;
        if (s > bestS) { bestS = s; best = c; drop = [a, b]; }
      }
    }
    return { c: best, drop };
  }
  function chooseHandGame(hand, bid) {
    let best = null, bs = -Infinity;
    for (let g = 0; g <= 4; g++) { const c = contract(); c.game = g; c.hand = true; const s = strength(hand, g) - (baseValue(c, hand) >= bid ? 0 : 100); if (s > bs) { bs = s; best = c; } }
    return best;
  }

  function cardsOut(d, me) {
    const s = new Set([...Array(32).keys()]);
    for (const t of d.tricks) { s.delete(t[1]); s.delete(t[2]); s.delete(t[3]); }
    for (const c of d.trick) s.delete(c);
    for (const c of d.hands[me]) s.delete(c);
    if (me === d.declarer) for (const c of d.dropped) s.delete(c);
    return s;
  }
  function chooseCard(d, me, level, rnd) {
    const lg = legalFor(d, me);
    if (lg.length === 1) return lg[0];
    if (level === 1) {
      if (Math.floor(rnd() * 4) === 0) return lg[Math.floor(rnd() * lg.length)];
      return heuristic(d.c.game, d.declarer, me, d.leader, d.trick, d.hands[me], lg, cardsOut(d, me));
    }
    return monteCarlo(d, me, lg, level === 3 ? 70 : 24, rnd);
  }
  function monteCarlo(d, me, lg, samples, rnd) {
    const score = new Array(lg.length).fill(0), decl = me === d.declarer;
    for (let s = 0; s < samples; s++) {
      const hands = sample(d, me, rnd);
      if (!hands) break;
      for (let i = 0; i < lg.length; i++) { const v = rollout(d, hands, lg[i]); score[i] += decl ? v : -v; }
    }
    let best = 0;
    for (let i = 1; i < lg.length; i++) if (score[i] > score[best] + 1e-9) best = i;
    const h = heuristic(d.c.game, d.declarer, me, d.leader, d.trick, d.hands[me], lg, cardsOut(d, me)), hi = lg.indexOf(h);
    if (hi >= 0 && score[hi] >= score[best] - 0.05 * samples) return h;
    return lg[best];
  }
  function sample(d, me, rnd) {
    const hands = [null, null, null, null], known = [false, false, false];
    hands[me] = d.hands[me].slice(); known[me] = true;
    if (d.c.game === 5 && d.c.ouvert && d.declarer !== me) { hands[d.declarer] = d.hands[d.declarer].slice(); known[d.declarer] = true; }
    const unknown = [];
    for (let p = 0; p < 3; p++) if (!known[p]) unknown.push(...d.hands[p]);
    let skatCount = 0, skatKnown = null;
    if (me === d.declarer && d.dropped.length) skatKnown = d.dropped.slice();
    else { unknown.push(...d.dropped, ...d.skat); skatCount = d.dropped.length + d.skat.length; }
    const eligible = (c, ign) => [0, 1, 2].map(p => !known[p] && (ign || !d.voids[p][follow(c, d.c.game)])).concat([true]);
    for (let attempt = 0; attempt < 30; attempt++) {
      for (let i = unknown.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [unknown[i], unknown[j]] = [unknown[j], unknown[i]]; }
      const need = [0, 0, 0, skatCount];
      for (let p = 0; p < 3; p++) if (!known[p]) need[p] = d.hands[p].length;
      const bins = [[], [], [], []], ign = attempt > 20;
      const order = unknown.slice().sort((a, b) => eligible(a, ign).filter(x => x).length - eligible(b, ign).filter(x => x).length);
      let ok = true;
      for (const c of order) {
        const el = eligible(c, ign), ch = [];
        for (let b = 0; b < 4; b++) if (el[b] && bins[b].length < need[b]) ch.push(b);
        if (!ch.length) { ok = false; break; }
        bins[ch[Math.floor(rnd() * ch.length)]].push(c);
      }
      if (!ok) continue;
      for (let p = 0; p < 3; p++) if (!known[p]) hands[p] = bins[p];
      hands[3] = skatKnown || bins[3];
      return hands;
    }
    return null;
  }
  function rollout(d, hands0, first) {
    const game = d.c.game, decl = d.declarer, hands = hands0.slice(0, 3).map(h => h.slice());
    const trick = d.trick.slice();
    let leader = d.leader, turn = d.turn;
    let declPts = d.won[decl].reduce((s, c) => s + points(c), 0);
    const out = new Set([...Array(32).keys()]);
    for (const t of d.tricks) { out.delete(t[1]); out.delete(t[2]); out.delete(t[3]); }
    for (const c of trick) out.delete(c);
    let card = first, left = 10 - d.trickNo;
    for (;;) {
      hands[turn].splice(hands[turn].indexOf(card), 1); trick.push(card); out.delete(card);
      turn = (turn + 1) % 3;
      if (trick.length === 3) {
        const w = (leader + trickWinner(trick, game)) % 3;
        if (w === decl) declPts += trick.reduce((s, c) => s + points(c), 0);
        trick.length = 0; leader = w; turn = w; left--;
        if (game === 5 && w === decl) return -1;
        if (left === 0) break;
      }
      const lg = legal(hands[turn], trick.length ? trick[0] : -1, game);
      card = heuristic(game, decl, turn, leader, trick, hands[turn], lg, out);
    }
    if (game === 5) return 1;
    declPts += hands0[3].reduce((s, c) => s + points(c), 0);
    return (declPts >= 61 ? 1 : -1) + (declPts - 60) / 120;
  }
  const lowest = (cards, g) => cards.slice().sort((a, b) => (points(a) * 10 + (isTrump(a, g) ? 60 : 0) + power(a, g)) - (points(b) * 10 + (isTrump(b, g) ? 60 : 0) + power(b, g)))[0];
  function highestLeft(c, lead, g, out, hand) { for (const o of out) if (!hand.includes(o) && o !== c && beats(o, c, lead, g)) return false; return true; }
  function heuristic(game, decl, me, leader, trick, hand, lg, out) {
    if (lg.length === 1) return lg[0];
    const iDecl = me === decl;
    if (game === 5) return nullPlay(decl, me, leader, trick, lg);
    if (!trick.length) {
      const trumps = lg.filter(c => isTrump(c, game));
      const trumpsOut = [...out].filter(c => isTrump(c, game) && !hand.includes(c)).length;
      if (iDecl) {
        if (trumps.length && trumpsOut > 0) {
          const top = trumps.slice().sort((a, b) => power(b, game) - power(a, game))[0];
          const isTop = ![...out].some(c => isTrump(c, game) && !hand.includes(c) && power(c, game) > power(top, game));
          return isTop ? top : trumps.slice().sort((a, b) => power(a, game) - power(b, game))[0];
        }
        const aces = lg.filter(c => !isTrump(c, game) && rank(c) === 7);
        if (aces.length) return aces[0];
        const tens = lg.filter(c => !isTrump(c, game) && rank(c) === 3 && !out.has(suit(c) * 8 + 7));
        if (tens.length) return tens[0];
        return lowest(lg, game);
      }
      const oa = lg.filter(c => !isTrump(c, game) && rank(c) === 7);
      if (oa.length) return oa[0];
      const side = lg.filter(c => !isTrump(c, game));
      if (side.length) {
        const counts = {}; for (const c of side) counts[suit(c)] = (counts[suit(c)] || 0) + 1;
        const shortSuit = +Object.keys(counts).sort((a, b) => counts[a] - counts[b])[0];
        return lowest(side.filter(c => suit(c) === shortSuit), game);
      }
      return lowest(lg, game);
    }
    const curW = trickWinner(trick, game), curWinner = (leader + curW) % 3;
    const partnerWins = !iDecl && curWinner !== decl, last = trick.length === 2;
    const trickPts = trick.reduce((s, c) => s + points(c), 0);
    const winning = lg.filter(c => beats(c, trick[curW], trick[0], game));
    if (partnerWins) {
      const safe = last || highestLeft(trick[curW], trick[0], game, out, hand);
      if (safe) return lg.slice().sort((a, b) => (points(b) * 10 - (isTrump(b, game) ? 50 : 0) - power(b, game)) - (points(a) * 10 - (isTrump(a, game) ? 50 : 0) - power(a, game)))[0];
      return lowest(lg, game);
    }
    if (winning.length) {
      if (last) return winning.slice().sort((a, b) => ((isTrump(a, game) ? 100 : 0) + power(a, game) - points(a) * 2) - ((isTrump(b, game) ? 100 : 0) + power(b, game) - points(b) * 2))[0];
      const sure = winning.filter(c => highestLeft(c, trick[0], game, out, hand));
      if (sure.length) return sure.slice().sort((a, b) => (power(a, game) - points(a)) - (power(b, game) - points(b)))[0];
      if (trickPts >= 10) return winning.slice().sort((a, b) => power(a, game) - power(b, game))[0];
    }
    return lowest(lg, game);
  }
  function nullPlay(decl, me, leader, trick, lg) {
    const g = 5, asc = (a, b) => power(a, g) - power(b, g), desc = (a, b) => power(b, g) - power(a, g);
    if (!trick.length) return lg.slice().sort(asc)[0];
    const curW = trickWinner(trick, g), curWinner = (leader + curW) % 3;
    const under = lg.filter(c => !beats(c, trick[curW], trick[0], g));
    if (me === decl) return under.length ? under.sort(desc)[0] : lg.slice().sort(asc)[0];
    if (curWinner === decl) return under.length ? under.sort(desc)[0] : lg.slice().sort(desc)[0];
    return lg.slice().sort(desc)[0];
  }

  return { SUITS, RANKS, BASE, BIDS, suit, rank, points, isJack, cardName, code, fromCode, isTrump, follow, power, beats, trickWinner, legal, sorted,
           contract, gameName, nullValue, matadors, value, baseValue, nextBid, shuffle, fromCards, vorhand, mittelhand, hinterhand, bidTurn,
           bidderAct, listenerAct, lastAct, takeSkat, playHand, discard, declarerCards12, declare, legalFor, play, collectTrick,
           strength, bidLimit, wantsBid, playsHand, chooseGame, chooseHandGame, chooseCard, heuristic };
})();
if (typeof module !== 'undefined') module.exports = Skat;
