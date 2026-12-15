// Skat – Handy-Oberfläche. Ablauf wie in der Windows-App (F:\Claude\Spielesammlung\Skat\src\Gui.cs).
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const UI_FONT = '"Segoe UI", system-ui, Roboto, sans-serif';
  const FELTS = [['Grün', '#1E5C3A'], ['Blau', '#1C476A'], ['Rot', '#6A1E2A'], ['Grau', '#3A3A3A'], ['Lila', '#45326A']];
  const BACKS = [['Rot', '#A33232'], ['Blau', '#2D5296'], ['Grün', '#2E6B45'], ['Schwarz', '#2A2A2A'], ['Gold', '#A8843A']];
  const LEVEL_NAMES = ['', 'Leicht', 'Mittel', 'Schwer'], NAMES = ['Du', 'Anna', 'Ben'];
  const LOOK = { felt: 0, back: 0, four: true, fast: false, showTricks: true };
  const DEFAULTS = Object.assign({ level: 2 }, LOOK);
  const N = v => (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('de-DE');
  const signed = v => v > 0 ? '+' + N(v) : v < 0 ? N(v) : '±0';
  const rnd = Math.random;

  function load(key, def) { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : def; } catch (e) { return def; } }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* privates Fenster */ } }
  let cfg = Object.assign({}, DEFAULTS, load('skat.einstellungen', {}));
  if (!(cfg.level >= 1 && cfg.level <= 3)) cfg.level = 2;
  if (!(cfg.felt >= 0 && cfg.felt < FELTS.length)) cfg.felt = 0;
  if (!(cfg.back >= 0 && cfg.back < BACKS.length)) cfg.back = 0;
  let stats = load('skat.statistik', []);
  if (!Array.isArray(stats)) stats = [];

  // ---------------------------------------------------------------- Spielzustand
  let deal = null, dealer = 2, level = cfg.level, flowId = 0, busy = false, note = null, banner = null, showSkat = false, hintCard = -1;
  let list = [], totals = [0, 0, 0], selected = new Set(), playable = new Set(), actions = [];

  // ---------------------------------------------------------------- Karten (wie Poker, mit Skat-Werten; wahlweise vierfarbig)
  const FACE = '#FAFAF7';
  const SUIT_PATHS = ['M50 4 C80 26 98 44 98 62 C98 76 87 84 75 84 C65 84 57 79 53 71 L58 96 L42 96 L47 71 C43 79 35 84 25 84 C13 84 2 76 2 62 C2 44 20 26 50 4 Z',
                      'M50 92 C20 70 2 52 2 31 C2 15 14 5 28 5 C38 5 46 11 50 21 C54 11 62 5 72 5 C86 5 98 15 98 31 C98 52 80 70 50 92 Z', 'M50 2 L90 50 L50 98 L10 50 Z', null];
  const PATH_OF = [2, 1, 0, 3];       // Skat-Farbe (Karo, Herz, Pik, Kreuz) → Pfad (Pik, Herz, Karo, Kreuz)
  let suitCache = null;
  function suitPath(p) {
    if (!suitCache) {
      suitCache = SUIT_PATHS.map(d => d ? new Path2D(d) : null);
      const q = new Path2D();
      [[50, 25, 21], [25, 61, 21], [75, 61, 21], [50, 54, 14]].forEach(([x, y, r]) => { q.moveTo(x + r, y); q.arc(x, y, r, 0, Math.PI * 2); });
      q.moveTo(50, 52); q.lineTo(59, 96); q.lineTo(41, 96); q.closePath();
      suitCache[3] = q;
    }
    return suitCache[p];
  }
  const suitColor = (s, four) => four ? ['#E08A00', '#C62828', '#2E7D32', '#1C1C1C'][s] : (s >= 2 ? '#1C1C1C' : '#C62828');
  function drawSuit(ctx, s, x, y, w, h, color) { ctx.save(); ctx.translate(x, y); ctx.scale(w / 100, h / 100); ctx.fillStyle = color; ctx.fill(suitPath(PATH_OF[s])); ctx.restore(); }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawCard(ctx, c, x, y, w, h, back, down, four) {
    ctx.save();
    const rad = w * 0.075;
    ctx.fillStyle = 'rgba(0,0,0,.27)'; rr(ctx, x + w * 0.015, y + w * 0.03, w, h, rad); ctx.fill();
    rr(ctx, x, y, w, h, rad); ctx.fillStyle = FACE; ctx.fill();
    if (down || c == null || c < 0) {
      const ins = w * 0.07;
      ctx.save(); rr(ctx, x + ins, y + ins, w - 2 * ins, h - 2 * ins, rad * 0.6); ctx.fillStyle = back; ctx.fill(); ctx.clip();
      const step = Math.max(3, w / 9);
      ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = Math.max(1, w / 70); ctx.beginPath();
      for (let px = x - h; px < x + w; px += step) { ctx.moveTo(px, y); ctx.lineTo(px + h, y + h); ctx.moveTo(px, y + h); ctx.lineTo(px + h, y); }
      ctx.stroke(); ctx.restore();
    } else {
      const s = Skat.suit(c), r = Skat.rank(c), col = suitColor(s, four), label = Skat.RANKS[r];
      const fs = h * (r === 3 ? 0.2 : 0.23);
      ctx.fillStyle = col; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.font = '600 ' + fs + 'px ' + UI_FONT;
      ctx.fillText(label, x + w * 0.08, y + h * 0.04);
      const ss = w * 0.26;
      drawSuit(ctx, s, x + w * 0.08, y + h * 0.06 + fs, ss, ss, col);
      if (r >= 4 && r <= 6) {
        ctx.font = '300 ' + (h * 0.42) + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, x + w * 0.62, y + h * 0.62);
      } else { const z = w * 0.5; drawSuit(ctx, s, x + w * 0.42 - z * 0.3 + (r === 7 ? 0 : 0), y + h * 0.5, z, z, col); }
    }
    rr(ctx, x, y, w, h, rad); ctx.strokeStyle = 'rgba(0,0,0,.47)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
  function shade(hex, k) {
    const v = parseInt(hex.slice(1), 16), c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(x => Math.round(Math.max(0, Math.min(255, k >= 0 ? x + (255 - x) * k : x * (1 + k)))));
    return 'rgb(' + c.join(',') + ')';
  }
  function sizeCanvas(c, w, h) {
    const dpr = window.devicePixelRatio || 1, pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return ctx;
  }

  // ---------------------------------------------------------------- Tisch
  let handRects = [];
  const role = (d, p) => {
    let r = p === Skat.vorhand(d) ? 'Vorhand' : p === Skat.mittelhand(d) ? 'Mittelhand' : 'Hinterhand';
    if (d.declarer >= 0 && d.phase !== 'bidding') r += p === d.declarer ? ' · Alleinspieler' : ' · Gegenspieler';
    return r;
  };
  const handOrder = d => Skat.sorted(d.hands[0], d.phase === 'play' || d.phase === 'done' ? d.c.game : -1);
  function paintTable(ctx, W, H, d, look, st) {
    ctx.clearRect(0, 0, W, H);
    const felt = FELTS[look.felt][1], back = BACKS[look.back][1], four = look.four;
    rr(ctx, 1, 1, W - 2, H - 2, 14); ctx.fillStyle = '#2A1E14'; ctx.fill();
    const ins = 7;
    rr(ctx, ins, ins, W - 2 * ins, H - 2 * ins, 10);
    const grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.65);
    grad.addColorStop(0, shade(felt, 0.1)); grad.addColorStop(1, shade(felt, -0.25));
    ctx.fillStyle = grad; ctx.fill();
    const out = [];
    if (!d) return out;
    const ch = Math.min(H * 0.27, W * 0.2 / 0.7, 150), cw = ch * 0.7, cx = W / 2;
    const plateW = Math.min(W * 0.44, 210), plateH = 40, pad = ins + 6;
    // Gegner oben links (1) und rechts (2)
    let fanBottom = 0;
    for (const p of [1, 2]) {
      const bx = p === 1 ? pad : W - pad - plateW, by = pad;
      plate(ctx, d, p, bx, by, plateW, plateH, look);
      const open = (d.phase === 'play' || d.phase === 'done') && d.c.game === 5 && d.c.ouvert && d.declarer === p || (d.phase === 'done' && st.showSkat);
      const cards = open ? Skat.sorted(d.hands[p], d.c.game) : d.hands[p];
      const sw = open ? Math.min(cw * 0.62, (plateW - 4) / 4) : cw * 0.5, sh = sw / 0.7;
      const step = cards.length > 1 ? Math.min(open ? sw * 0.55 : sw * 0.24, (plateW - sw) / (cards.length - 1)) : 0;
      const fx = p === 1 ? bx : bx + plateW - sw - step * (cards.length - 1), fy = by + plateH + 6;
      cards.forEach((c, i) => drawCard(ctx, c, fx + i * step, fy, sw, sh, back, !open, four));
      fanBottom = Math.max(fanBottom, fy + sh);
    }
    // eigene Karten unten
    const hand = handOrder(d), n = hand.length, maxW = W - 2 * pad;
    const step = n > 1 ? Math.min(cw * 0.98, (maxW - cw) / (n - 1)) : 0, total = cw + step * (n - 1);
    const x0 = cx - total / 2, y0 = H - pad - ch;
    // Mitte zwischen den Gegnerkarten und der Hand
    const midTop = fanBottom + 4, midBot = y0 - 6, cy = (midTop + midBot) / 2;
    const tch = Math.min(ch * 0.9, (midBot - midTop) / 1.25), tcw = tch * 0.7;
    if (d.phase === 'bidding' || d.phase === 'skat' || (d.phase === 'done' && st.showSkat && d.skat.length + d.dropped.length > 0)) {
      const skat = d.skat.length ? d.skat : d.dropped, open = d.phase === 'done' && st.showSkat;
      skat.forEach((c, i) => drawCard(ctx, c, cx - tcw * 1.05 + i * tcw * 1.1, cy - tch / 2, tcw, tch, back, !open, four));
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '600 12px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText('Skat', cx, cy - tch / 2 - 3);
    } else if (d.phase === 'play' || d.phase === 'done') {
      let trick = d.trick, leader = d.leader;
      if (st.showLast && d.lastTrick) { trick = d.lastTrick.slice(1, 4); leader = d.lastTrick[0]; }
      else if (!trick.length && d.lastTrick && d.phase === 'done') { trick = d.lastTrick.slice(1, 4); leader = d.lastTrick[0]; }
      trick.forEach((c, k) => {
        const p = (leader + k) % 3;
        const x = p === 0 ? cx - tcw / 2 : p === 1 ? cx - tcw * 1.45 : cx + tcw * 0.45;
        const y = p === 0 ? cy - tch * 0.38 : cy - tch * 0.62;
        ctx.save(); ctx.translate(x + tcw / 2, y + tch / 2); ctx.rotate((p === 0 ? 0 : p === 1 ? -8 : 8) * Math.PI / 180);
        drawCard(ctx, c, -tcw / 2, -tch / 2, tcw, tch, back, false, four);
        ctx.restore();
      });
      if (st.showLast && d.lastTrick) {
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '600 12px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText('Letzter Stich – an ' + NAMES[d.lastTrick[4]], cx, cy - tch * 0.62 - 4);
      }
    }
    if (st.banner) {
      ctx.font = '600 13px ' + UI_FONT;
      const tw = ctx.measureText(st.banner).width, bw = tw + 24, bh = 26, by = Math.min(midBot - bh - 2, cy + tch * 0.62 + 6);
      rr(ctx, cx - bw / 2, by, bw, bh, 6); ctx.fillStyle = 'rgba(18,18,18,.86)'; ctx.fill();
      ctx.fillStyle = '#EDEDED'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(st.banner, cx, by + bh / 2 + 0.5);
    }
    // eigene Sprechblase / Rolle über der Hand links
    ctx.font = '12px ' + UI_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(255,255,255,.75)';
    let mine = role(d, 0);
    if (look.showTricks && (d.phase === 'play' || d.phase === 'done')) { const t = d.tricks.filter(x => x[4] === 0).length; if (t) mine += ' · ' + t + (t === 1 ? ' Stich' : ' Stiche'); }
    ctx.fillText(mine, pad + 2, y0 - (st.selected.size ? ch * 0.22 : 4));
    if ((d.phase === 'bidding' || d.phase === 'skat') && d.said[0]) bubble(ctx, d.said[0], pad + 2 + ctx.measureText(mine).width + 8, y0 - 26);
    hand.forEach((c, i) => {
      const sel = st.selected.has(c), x = x0 + i * step, y = y0 - (sel ? ch * 0.2 : 0);
      drawCard(ctx, c, x, y, cw, ch, back, false, four);
      if (st.playable.size && !st.playable.has(c)) { rr(ctx, x, y, cw, ch, cw * 0.075); ctx.fillStyle = 'rgba(20,20,20,.47)'; ctx.fill(); }
      if (c === st.hint) { rr(ctx, x - 1.5, y - 1.5, cw + 3, ch + 3, cw * 0.08); ctx.strokeStyle = 'rgba(40,200,90,.9)'; ctx.lineWidth = 3; ctx.stroke(); }
      out.push({ c, x, y, w: i === n - 1 ? cw : step, h: ch });
    });
    return out;
  }
  function plate(ctx, d, p, x, y, w, h, look) {
    const active = d.phase === 'play' && d.turn === p || d.phase === 'bidding' && Skat.bidTurn(d) === p;
    rr(ctx, x, y, w, h, 6); ctx.fillStyle = 'rgba(18,18,18,.84)'; ctx.fill();
    ctx.strokeStyle = active ? '#E6E6E6' : 'rgba(255,255,255,.3)'; ctx.lineWidth = active ? 2 : 1; ctx.stroke();
    let l1 = NAMES[p];
    if (look.showTricks && (d.phase === 'play' || d.phase === 'done')) { const t = d.tricks.filter(x => x[4] === p).length; if (t) l1 += ' · ' + t + (t === 1 ? ' Stich' : ' Stiche'); }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#EDEDED'; ctx.font = '600 13px ' + UI_FONT; ctx.fillText(fit(ctx, l1, w - 16), x + 8, y + h * 0.32);
    ctx.fillStyle = '#9E9E9E'; ctx.font = '11.5px ' + UI_FONT; ctx.fillText(fit(ctx, role(d, p), w - 16), x + 8, y + h * 0.72);
    const said = d.phase === 'bidding' || d.phase === 'skat' ? d.said[p] : '';
    if (said) bubble(ctx, said, p === 1 ? x + w - 40 : x + 6, y + h + 4 + (d.hands[p].length ? 0 : 0), true);
  }
  function bubble(ctx, text, x, y, onCards) {
    ctx.font = '600 13px ' + UI_FONT;
    const w = ctx.measureText(text).width + 16, h = 24;
    rr(ctx, x, y, w, h, 8); ctx.fillStyle = text === 'Passe' ? '#5A5A5A' : '#F2F2F2'; ctx.fill();
    ctx.fillStyle = text === 'Passe' ? '#FFFFFF' : '#161616'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 8, y + h / 2 + 0.5);
  }
  function fit(ctx, s, maxW) { if (ctx.measureText(s).width <= maxW) return s; while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; }

  const cv = $('table'), wrap = $('tableWrap');
  let showLast = false;
  function draw() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w < 40 || h < 40) return;
    handRects = paintTable(sizeCanvas(cv, w, h), w, h, deal, cfg, { showSkat, banner, selected, playable, hint: hintCard, showLast });
  }
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = handRects.length - 1; i >= 0; i--) {
      const h = handRects[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { cardClicked(h.c); return; }
    }
  });

  // ---------------------------------------------------------------- Anzeige
  function el_(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function infoCard(el, suit, title, sub, val, cap, active) {
    el.innerHTML = '';
    el.classList.toggle('active', !!active);
    const c = document.createElement('canvas');
    c.style.width = c.style.height = '26px';
    const ctx = sizeCanvas(c, 26, 26);
    if (suit >= 0) drawSuit(ctx, suit, 1, 1, 24, 24, '#EDEDED'); else { ctx.strokeStyle = '#9E9E9E'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, 18, 18); }
    const names = el_('div', 'names'); names.append(el_('div', 'title', title), el_('div', 'sub', sub));
    const v = el_('div', 'val'); v.append(el_('b', null, val), el_('span', null, cap));
    el.append(c, names, v);
  }
  function humanTurn() {
    if (!deal) return false;
    switch (deal.phase) {
      case 'bidding': return Skat.bidTurn(deal) === 0;
      case 'skat': case 'discard': case 'declare': return deal.declarer === 0;
      case 'play': return deal.turn === 0;
    }
    return false;
  }
  function render() {
    const d = deal;
    // Infokarte unten: Spiel
    let title, sub, val = '', cap = '', suit = -1;
    if (d.phase === 'bidding') { title = 'Reizen'; sub = d.bid ? 'zuletzt ' + d.bid : 'Mittelhand sagt Vorhand'; val = d.bid ? String(d.bid) : ''; cap = d.bid ? 'gereizt' : ''; }
    else if (d.declarer >= 0 && d.c.game >= 0) {
      suit = d.c.game < 4 ? d.c.game : -1; title = Skat.gameName(d.c);
      sub = (d.declarer === 0 ? 'Du spielst' : NAMES[d.declarer] + ' spielt') + ' · gereizt ' + d.bid;
      if (d.phase === 'done' && d.result && !d.result.passed) { val = signed(d.result.score); cap = d.result.won ? 'gewonnen' : 'verloren'; }
      else { val = 'Stich ' + Math.min(10, d.trickNo + 1); cap = 'von 10'; }
    } else if (d.declarer >= 0) { title = (d.declarer === 0 ? 'Du' : NAMES[d.declarer]) + ' – Alleinspieler'; sub = 'gereizt bis ' + d.bid; val = String(d.bid); cap = 'gereizt'; }
    else { title = 'Eingepasst'; sub = 'Alle haben gepasst'; }
    infoCard($('pYou'), suit, title, sub, val, cap, humanTurn());
    infoCard($('pTable'), -1, 'Liste · ' + LEVEL_NAMES[level], 'Du ' + N(totals[0]) + ' · Anna ' + N(totals[1]) + ' · Ben ' + N(totals[2]), 'Spiel ' + (list.length + 1), '', false);
    // Spielliste (Breitbild)
    const rl = $('roundList');
    rl.innerHTML = '';
    if (!list.length) rl.append(el_('div', 'empty', 'Noch keine Spiele in dieser Liste.'));
    for (const e of list.slice().reverse()) {
      const row = el_('div', 'lrow' + (e.declarer === 0 ? ' me' : ''));
      row.append(el_('span', null, e.no + '. ' + (e.declarer < 0 ? 'eingepasst' : e.name + ' (' + NAMES[e.declarer] + ') ' + signed(e.score))));
      row.append(el_('span', 'sc', e.totals.map(N).join(' · ')));
      rl.append(row);
    }
    // Aktionsknöpfe
    ['aA', 'aB', 'aC'].forEach((id, i) => {
      const b = $(id), a = actions[i];
      b.hidden = !a;
      if (a) { b.textContent = a.text; b.disabled = !!a.disabled; b.className = 'btn' + (i === 0 ? ' primary' : ''); }
    });
    $('aHint').disabled = busy || !humanTurn() || d.phase === 'declare';
    $('aLast').disabled = !d.lastTrick || d.phase !== 'play';
    $('status').textContent = note || '';
    $('info').textContent = 'Spiel ' + (list.length + 1) + ' · Du ' + N(totals[0]) + ' · Anna ' + N(totals[1]) + ' · Ben ' + N(totals[2]);
    draw();
  }
  function setActions(...a) { actions = a.filter(x => x); render(); }

  // ---------------------------------------------------------------- Ablauf
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const pause = ms => cfg.fast ? ms / 3 : ms;
  function nextDeal() {
    dealer = (dealer + 1) % 3;
    deal = Skat.shuffle(dealer, rnd);
    showSkat = false; banner = null; selected = new Set(); playable = new Set(); hintCard = -1; showLast = false;
    const r = 0 === Skat.vorhand(deal) ? 'Vorhand' : 0 === Skat.mittelhand(deal) ? 'Mittelhand' : 'Hinterhand';
    note = 'Neues Spiel – ' + NAMES[dealer] + (dealer === 0 ? ' gibst' : ' gibt') + ', du bist ' + r + '.';
    actions = [];
    render();
  }
  async function advance() {
    const id = ++flowId;
    while (id === flowId) {
      render();
      const d = deal;
      if (d.phase === 'bidding') {
        if (Skat.bidTurn(d) === 0) { offerBid(); return; }
        actions = []; note = NAMES[Skat.bidTurn(d)] + ' überlegt …'; render();
        await delay(pause(800));
        if (id !== flowId) return;
        botBid(Skat.bidTurn(d));
      } else if (d.phase === 'skat') {
        if (d.declarer === 0) { offerSkat(); return; }
        await delay(pause(700));
        if (id !== flowId) return;
        botDeclare(d.declarer);
      } else if (d.phase === 'discard') { offerDiscard(); return; }
      else if (d.phase === 'declare') { offerDeclare(); return; }
      else if (d.phase === 'play') {
        if (d.turn === 0) { offerPlay(); return; }
        actions = []; playable = new Set(); busy = true;
        if (d.trick.length) note = NAMES[d.turn] + ' ist dran …';
        render();
        await delay(30);
        const t0 = Date.now(), p = d.turn;
        const card = Skat.chooseCard(d, p, level, rnd);
        const wait = pause(650) - (Date.now() - t0);
        if (wait > 0) await delay(wait);
        busy = false;
        if (id !== flowId || d !== deal) return;
        await playCard(card, id);
        if (id !== flowId) return;
      } else { finish(); return; }
    }
  }
  function botBid(p) {
    const d = deal, h = d.hands[p];
    if (d.stage === 3) Skat.lastAct(d, Skat.wantsBid(h, 18, level, rnd));
    else if (d.bidderToSpeak) Skat.bidderAct(d, Skat.wantsBid(h, Skat.nextBid(d.bid), level, rnd));
    else Skat.listenerAct(d, Skat.wantsBid(h, d.bid, level, rnd));
    note = NAMES[p] + ': ' + d.said[p];
  }
  function botDeclare(p) {
    const d = deal;
    let c;
    if (Skat.playsHand(d.hands[p], d.bid, level)) { Skat.playHand(d); c = Skat.chooseHandGame(d.hands[p], d.bid); }
    else { Skat.takeSkat(d); const r = Skat.chooseGame(d.hands[p], d.bid); c = r.c; Skat.discard(d, r.drop[0], r.drop[1]); }
    Skat.declare(d, c);
    note = NAMES[p] + ' spielt ' + Skat.gameName(c) + ' (gereizt ' + d.bid + ').';
    banner = NAMES[p] + ' spielt ' + Skat.gameName(c);
  }
  function offerBid() {
    const d = deal;
    playable = new Set();
    if (d.stage === 3) { note = 'Alle anderen haben gepasst – sagst du 18 oder passt du auch?'; setActions({ text: '18 sagen', run: () => humanBid(true) }, { text: 'Passe', run: () => humanBid(false) }); }
    else if (d.bidderToSpeak) { note = 'Du reizt ' + NAMES[d.listener] + ' – ' + Skat.nextBid(d.bid) + ' sagen oder passen?'; setActions({ text: Skat.nextBid(d.bid) + ' sagen', run: () => humanBid(true) }, { text: 'Passe', run: () => humanBid(false) }); }
    else { note = NAMES[d.bidder] + ' sagt ' + d.bid + ' – hältst du mit?'; setActions({ text: 'Ja (' + d.bid + ')', run: () => humanBid(true) }, { text: 'Passe', run: () => humanBid(false) }); }
  }
  function humanBid(yes) {
    const d = deal;
    if (d.phase !== 'bidding' || Skat.bidTurn(d) !== 0) return;
    if (d.stage === 3) Skat.lastAct(d, yes); else if (d.bidderToSpeak) Skat.bidderAct(d, yes); else Skat.listenerAct(d, yes);
    note = 'Du: ' + d.said[0];
    advance();
  }
  function offerSkat() {
    note = 'Du bist Alleinspieler (gereizt ' + deal.bid + '). Nimmst du den Skat auf oder spielst du Hand?';
    setActions({ text: 'Skat aufnehmen', run: () => { Skat.takeSkat(deal); advance(); } }, { text: 'Hand spielen …', run: () => { Skat.playHand(deal); advance(); } });
  }
  function offerDiscard() {
    playable = new Set(deal.hands[0]);
    if (!note || !note.startsWith('Tipp')) note = selected.size < 2 ? 'Tippe zwei Karten zum Drücken an (' + selected.size + ' von 2).' : 'Zwei Karten gewählt – jetzt drücken.';
    setActions({ text: 'Drücken', run: doDiscard, disabled: selected.size !== 2 });
  }
  function doDiscard() {
    if (selected.size !== 2) return;
    const [a, b] = [...selected];
    Skat.discard(deal, a, b);
    selected = new Set(); playable = new Set(); note = null;
    advance();
  }
  function offerDeclare() {
    playable = new Set();
    note = 'Sag dein Spiel an.';
    setActions({ text: 'Spiel ansagen …', run: gameSheet });
    gameSheet();
  }
  function offerPlay() {
    playable = new Set(Skat.legalFor(deal, 0));
    if (banner && deal.trickNo > 0) banner = null;
    note = deal.trick.length === 0 ? 'Du spielst aus – tippe eine Karte an.' : 'Du bist dran – ' + (playable.size < deal.hands[0].length ? 'bediene.' : 'spiele eine Karte.');
    setActions();
  }
  async function cardClicked(c) {
    const d = deal;
    if (d.phase === 'discard' && d.declarer === 0) {
      if (selected.has(c)) selected.delete(c); else if (selected.size < 2) selected.add(c);
      if (note && note.startsWith('Tipp')) note = null;
      offerDiscard();
      return;
    }
    if (d.phase !== 'play' || d.turn !== 0 || busy || !playable.has(c)) return;
    playable = new Set(); hintCard = -1;
    const id = ++flowId;
    await playCard(c, id);
    if (id === flowId) advance();
  }
  async function playCard(card, id) {
    const d = deal;
    showLast = false;
    if (banner && d.trickNo === 0 && d.trick.length === 0) banner = null;
    const full = Skat.play(d, card);
    render();
    if (!full) return;
    busy = true;
    await delay(pause(1100));
    busy = false;
    if (id !== flowId) return;
    const w = Skat.collectTrick(d), pts = d.lastTrick.slice(1).reduce((s, c) => s + Skat.points(c), 0);
    note = (w === 0 ? 'Du bekommst' : NAMES[w] + ' bekommt') + ' den Stich' + (pts ? ' (' + pts + ' Augen).' : '.');
    render();
  }
  function finish() {
    const d = deal, r = d.result;
    showSkat = true; playable = new Set(); hintCard = -1;
    const e = { no: list.length + 1, declarer: r.passed ? -1 : r.declarer, score: 0, name: '' };
    if (!r.passed) { totals[r.declarer] += r.score; e.score = r.score; e.name = Skat.gameName(d.c); }
    e.totals = totals.slice();
    list.push(e);
    stats.push({ datum: new Date().toISOString(), alleinspieler: e.declarer, spiel: r.passed ? -1 : d.c.game, hand: !r.passed && d.c.hand, ouvert: !r.passed && d.c.ouvert,
                 reiz: d.bid, wert: r.value || 0, gewonnen: !!r.won, wertung: r.score || 0, augen: r.declPoints || 0, stufe: level, name: r.passed ? 'eingepasst' : Skat.gameName(d.c) });
    if (stats.length > 3000) stats.splice(0, stats.length - 3000);
    store('skat.statistik', stats);
    saveGame();
    if (r.passed) { note = r.text; banner = 'Eingepasst'; }
    else {
      const who = r.declarer === 0 ? 'Du' : NAMES[r.declarer];
      const how = d.c.game === 5 ? (r.won ? 'ohne Stich' : 'mit Stich') : r.declPoints + ' Augen' + (r.schwarz ? ', schwarz' : r.schneider ? ', Schneider' : '');
      const res = r.won ? (r.declarer === 0 ? 'gewinnst' : 'gewinnt') : (r.declarer === 0 ? 'verlierst' : 'verliert');
      note = who + ' ' + res + ' ' + Skat.gameName(d.c) + ' (' + how + ')' + (r.overbid ? ' – überreizt' : '') + ': ' + signed(r.score) + '.';
      banner = who + ' ' + res + ' ' + signed(r.score) + (r.overbid ? ' (überreizt)' : '');
    }
    setActions({ text: 'Nächstes Spiel', run: () => { nextDeal(); advance(); } });
  }
  function showHint() {
    if ($('aHint').disabled) return;
    const d = deal;
    if (d.phase === 'bidding') { const lim = Skat.bidLimit(d.hands[0], 3, rnd); note = lim === 0 ? 'Tipp: Dein Blatt ist eher schwach – lieber passen.' : 'Tipp: Reizen bis ' + lim + ' ist vertretbar.'; }
    else if (d.phase === 'skat') note = Skat.playsHand(d.hands[0], d.bid, 3) ? 'Tipp: Dein Blatt ist stark genug für ein Handspiel.' : 'Tipp: Nimm den Skat auf.';
    else if (d.phase === 'discard') {
      const r = Skat.chooseGame(d.hands[0].slice(), d.bid);
      selected = new Set(r.drop);
      note = 'Tipp: ' + Skat.cardName(r.drop[0]) + ' und ' + Skat.cardName(r.drop[1]) + ' drücken, dann ' + Skat.gameName(r.c) + ' spielen.';
      offerDiscard(); return;
    } else if (d.phase === 'play') { hintCard = Skat.chooseCard(d, 0, 3, rnd); note = 'Tipp: ' + Skat.cardName(hintCard) + ' (grün umrandet).'; }
    render();
  }
  function toggleLast() {
    if (!deal.lastTrick) return;
    showLast = !showLast;
    const t = deal.lastTrick;
    note = showLast ? 'Letzter Stich: ' + NAMES[t[0]] + ' ' + Skat.cardName(t[1]) + ', ' + NAMES[(t[0] + 1) % 3] + ' ' + Skat.cardName(t[2]) + ', ' + NAMES[(t[0] + 2) % 3] + ' ' + Skat.cardName(t[3]) + ' – an ' + NAMES[t[4]] + '.' : null;
    render();
  }

  // ---------------------------------------------------------------- Spielstand (Liste; ein angefangenes Spiel wird verworfen)
  function saveGame() { store('skat.spielstand', { stufe: level, geber: dealer, stand: totals, liste: list }); }
  function loadGame() {
    const s = load('skat.spielstand', null);
    if (!s || !Array.isArray(s.liste)) return false;
    if (s.stufe >= 1 && s.stufe <= 3) level = s.stufe;
    if (s.geber >= 0 && s.geber <= 2) dealer = s.geber;
    if (Array.isArray(s.stand) && s.stand.length === 3) totals = s.stand.map(v => +v || 0);
    list = s.liste;
    return true;
  }

  // ---------------------------------------------------------------- Dialoge
  const sheets = [];
  function button(text, cls, onClick) { const b = el_('button', 'fbtn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; }
  function openSheet(title, body, footButtons, wide) {
    return new Promise(resolve => {
      const ov = el_('div', 'overlay'), sh = el_('div', 'sheet' + (wide ? ' wide' : '')), bar = el_('div', 'bar');
      bar.append(el_('h2', null, title));
      const sheet = { ov, result: undefined, resolve };
      const x = button('×', '', () => closeSheet(sheet)); x.className = 'x'; x.setAttribute('aria-label', 'Schließen');
      bar.append(x);
      const b = el_('div', 'body'); b.append(body);
      sh.append(bar, b);
      const fb = footButtons ? footButtons(sheet) : [];
      if (fb.length) { const f = el_('div', 'foot'); f.append(...fb); sh.append(f); }
      ov.append(sh);
      ov.addEventListener('pointerdown', e => { if (e.target === ov) closeSheet(sheet); });
      document.body.append(ov);
      sheets.push(sheet);
      try { window.history.pushState({ skatSheet: sheets.length }, ''); } catch (e) { /* ohne Verlauf */ }
    });
  }
  function removeTopSheet() { const s = sheets.pop(); if (!s) return; s.ov.remove(); s.resolve(s.result); }
  let ignorePop = 0;
  function closeSheet(sheet, result) {
    if (sheets[sheets.length - 1] !== sheet) return;
    sheet.result = result; removeTopSheet();
    if (window.history.state && window.history.state.skatSheet) { ignorePop++; window.history.back(); }
  }
  window.addEventListener('popstate', () => { if (ignorePop > 0) { ignorePop--; return; } removeTopSheet(); });
  async function message(title, text, buttons) {
    const r = await openSheet(title, el_('div', 'msg', text), sheet => {
      const l = [el_('div', 'grow')];
      for (let i = buttons.length - 1; i >= 0; i--) l.push(button(buttons[i], i === 0 ? 'primary' : '', () => closeSheet(sheet, i)));
      return l;
    });
    return r === undefined ? -1 : r;
  }
  function choiceRow(labels, current, onPick) {
    const row = el_('div', 'choices');
    const btns = labels.map((l, i) => button(l, i === current ? 'on' : '', () => { btns.forEach((b, j) => b.classList.toggle('on', j === i)); onPick(i); }));
    row.append(...btns);
    row.pick = i => btns.forEach((b, j) => b.classList.toggle('on', j === i));
    return row;
  }
  function toggleRow(text, on, onChange) {
    const row = el_('div', 'toggle-row'), t = el_('button', 'toggle' + (on ? ' on' : ''));
    t.type = 'button'; t.setAttribute('role', 'switch');
    row.append(t, el_('span', null, text));
    row.addEventListener('click', () => { if (row.classList.contains('off')) return; const v = !t.classList.contains('on'); t.classList.toggle('on', v); onChange(v); });
    row.set = v => t.classList.toggle('on', v);
    row.enable = on => { row.classList.toggle('off', !on); row.style.opacity = on ? '' : '.45'; };
    return row;
  }

  // Spiel ansagen
  async function gameSheet() {
    const d = deal;
    if (d.phase !== 'declare' || d.declarer !== 0 || sheets.length) return;
    const hand = d.c.hand;
    let game = -1, ouvert = false, schneider = false, schwarz = false;
    if (hand) { const c = Skat.chooseHandGame(d.hands[0], d.bid); game = c ? c.game : -1; }
    else { let bs = -Infinity; for (let g = 0; g <= 5; g++) { const s = Skat.strength(d.hands[0], g); if (s > bs) { bs = s; game = g; } } }
    const body = el_('div');
    const valueBox = el_('p', 'valuebox');
    const make = () => Object.assign(Skat.contract(), { game, hand, ouvert: game === 5 && ouvert, schneiderAnn: hand && game < 5 && schneider, schwarzAnn: hand && game < 5 && schwarz });
    let suits, others, tO, tS, tW, okBtn;
    const sync = () => {
      suits.pick(game < 4 ? game : -1); others.pick(game >= 4 ? game - 4 : -1);
      tO.enable(game === 5); tS.enable(hand && game >= 0 && game < 5); tW.enable(hand && game >= 0 && game < 5);
      tO.set(game === 5 && ouvert); tS.set(hand && game < 5 && schneider); tW.set(hand && game < 5 && schwarz);
      if (okBtn) okBtn.disabled = game < 0;
      if (game < 0) { valueBox.textContent = 'Wähle die Spielart.'; return; }
      const c = make(), cards = Skat.declarerCards12(d), v = Skat.baseValue(c, cards);
      let how;
      if (game === 5) how = Skat.gameName(c);
      else { const m = Skat.matadors(cards, game); how = (m > 0 ? 'mit ' : 'ohne ') + Math.abs(m) + ', ' + (v / Skat.BASE[game]) + ' × ' + Skat.BASE[game]; }
      valueBox.textContent = 'Spielwert ' + v + ' (' + how + ')' + (hand && game < 5 ? ' – der Skat zählt am Ende noch mit' : '') + '. ' +
                             (v >= d.bid ? 'Gereizt bis ' + d.bid + ' – das reicht.' : 'Gereizt bis ' + d.bid + ' – überreizt, wenn nicht Schneider/Schwarz dazukommt.');
    };
    suits = choiceRow(['Karo', 'Herz', 'Pik', 'Kreuz'], game < 4 ? game : -1, i => { game = i; sync(); });
    others = choiceRow(['Grand', 'Null'], game >= 4 ? game - 4 : -1, i => { game = 4 + i; sync(); });
    suits.classList.add('four');
    tO = toggleRow('Ouvert (Karten offen) – nur bei Null', false, v => { ouvert = v; sync(); });
    tS = toggleRow('Schneider angesagt – nur bei Hand', false, v => { schneider = v; if (!v) schwarz = false; sync(); });
    tW = toggleRow('Schwarz angesagt – nur bei Hand', false, v => { schwarz = v; if (v) schneider = true; sync(); });
    body.append(el_('h3', null, 'Farbspiel (Trumpf)'), suits, el_('h3', null, 'Oder'), others, el_('h3', null, 'Ansagen'), tO, tS, tW, valueBox);
    const p = openSheet(hand ? 'Handspiel ansagen' : 'Spiel ansagen', body, sheet => {
      okBtn = button('Spiel ansagen', 'primary', () => { if (game >= 0) closeSheet(sheet, true); });
      return [el_('div', 'grow'), okBtn];
    });
    sync();
    const ok = await p;
    if (!ok || deal !== d || d.phase !== 'declare') return;
    const c = make();
    Skat.declare(d, c);
    note = 'Du spielst ' + Skat.gameName(c) + '.';
    banner = 'Du spielst ' + Skat.gameName(c);
    advance();
  }

  async function askNewList() {
    let lv = level;
    const body = el_('div');
    const p = el_('p', 'note', 'Eine neue Spielliste beginnt bei 0 Punkten. Du spielst mit Anna (links) und Ben (rechts); gewonnene Spiele zählen ihren Wert, verlorene den doppelten Wert als Minus.');
    body.append(el_('h3', null, 'Stärke der Mitspieler'), choiceRow(['Leicht', 'Mittel', 'Schwer'], lv - 1, i => { lv = i + 1; }), p);
    const ok = await openSheet('Neue Liste', body, sheet => [el_('div', 'grow'), button('Abbrechen', '', () => closeSheet(sheet)), button('Liste beginnen', 'primary', () => closeSheet(sheet, true))]);
    if (!ok) return;
    cfg.level = level = lv; store('skat.einstellungen', cfg);
    list = []; totals = [0, 0, 0]; dealer = 2;
    flowId++;
    nextDeal();
    note = 'Neue Liste – ' + LEVEL_NAMES[level] + '. ' + note;
    saveGame();
    advance();
  }

  function openList() {
    const body = el_('div');
    if (!list.length) body.append(el_('p', 'note', 'Noch keine Spiele in dieser Liste.'));
    else {
      const t = el_('table', 'listtab'), head = el_('tr');
      ['Spiel', 'Du', 'Anna', 'Ben'].forEach(h => head.append(el_('th', null, h)));
      t.append(head);
      for (const e of list.slice().reverse()) {
        const tr = el_('tr');
        tr.append(el_('td', e.declarer < 0 ? 'dim' : null, e.no + '. ' + (e.declarer < 0 ? 'eingepasst' : e.name + ' (' + NAMES[e.declarer] + ') ' + signed(e.score))));
        e.totals.forEach((v, p) => tr.append(el_('td', e.declarer === p ? 'ch' : 'dim', N(v))));
        t.append(tr);
      }
      body.append(t);
    }
    return openSheet('Spielliste', body, sheet => [el_('div', 'grow'), button('Schließen', 'primary', () => closeSheet(sheet))]);
  }

  function openSettings() {
    const work = Object.assign({}, cfg);
    const body = el_('div', 'settings-grid'), left = el_('div'), right = el_('div');
    const pv = document.createElement('canvas'); pv.className = 'preview';
    const demo = Skat.shuffle(0, () => 0.37);
    demo.said[1] = '20'; demo.said[2] = 'Passe';
    const syncs = [];
    const paintPreview = () => { const w = pv.clientWidth || 300, h = Math.round(w * 0.75); paintTable(sizeCanvas(pv, w, h), w, h, demo, work, { showSkat: false, banner: null, selected: new Set(), playable: new Set(), hint: -1, showLast: false }); };
    function tiles(lst, isBack, key) {
      const w = el_('div', 'tiles');
      const items = lst.map(([name, color], i) => {
        const t = el_('button', 'tile'); t.type = 'button';
        const c = document.createElement('canvas'), ctx = sizeCanvas(c, 72, 60);
        if (isBack) drawCard(ctx, -1, 17, 2, 38, 54, color, true, true); else { ctx.fillStyle = color; ctx.fillRect(0, 0, 72, 60); }
        t.append(c, el_('span', null, name));
        t.addEventListener('click', () => { work[key] = i; sync(); });
        w.append(t);
        return t;
      });
      syncs.push(() => items.forEach((t, i) => t.classList.toggle('on', work[key] === i)));
      return w;
    }
    const lvl = choiceRow(['Leicht', 'Mittel', 'Schwer'], work.level - 1, i => { work.level = i + 1; });
    const tg = (text, key) => { const r = toggleRow(text, work[key], v => { work[key] = v; sync(); }); syncs.push(() => r.set(work[key])); return r; };
    left.append(el_('h3', null, 'Stärke der Mitspieler'), lvl, el_('h3', null, 'Tischfarbe'), tiles(FELTS, false, 'felt'), el_('h3', null, 'Kartenrückseite'), tiles(BACKS, true, 'back'),
                el_('h3', null, 'Anzeige'), tg('Vierfarbiges Blatt (Pik grün, Karo gelb)', 'four'), tg('Stiche der Spieler anzeigen', 'showTricks'), tg('Schnell spielen (kürzere Pausen)', 'fast'));
    right.append(el_('h3', null, 'Vorschau'), pv);
    body.append(left, right);
    function sync() { syncs.forEach(f => f()); lvl.pick(work.level - 1); paintPreview(); }
    const p = openSheet('Einstellungen', body, sheet => [button('Standard', 'link', () => { Object.assign(work, LOOK); sync(); }), el_('div', 'grow'),
                                                          button('Abbrechen', '', () => closeSheet(sheet)), button('Übernehmen', 'primary', () => closeSheet(sheet, true))], true);
    requestAnimationFrame(sync);
    p.then(ok => { if (!ok) return; cfg = Object.assign(cfg, work); level = cfg.level; store('skat.einstellungen', cfg); render(); });
  }

  function openRules() {
    const sections = [
      ['Karten und Augen', '32 Karten, je 10 für jeden Spieler, 2 in den Skat. Augen: Ass 11, Zehn 10, König 4, Dame 3, Bube 2, 9/8/7 nichts – zusammen 120. Die vier Buben sind immer die höchsten Trümpfe (Kreuz, Pik, Herz, Karo).'],
      ['Reizen', 'Mittelhand sagt Vorhand Werte (18, 20, 22, 23, 24, 27, 30 …), Vorhand hält mit „Ja“ oder passt. Dann sagt Hinterhand dem Übriggebliebenen. Wer am höchsten reizt, wird Alleinspieler und spielt gegen die beiden anderen.'],
      ['Skat und Ansage', 'Der Alleinspieler nimmt den Skat auf und legt zwei Karten ab (sie zählen für ihn) – oder spielt Hand. Dann sagt er an: Karo, Herz, Pik, Kreuz (diese Farbe und die Buben sind Trumpf), Grand (nur Buben Trumpf) oder Null.'],
      ['Spielen', 'Vorhand spielt aus. Wer kann, muss bedienen (Buben gehören zum Trumpf, nicht zu ihrer Farbe). Den Stich bekommt der höchste Trumpf, sonst die höchste Karte der ausgespielten Farbe: Ass, 10, König, Dame, 9, 8, 7.'],
      ['Gewinnen', 'Der Alleinspieler gewinnt mit mindestens 61 Augen (mit Schneider ab 90, Schwarz = alle Stiche). Beim Null darf er keinen Stich bekommen (Reihenfolge 7 bis Ass, kein Trumpf). Wert: Grundwert (Karo 9, Herz 10, Pik 11, Kreuz 12, Grand 24) × (Spitzen + 1 + Hand + Schneider + Schwarz …); Null 23, Hand 35, ouvert 46, ouvert Hand 59. Ist der Wert kleiner als gereizt, ist das Spiel überreizt und verloren. Verlorene Spiele zählen doppelt minus.']
    ];
    const body = el_('div', 'rules');
    sections.forEach(([h, t]) => body.append(el_('h3', null, h), el_('p', null, t)));
    return openSheet('Regeln', body, sheet => [el_('div', 'grow'), button('Schließen', 'primary', () => closeSheet(sheet))]);
  }

  function openStats() {
    const pct = (w, t) => t === 0 ? '–' : Math.round(100 * w / t) + ' %';
    const body = el_('div');
    const fill = () => {
      body.innerHTML = '';
      const played = stats.filter(r => r.alleinspieler >= 0), mine = played.filter(r => r.alleinspieler === 0);
      const w = mine.filter(r => r.gewonnen).length, l = mine.length - w;
      body.append(el_('h3', null, 'Deine Spiele als Alleinspieler'));
      const tiles = el_('div', 'stat-tiles');
      [[played.length, 'Spiele gesamt'], [mine.length, 'Eigene Spiele'], [w, 'Gewonnen'], [l, 'Verloren'], [pct(w, mine.length), 'Gewinnquote']].forEach(([v, c]) => {
        const t = el_('div', 'stat-tile'); t.append(el_('b', null, String(v)), el_('span', null, c)); tiles.append(t);
      });
      body.append(tiles);
      const sum = mine.reduce((s, r) => s + r.wertung, 0), best = mine.length ? Math.max(...mine.map(r => r.wertung)) : 0;
      const def = played.filter(r => r.alleinspieler !== 0), defW = def.filter(r => !r.gewonnen).length;
      body.append(el_('p', 'line-text', 'Deine Wertung: ' + signed(sum) + '   ·   Bestes Spiel: ' + signed(best) + '   ·   Als Gegenspieler gewonnen: ' + defW + ' von ' + def.length));
      body.append(el_('h3', null, 'Nach Spielart und Rolle'));
      const legend = el_('div', 'legend');
      legend.innerHTML = '<span><i style="background:#E6E6E6"></i>Gewonnen</span><span><i style="background:#4B4B4B"></i>Verloren</span>';
      body.append(legend);
      const iWon = r => r.alleinspieler === 0 ? r.gewonnen : !r.gewonnen;
      for (const [label, f, gap] of [['Farbspiele', r => r.alleinspieler === 0 && r.spiel < 4], ['Grand', r => r.alleinspieler === 0 && r.spiel === 4], ['Null', r => r.alleinspieler === 0 && r.spiel === 5],
                                     ['Handspiele', r => r.alleinspieler === 0 && r.hand], ['Als Gegenspieler', r => r.alleinspieler > 0, true]]) {
        const sel = played.filter(f), rw = sel.filter(iWon).length, t = sel.length;
        const row = el_('div', 'barrow' + (gap ? ' gap' : '')), bar = el_('div', 'bar');
        if (t > 0) [[rw, '#E6E6E6'], [t - rw, '#4B4B4B']].forEach(([v, c]) => { const i = el_('i'); i.style.width = (100 * v / t) + '%'; i.style.background = c; bar.append(i); });
        row.append(el_('span', null, label), bar, el_('small', null, t === 0 ? 'kein Spiel' : rw + ' G · ' + (t - rw) + ' V   ' + pct(rw, t)));
        body.append(row);
      }
      body.append(el_('h3', null, 'Letzte Spiele'));
      const games = el_('div', 'games');
      if (!played.length) games.append(el_('div', 'empty', 'Noch keine gespielten Spiele.'));
      for (const r of played.slice(-100).reverse()) {
        const g = el_('div', 'game'), dt = new Date(r.datum);
        const when = isNaN(dt) ? '' : dt.toLocaleDateString('de-DE') + ', ' + dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        const who = r.alleinspieler === 0 ? 'Du spielst' : NAMES[r.alleinspieler] + ' spielt';
        g.append(el_('div', 'who', r.name), el_('span', 'pill ' + (iWon(r) ? 'win' : 'loss'), (r.gewonnen ? 'gewonnen ' : 'verloren ') + signed(r.wertung)),
                 el_('div', 'meta', when + '  ·  ' + who + '  ·  Reiz ' + r.reiz + (r.spiel < 5 ? '  ·  ' + r.augen + ' Augen' : '')));
        games.append(g);
      }
      body.append(games);
    };
    fill();
    return openSheet('Statistik', body, sheet => [
      button('Statistik zurücksetzen …', 'link', async () => {
        if (!stats.length) return;
        if (await message('Statistik zurücksetzen', 'Alle gespeicherten Spiele löschen? Das lässt sich nicht rückgängig machen.', ['Zurücksetzen', 'Abbrechen']) !== 0) return;
        stats = []; store('skat.statistik', stats); fill();
      }), el_('div', 'grow'), button('Schließen', 'primary', () => closeSheet(sheet))], true);
  }

  // ---------------------------------------------------------------- Knöpfe und Tasten
  ['aA', 'aB', 'aC'].forEach((id, i) => $(id).addEventListener('click', () => { const a = actions[i]; if (a && !a.disabled) a.run(); }));
  $('aHint').addEventListener('click', showHint);
  $('aLast').addEventListener('click', toggleLast);
  $('aList').addEventListener('click', openList);
  $('bStats').addEventListener('click', openStats);
  $('bRules').addEventListener('click', openRules);
  $('bNew').addEventListener('click', askNewList);
  $('bSettings').addEventListener('click', openSettings);
  const menu = $('menu'), menuBtn = $('menuBtn');
  const showMenu = on => { menu.hidden = !on; menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  menuBtn.addEventListener('click', e => { e.stopPropagation(); showMenu(menu.hidden); });
  menu.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { showMenu(false); $(b.dataset.for).click(); }));
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) showMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) showMenu(false); });
  window.addEventListener('resize', () => showMenu(false));
  document.addEventListener('keydown', e => {
    if (sheets.length) { if (e.key === 'Escape') closeSheet(sheets[sheets.length - 1]); return; }
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (ctrl && k === 'n') { e.preventDefault(); askNewList(); return; }
    if (ctrl || e.altKey) return;
    if (k === ' ' || k === 'enter') { e.preventDefault(); const a = actions[0]; if (a && !a.disabled) a.run(); }
    else if (k === 'h') showHint();
  });

  // ---------------------------------------------------------------- Start
  loadGame();
  nextDeal();
  if (list.length) note = 'Spielliste geladen – ' + list.length + (list.length === 1 ? ' Spiel. ' : ' Spiele. ') + note;
  new ResizeObserver(draw).observe(wrap);
  render();
  advance();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadController = !!navigator.serviceWorker.controller, started = Date.now();
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && Date.now() - started < 15000) location.reload(); });
    navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
  }

  window.skat = {
    state: () => ({ phase: deal.phase, declarer: deal.declarer, bid: deal.bid, game: deal.c.game, turn: deal.turn, trickNo: deal.trickNo, hand: deal.hands[0].map(Skat.code),
                    playable: [...playable].map(Skat.code), actions: actions.map(a => a.text), note, totals, games: list.length, busy }),
    act: i => { const a = actions[i]; if (a && !a.disabled) { a.run(); return true; } return false; },
    click: code => cardClicked(Skat.fromCode(code)),
    declare: (game, hand) => { const d = deal; if (d.phase !== 'declare') return false; Skat.declare(d, Object.assign(Skat.contract(), { game, hand: !!hand })); if (sheets.length) closeSheet(sheets[sheets.length - 1]); advance(); return true; }
  };
})();
