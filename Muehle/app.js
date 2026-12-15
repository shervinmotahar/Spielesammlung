// Mühle – Handy-Oberfläche. Ablauf wie in der Windows-App (F:\Claude\Spielesammlung\Muehle\src\Gui.cs).
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const LEVEL_NAMES = ['', 'Leicht', 'Mittel', 'Schwer'];
  // Brett: [Name, Fläche, Linien]
  const BOARDS = [['Holz', '#E3C08D', '#5A3A1E'], ['Hell', '#F0E4CF', '#6B5A44'], ['Grün', '#9DBF86', '#2E4A22'], ['Blau', '#B9CAD6', '#2F4656'], ['Schiefer', '#8A8A8A', '#2A2A2A']];
  const STONES = [['Klassisch', '#F4F1EA', '#2A2A2A'], ['Rot', '#F4F1EA', '#B23A3A'], ['Holz', '#E8C99A', '#5A3A22'], ['Blau', '#EDEDED', '#2F5A96'], ['Grau', '#D6D6D6', '#555555']];
  const LOOK = { board: 0, stones: 0, showMoves: true, showLast: true, showCoords: true };
  const DEFAULTS = Object.assign({ level: 2, newSide: 1, newTwo: false }, LOOK);
  const UI_FONT = '"Segoe UI", system-ui, Roboto, sans-serif';
  const RULES_TEXT = [
    'Jeder Spieler hat 9 Steine. Weiß beginnt.',
    '1. Setzen: Abwechselnd wird je ein Stein auf einen freien Punkt gesetzt.',
    '2. Ziehen: Sind alle Steine gesetzt, zieht man einen Stein entlang einer Linie auf einen freien Nachbarpunkt.',
    '3. Springen: Wer nur noch 3 Steine hat, darf mit einem Stein auf jeden freien Punkt springen.',
    'Drei eigene Steine in einer Linie sind eine Mühle. Wer eine Mühle schließt, nimmt dem Gegner einen Stein weg – aber keinen aus einer geschlossenen Mühle, außer alle seine Steine stehen in Mühlen. Eine Mühle öffnen und wieder schließen zählt erneut.',
    'Verloren hat, wer nur noch 2 Steine hat oder nicht mehr ziehen kann. Remis: dreimal dieselbe Stellung oder 50 Züge je Seite ohne Mühle.'
  ];

  function load(key, def) { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : def; } catch (e) { return def; } }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* privates Fenster */ } }

  let cfg = Object.assign({}, DEFAULTS, load('muehle.einstellungen', {}));
  if (!(cfg.level >= 1 && cfg.level <= 3)) cfg.level = 2;
  if (!(cfg.board >= 0 && cfg.board < BOARDS.length)) cfg.board = 0;
  if (!(cfg.stones >= 0 && cfg.stones < STONES.length)) cfg.stones = 0;
  let stats = load('muehle.statistik', []);
  if (!Array.isArray(stats)) stats = [];

  // ---------------------------------------------------------------- Spielzustand
  let pos = Muehle.start(), history = [], played = [], redo = [], legal = [];
  let humanSide = 1, thinking = false, hintBusy = false, gameOver = false;
  let resultText = '', note = null, hintText = null, hint = null, selected = -1, pending = null, gameId = 0;
  let gameKey = '', endReason = null, hintsUsed = 0, undosUsed = 0, resignedSide = 0, winnerSide = 0;

  // ---------------------------------------------------------------- Farben und Steine
  function rgb(hex) { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function mix(hex, to, k) { const a = rgb(hex), b = rgb(to); return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')'; }
  const isLight = hex => { const c = rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.55; };

  // Stein als flache Scheibe mit Rillen (wie PieceArt.Draw)
  function drawStone(ctx, pc, x0, y0, w, h, white, black) {
    if (!pc) return;
    const c = pc > 0 ? white : black, light = isLight(c);
    const edge = light ? mix(c, '#000000', 0.35) : mix(c, '#FFFFFF', 0.3);
    const d = Math.min(w, h) * 0.8, x = x0 + (w - d) / 2, y = y0 + (h - d) / 2 - d * 0.03, th = d * 0.08;
    const ell = (ex, ey, ew) => { ctx.beginPath(); ctx.ellipse(ex + ew / 2, ey + ew / 2, ew / 2, ew / 2, 0, 0, Math.PI * 2); };
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.27)'; ell(x + d * 0.02, y + th + d * 0.05, d); ctx.fill();
    ctx.fillStyle = mix(c, '#000000', light ? 0.3 : 0.45); ell(x, y + th, d); ctx.fill();
    ctx.fillStyle = c; ell(x, y, d); ctx.fill();
    ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, d / 40);
    ell(x, y, d); ctx.stroke();
    ell(x + d * 0.18, y + d * 0.18, d * 0.64); ctx.stroke();
    ctx.restore();
  }

  function sizeCanvas(c, w, h) {
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  // ---------------------------------------------------------------- Brett zeichnen
  const rim = (size, look) => size * (look.showCoords ? 0.1 : 0.06);
  function center(i, size, look) {
    const m = rim(size, look), st = (size - 2 * m) / 6;
    return [m + Muehle.COL[i] * st, m + Muehle.ROW[i] * st];
  }
  function cross(ctx, x, y, h, color, lw) {
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - h, y - h); ctx.lineTo(x + h, y + h); ctx.moveTo(x + h, y - h); ctx.lineTo(x - h, y + h); ctx.stroke();
  }
  // st = { pos, legal, last, selected, pending, hint, interact, look }
  function paintBoard(ctx, size, st) {
    const look = st.look, [, fill, line] = BOARDS[look.board], [, white, black] = STONES[look.stones];
    const m = rim(size, look), s = (size - 2 * m) / 6, sd = s * 0.74, c = i => center(i, size, look);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = fill;
    const r = size * 0.03;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0, 0, size, size, r) : ctx.rect(0, 0, size, size); ctx.fill();
    ctx.strokeStyle = line; ctx.lineWidth = Math.max(2, size / 160);
    for (let k = 0; k < 3; k++) ctx.strokeRect(m + k * s, m + k * s, (6 - 2 * k) * s, (6 - 2 * k) * s);
    ctx.beginPath();
    ctx.moveTo(m + 3 * s, m); ctx.lineTo(m + 3 * s, m + 2 * s); ctx.moveTo(m + 3 * s, m + 4 * s); ctx.lineTo(m + 3 * s, m + 6 * s);
    ctx.moveTo(m, m + 3 * s); ctx.lineTo(m + 2 * s, m + 3 * s); ctx.moveTo(m + 4 * s, m + 3 * s); ctx.lineTo(m + 6 * s, m + 3 * s);
    ctx.stroke();
    ctx.fillStyle = line;
    for (let i = 0; i < 24; i++) { const [x, y] = c(i); ctx.beginPath(); ctx.arc(x, y, s * 0.08, 0, Math.PI * 2); ctx.fill(); }
    if (look.showCoords) {
      ctx.font = '600 ' + Math.max(9, s * 0.2) + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < 7; k++) {
        ctx.fillText('abcdefg'[k], m + k * s, size - m * 0.45);
        ctx.fillText(String(7 - k), m * 0.45, m + k * s);
      }
    }
    if (look.showLast && st.last) {
      ctx.fillStyle = 'rgba(255,220,80,.43)';
      for (const t of [st.last.from, st.last.to]) if (t >= 0) { const [x, y] = c(t); ctx.beginPath(); ctx.arc(x, y, sd * 0.59, 0, Math.PI * 2); ctx.fill(); }
      if (st.last.cap >= 0) { const [x, y] = c(st.last.cap); cross(ctx, x, y, s * 0.22, 'rgba(160,60,40,.6)', Math.max(2, s / 12)); }
    }
    if (st.selected >= 0) { const [x, y] = c(st.selected); ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(x, y, sd * 0.63, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 24; i++) {
      let pc = st.pos.pt[i];
      if (st.pending && st.pending.from === i) pc = 0;
      if (st.pending && st.pending.to === i) pc = st.pos.side;
      if (!pc) continue;
      const [x, y] = c(i);
      drawStone(ctx, pc, x - sd / 2, y - sd / 2, sd, sd, white, black);
    }
    if (st.pending) {
      for (const mv of st.legal) if (mv.from === st.pending.from && mv.to === st.pending.to && mv.cap >= 0) {
        const [x, y] = c(mv.cap); cross(ctx, x, y, s * 0.22, 'rgba(220,60,60,.85)', Math.max(2, s / 12));
      }
    } else if (look.showMoves && st.interact && st.selected >= 0) {
      ctx.fillStyle = 'rgba(20,20,20,.47)';
      const done = new Set();
      for (const mv of st.legal) if (mv.from === st.selected && !done.has(mv.to)) {
        done.add(mv.to); const [x, y] = c(mv.to); ctx.beginPath(); ctx.arc(x, y, s * 0.15, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (st.hint) {
      const green = 'rgba(40,160,70,.82)', [tx, ty] = c(st.hint.to);
      ctx.strokeStyle = green; ctx.fillStyle = green; ctx.lineWidth = s * 0.12; ctx.lineCap = 'round';
      if (st.hint.from >= 0) {
        const [fx, fy] = c(st.hint.from), a = Math.atan2(ty - fy, tx - fx), hl = s * 0.32;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(tx - Math.cos(a) * hl * 0.6, ty - Math.sin(a) * hl * 0.6); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(tx, ty);
        ctx.lineTo(tx - Math.cos(a - 0.5) * hl, ty - Math.sin(a - 0.5) * hl); ctx.lineTo(tx - Math.cos(a + 0.5) * hl, ty - Math.sin(a + 0.5) * hl);
        ctx.closePath(); ctx.fill();
      } else { ctx.beginPath(); ctx.arc(tx, ty, sd * 0.55, 0, Math.PI * 2); ctx.stroke(); }
      if (st.hint.cap >= 0) { const [x, y] = c(st.hint.cap); cross(ctx, x, y, s * 0.22, green, Math.max(2, s / 12)); }
    }
  }

  // ---------------------------------------------------------------- Hauptbrett
  const cv = $('board'), wrap = $('boardWrap');
  let boardSize = 0;
  function layoutBoard() {
    const size = Math.max(160, Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight)));
    cv.style.width = cv.style.height = size + 'px';
    boardSize = size;
    draw();
  }
  function draw() {
    const ctx = sizeCanvas(cv, boardSize, boardSize);
    paintBoard(ctx, boardSize, { pos, legal: gameOver ? [] : legal, last: played.length ? played[played.length - 1] : null, selected, pending, hint,
                                 interact: canInteract(), look: cfg });
  }
  function pointAt(e) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, size = r.width;
    const s = (size - 2 * rim(size, cfg)) / 6;
    let best = -1, bd = s * 0.48;
    for (let i = 0; i < 24; i++) { const [cx, cy] = center(i, size, cfg), d = Math.hypot(cx - x, cy - y); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function canInteract() { return !gameOver && !thinking && (humanSide === 0 || pos.side === humanSide); }
  const candidates = (from, to) => legal.filter(m => m.from === from && m.to === to);
  function choose(c) {
    if (!c.length) return;
    if (c.length === 1 || c[0].cap < 0) { selected = -1; pending = null; playMove(c[0]); return; }
    pending = c[0]; selected = -1;
    renderStatus(); draw();
  }
  cv.addEventListener('pointerdown', e => {
    if (!canInteract()) return;
    const i = pointAt(e);
    if (pending) {
      const m = candidates(pending.from, pending.to).find(x => x.cap === i);
      if (m) { pending = null; playMove(m); return; }
      pending = null; selected = -1; renderStatus(); draw(); return;
    }
    if (i < 0) { selected = -1; renderStatus(); draw(); return; }
    if (legal.length && legal[0].from < 0) { choose(candidates(-1, i)); return; }
    if (selected >= 0) { const c = candidates(selected, i); if (c.length) { choose(c); return; } }
    selected = legal.some(m => m.from === i) ? i : -1;
    renderStatus(); draw();
  });

  // ---------------------------------------------------------------- Rechnen im Hintergrund
  let worker = null, workerFailed = false, seq = 0;
  const waiting = new Map();
  function getWorker() {
    if (worker || workerFailed) return worker;
    try {
      worker = new Worker('worker.js');
      worker.onmessage = e => { const f = waiting.get(e.data.id); if (f) { waiting.delete(e.data.id); f(e.data.move); } };
      worker.onerror = () => { workerFailed = true; worker = null; waiting.forEach(f => f(undefined)); waiting.clear(); };
    } catch (e) { workerFailed = true; worker = null; }
    return worker;
  }
  function runSearch(p, depth, time, noise) {
    const seen = history.map(Muehle.key).concat([Muehle.key(pos)]);
    const w = getWorker();
    if (!w) return new Promise(r => setTimeout(() => r(Muehle.findBest(p, depth, time, noise, seen)), 30));
    return new Promise(resolve => {
      const id = ++seq;
      waiting.set(id, m => resolve(m === undefined ? Muehle.findBest(p, depth, time, noise, seen) : m));
      w.postMessage({ id, pos: p, depth, time, noise, seen });
    });
  }
  const delay = ms => new Promise(r => setTimeout(r, ms));

  // ---------------------------------------------------------------- Anzeige
  function afterChange() {
    legal = Muehle.legalMoves(pos);
    checkGameEnd();
    selected = -1; pending = null;
    renderMoves();
    renderSide();
  }
  function renderSide() {
    const b = humanSide === -1 ? -1 : 1;
    renderCard($('pBottom'), b);
    renderCard($('pTop'), -b);
    renderStatus();
    renderButtons();
    draw();
  }
  function phaseText(side) {
    if (Muehle.hand(pos, side) > 0) return 'noch ' + Muehle.hand(pos, side) + ' zu setzen';
    if (Muehle.flying(pos, side)) return 'darf springen';
    return Muehle.onBoard(pos, side) + ' Steine';
  }
  function renderCard(el, side) {
    const color = side === 1 ? 'Weiß' : 'Schwarz';
    let title, sub;
    if (humanSide === 0) { title = color; sub = ''; }
    else if (side === humanSide) { title = 'Du'; sub = color; }
    else { title = 'Computer'; sub = color + ' · ' + LEVEL_NAMES[cfg.level]; }
    let state;
    if (gameOver) state = winnerSide === 0 ? 'Remis' : winnerSide === side ? 'gewinnt' : endReason === 'Aufgabe' ? 'hat aufgegeben' : 'verloren';
    else { state = phaseText(side); if (pos.side === side) state = (thinking && side !== humanSide ? 'denkt nach …' : 'am Zug') + ' · ' + state; }
    sub = sub ? sub + ' · ' + state : state;
    el.innerHTML = '';
    el.classList.toggle('active', !gameOver && pos.side === side);
    const [, white, black] = STONES[cfg.stones];
    const dot = document.createElement('canvas');
    dot.style.width = dot.style.height = '30px';
    drawStone(sizeCanvas(dot, 30, 30), side, 0, 0, 30, 30, white, black);
    const names = el_('div', 'names');
    names.append(el_('div', 'title', title), el_('div', 'sub', sub));
    el.append(dot, names);
    const taken = 9 - Muehle.total(pos, -side);
    if (taken > 0) {
      const c = document.createElement('canvas');
      c.style.width = c.style.height = '22px';
      drawStone(sizeCanvas(c, 22, 22), -side, 0, 0, 22, 22, white, black);
      el.append(c, el_('span', 'adv', '× ' + taken));
    }
  }
  function renderMoves() {
    const list = $('moveList');
    list.innerHTML = '';
    const all = played.map(Muehle.notation).concat(redo.map(Muehle.notation));
    if (!all.length) { list.append(el_('div', 'empty', 'Noch keine Züge. Tippe einen freien Punkt an, um einen Stein zu setzen.')); return; }
    let cur = null;
    for (let i = 0; i < all.length; i += 2) {
      const row = el_('div', 'mrow');
      row.append(el_('span', 'no', (i / 2 + 1) + '.'));
      for (let k = i; k < Math.min(i + 2, all.length); k++) {
        const p = el_('span', 'ply' + (k === played.length - 1 ? ' cur' : '') + (k >= played.length ? ' redo' : ''), all[k]);
        if (k === played.length - 1) cur = p;
        row.append(p);
      }
      list.append(row);
    }
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function renderStatus() {
    let s;
    if (thinking) s = 'Der Computer denkt nach …';
    else if (gameOver) s = resultText;
    else if (pending) s = 'Mühle! Tippe einen gegnerischen Stein an, der geschlagen wird.';
    else if (selected >= 0) s = 'Tippe das Ziel an.';
    else if (hintBusy) s = 'Suche einen guten Zug …';
    else if (hintText) s = hintText;
    else if (note) s = note;
    else {
      s = humanSide === 0 ? (pos.side === 1 ? 'Weiß' : 'Schwarz') + ' ist am Zug' : pos.side === humanSide ? 'Du bist am Zug' : 'Der Computer ist am Zug';
      s += Muehle.placing(pos) ? ' – setze einen Stein.' : Muehle.flying(pos, pos.side) ? ' – mit 3 Steinen darf gesprungen werden.' : ' – ziehe einen Stein.';
    }
    $('status').textContent = s;
    $('info').textContent = humanSide === 0 ? 'Zwei Spieler' : 'Computer: ' + LEVEL_NAMES[cfg.level] + '   ·   Du spielst ' + (humanSide === 1 ? 'Weiß' : 'Schwarz');
  }
  function renderButtons() {
    $('bUndo').disabled = history.length === 0;
    $('bRedo').disabled = redo.length === 0;
    $('bHint').disabled = gameOver || thinking || hintBusy || !(humanSide === 0 || pos.side === humanSide);
    $('bResign').disabled = gameOver || played.length === 0;
  }

  // ---------------------------------------------------------------- Spielablauf
  function resetGame(side) {
    stopEngine();
    pos = Muehle.start();
    history = []; played = []; redo = [];
    humanSide = side; gameOver = false;
    resultText = ''; note = null; clearHint();
    gameKey = String(Date.now());
    hintsUsed = undosUsed = resignedSide = winnerSide = 0; endReason = null;
  }
  function startNewGame(side, announce) {
    resetGame(side);
    if (announce) note = (side === 0 ? 'Neues Spiel – zwei Spieler.' : 'Neues Spiel – du spielst ' + (side === 1 ? 'Weiß.' : 'Schwarz.')) + '  Weiß beginnt.';
    afterChange();
    saveGame();
    maybeComputerMove();
  }
  function stopEngine() { gameId++; thinking = false; }
  function clearHint() { hintText = null; hint = null; }
  function levelParams() { return cfg.level === 1 ? [2, 400, 140] : cfg.level === 3 ? [14, 3500, 0] : [5, 1200, 25]; }
  function maybeComputerMove() { if (!gameOver && humanSide !== 0 && pos.side !== humanSide) computerMove(); }
  async function computerMove() {
    const id = ++gameId;
    thinking = true;
    renderSide();
    const [d, t, n] = levelParams();
    const p = pos;
    const [m] = await Promise.all([runSearch(p, d, t, n), delay(450)]);
    if (id !== gameId) return;
    thinking = false;
    if (m) playMove(m); else renderSide();
  }
  async function showHint() {
    if ($('bHint').disabled) return;
    hintBusy = true; renderSide();
    const p = pos;
    const m = await runSearch(p, 9, 1500, 0);
    hintBusy = false;
    if (p === pos && m && !gameOver) { hintsUsed++; hint = m; hintText = 'Tipp: ' + Muehle.notation(m) + '  (grün markiert)'; }
    renderSide();
  }
  function applyMove(m) { history.push(pos); played.push(m); pos = Muehle.make(pos, m); }
  function playMove(m) {
    if (gameOver) return;
    if (redo.length && Muehle.same(redo[0], m)) redo.shift(); else redo = [];
    applyMove(m);
    note = m.cap >= 0 ? 'Mühle – Stein auf ' + Muehle.name(m.cap) + ' geschlagen.' : null;
    clearHint();
    afterChange();
    saveGame();
    if (gameOver) { recordResult(); setTimeout(showGameEnd, 60); return; }
    maybeComputerMove();
  }
  async function showGameEnd() {
    const r = await message('Partie beendet', resultText, ['Neues Spiel …', 'Statistik', 'Schließen']);
    if (r === 0) askNewGame(); else if (r === 1) openStats();
  }
  async function resign() {
    if (gameOver || !played.length) return;
    const side = humanSide !== 0 ? humanSide : pos.side;
    const q = humanSide !== 0 ? 'Möchtest du die Partie wirklich aufgeben? Sie zählt dann als Niederlage.' : (side === 1 ? 'Weiß' : 'Schwarz') + ' gibt die Partie auf?';
    if (await message('Aufgeben', q, ['Aufgeben', 'Abbrechen']) !== 0) return;
    stopEngine(); clearHint();
    resignedSide = side; note = null;
    afterChange(); saveGame(); recordResult();
    setTimeout(showGameEnd, 60);
  }
  function undo() {
    if (!history.length) return;
    stopEngine(); clearHint();
    undosUsed++; resignedSide = 0;
    do { redo.unshift(played.pop()); pos = history.pop(); } while (humanSide !== 0 && pos.side !== humanSide && history.length);
    note = 'Zug zurückgenommen.';
    afterChange(); saveGame(); maybeComputerMove();
  }
  function redoMove() {
    if (!redo.length) return;
    stopEngine(); clearHint();
    do { applyMove(redo.shift()); } while (humanSide !== 0 && pos.side !== humanSide && redo.length);
    note = null;
    afterChange(); saveGame();
    if (gameOver) recordResult();
    maybeComputerMove();
  }
  function checkGameEnd() {
    gameOver = true; winnerSide = 0;
    const name = pos.side === 1 ? 'Weiß' : 'Schwarz';
    if (resignedSide) {
      winnerSide = -resignedSide; endReason = 'Aufgabe';
      const w = winnerSide === 1 ? 'Weiß' : 'Schwarz';
      resultText = humanSide === 0 ? (resignedSide === 1 ? 'Weiß' : 'Schwarz') + ' gibt auf – ' + w + ' gewinnt.'
        : resignedSide === humanSide ? 'Du hast aufgegeben – der Computer gewinnt.' : 'Der Computer gibt auf – du gewinnst!';
    } else if (Muehle.total(pos, pos.side) < 3 || !legal.length) {
      const few = Muehle.total(pos, pos.side) < 3;
      winnerSide = -pos.side; endReason = few ? 'Zwei Steine' : 'Eingeklemmt';
      resultText = (few ? name + ' hat nur noch 2 Steine' : name + ' kann nicht mehr ziehen') + ' – ' + (winnerSide === 1 ? 'Weiß' : 'Schwarz') + ' gewinnt!' +
                   (humanSide !== 0 && winnerSide === humanSide ? '  Glückwunsch!' : '');
    } else if (pos.quiet >= 100) { endReason = '50 Züge'; resultText = 'Remis – 50 Züge je Seite ohne Mühle.'; }
    else if (history.filter(h => Muehle.key(h) === Muehle.key(pos)).length >= 2) { endReason = 'Wiederholung'; resultText = 'Remis durch dreifache Stellungswiederholung.'; }
    else { gameOver = false; endReason = null; }
  }

  // ---------------------------------------------------------------- Spielstand und Statistik
  function saveGame() {
    store('muehle.spielstand', { modus: humanSide, zuege: played.map(Muehle.notation), vor: redo.map(Muehle.notation),
                                 id: gameKey, aufgegeben: resignedSide, tipps: hintsUsed, zurueckgenommen: undosUsed });
  }
  function loadGame() {
    const d = load('muehle.spielstand', null);
    if (!d || [1, -1, 0].indexOf(d.modus) < 0) return false;
    resetGame(d.modus);
    if (d.id) gameKey = d.id;
    if (d.aufgegeben === 1 || d.aufgegeben === -1) resignedSide = d.aufgegeben;
    hintsUsed = d.tipps || 0; undosUsed = d.zurueckgenommen || 0;
    for (const t of d.zuege || []) { const m = Muehle.parse(pos, t); if (!m) break; applyMove(m); }
    let p = pos;
    for (const t of d.vor || []) { const m = Muehle.parse(p, t); if (!m) break; redo.push(m); p = Muehle.make(p, m); }
    if (played.length) note = 'Spielstand geladen – weiter geht\'s nach ' + played.length + (played.length === 1 ? ' Halbzug.' : ' Halbzügen.');
    afterChange();
    return true;
  }
  function recordResult() {
    if (!gameOver) return;
    const rec = { id: gameKey, datum: new Date().toISOString(), zwei: humanSide === 0, stufe: cfg.level, farbe: humanSide,
                  ergebnis: humanSide === 0 ? winnerSide : winnerSide * humanSide, grund: endReason, zuege: Math.ceil(played.length / 2),
                  tipps: hintsUsed, zurueckgenommen: undosUsed };
    const i = stats.findIndex(r => r.id === gameKey);
    if (i >= 0) stats[i] = rec; else stats.push(rec);
    store('muehle.statistik', stats);
  }

  // ---------------------------------------------------------------- Dialoge
  const sheets = [];
  function el_(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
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
      try { window.history.pushState({ muehleSheet: sheets.length }, ''); } catch (e) { /* ohne Verlauf */ }
    });
  }
  function removeTopSheet() { const s = sheets.pop(); if (!s) return; s.ov.remove(); s.resolve(s.result); }
  let ignorePop = 0;
  function closeSheet(sheet, result) {
    if (sheets[sheets.length - 1] !== sheet) return;
    sheet.result = result;
    removeTopSheet();
    if (window.history.state && window.history.state.muehleSheet) { ignorePop++; window.history.back(); }
  }
  window.addEventListener('popstate', () => { if (ignorePop > 0) { ignorePop--; return; } removeTopSheet(); });
  async function message(title, text, buttons) {
    const r = await openSheet(title, el_('div', 'msg', text), sheet => {
      const list = [el_('div', 'grow')];
      for (let i = buttons.length - 1; i >= 0; i--) list.push(button(buttons[i], i === 0 ? 'primary' : '', () => closeSheet(sheet, i)));
      return list;
    });
    return r === undefined ? -1 : r;
  }
  function choiceRow(labels, current, onPick) {
    const row = el_('div', 'choices');
    const btns = labels.map((l, i) => button(l, i === current ? 'on' : '', () => { btns.forEach((b, j) => b.classList.toggle('on', j === i)); onPick(i); }));
    row.append(...btns);
    row.setEnabled = on => btns.forEach(b => { b.disabled = !on; });
    row.pick = i => btns.forEach((b, j) => b.classList.toggle('on', j === i));
    return row;
  }
  function toggleRow(text, on, onChange) {
    const row = el_('div', 'toggle-row'), t = el_('button', 'toggle' + (on ? ' on' : ''));
    t.type = 'button'; t.setAttribute('role', 'switch');
    row.append(t, el_('span', null, text));
    row.addEventListener('click', () => { const v = !t.classList.contains('on'); t.classList.toggle('on', v); onChange(v); });
    row.set = v => t.classList.toggle('on', v);
    return row;
  }

  function openRules() {
    const body = el_('div');
    for (const t of RULES_TEXT) { const p = el_('p', 'line-text', t); body.append(p); }
    return openSheet('Regeln', body, sheet => [el_('div', 'grow'), button('Schließen', 'primary', () => closeSheet(sheet))]);
  }

  async function askNewGame() {
    let two = cfg.newTwo, side = cfg.newSide, level = cfg.level;
    const body = el_('div');
    const sideRow = choiceRow(['Weiß', 'Schwarz', 'Zufällig'], side === 1 ? 0 : side === -1 ? 1 : 2, i => { side = [1, -1, 2][i]; });
    const levelRow = choiceRow(['Leicht', 'Mittel', 'Schwer'], level - 1, i => { level = i + 1; });
    const desc = el_('p', null, 'Weiß beginnt. Jeder setzt 9 Steine, dann wird gezogen; mit 3 Steinen darf man springen. Wer eine Mühle schließt, schlägt einen gegnerischen Stein.');
    desc.style.cssText = 'color:var(--muted);font-size:14px;line-height:1.45;margin:14px 0 0';
    const sync = () => { sideRow.setEnabled(!two); levelRow.setEnabled(!two); };
    body.append(el_('h3', null, 'Gegner'), choiceRow(['Computer', 'Zwei Spieler'], two ? 1 : 0, i => { two = i === 1; sync(); }),
                el_('h3', null, 'Du spielst'), sideRow, el_('h3', null, 'Stärke des Computers'), levelRow, desc);
    sync();
    const ok = await openSheet('Neues Spiel', body, sheet => [el_('div', 'grow'), button('Abbrechen', '', () => closeSheet(sheet)),
                                                               button('Spiel starten', 'primary', () => closeSheet(sheet, true))]);
    if (!ok) return;
    Object.assign(cfg, { newTwo: two, newSide: side, level });
    store('muehle.einstellungen', cfg);
    startNewGame(two ? 0 : side === 2 ? (Math.random() < 0.5 ? 1 : -1) : side, true);
  }

  function openSettings() {
    const work = Object.assign({}, cfg);
    const body = el_('div', 'settings-grid'), left = el_('div'), right = el_('div');
    const pv = document.createElement('canvas'); pv.className = 'preview';
    let demo = Muehle.start();
    for (const u of ['d6', 'd2', 'f4', 'b4', 'd7', 'a7']) demo = Muehle.make(demo, Muehle.parse(demo, u));
    const demoLegal = Muehle.legalMoves(demo);
    const syncs = [];
    function paintPreview() {
      const w = pv.clientWidth || 300;
      paintBoard(sizeCanvas(pv, w, w), w, { pos: demo, legal: demoLegal, last: { from: -1, to: Muehle.fromName('a7'), cap: -1 },
                                            selected: -1, pending: null, hint: null, interact: false, look: work });
    }
    function tiles(list, key, paint) {
      const w = el_('div', 'tiles');
      const items = list.map((item, i) => {
        const t = el_('button', 'tile'); t.type = 'button';
        const c = document.createElement('canvas');
        paint(sizeCanvas(c, 72, 72), item);
        t.append(c, el_('span', null, item[0]));
        t.addEventListener('click', () => { work[key] = i; sync(); });
        w.append(t);
        return t;
      });
      syncs.push(() => items.forEach((t, i) => t.classList.toggle('on', work[key] === i)));
      return w;
    }
    const miniBoard = (ctx, [, a, b]) => {
      ctx.fillStyle = a; ctx.fillRect(0, 0, 72, 72);
      ctx.strokeStyle = b; ctx.lineWidth = 1.5; const m = 10, s = 52 / 6;
      for (let k = 0; k < 3; k++) ctx.strokeRect(m + k * s, m + k * s, (6 - 2 * k) * s, (6 - 2 * k) * s);
      ctx.beginPath(); ctx.moveTo(36, m); ctx.lineTo(36, m + 2 * s); ctx.moveTo(36, m + 4 * s); ctx.lineTo(36, 62);
      ctx.moveTo(m, 36); ctx.lineTo(m + 2 * s, 36); ctx.moveTo(m + 4 * s, 36); ctx.lineTo(62, 36); ctx.stroke();
    };
    const lvl = choiceRow(['Leicht', 'Mittel', 'Schwer'], work.level - 1, i => { work.level = i + 1; });
    const tg = (text, key) => { const r = toggleRow(text, work[key], v => { work[key] = v; sync(); }); syncs.push(() => r.set(work[key])); return r; };
    left.append(el_('h3', null, 'Stärke des Computers'), lvl,
      el_('h3', null, 'Farbe des Bretts'), tiles(BOARDS, 'board', miniBoard),
      el_('h3', null, 'Farbe der Steine'), tiles(STONES, 'stones', (ctx, [, a, b]) => { ctx.fillStyle = BOARDS[0][1]; ctx.fillRect(0, 0, 72, 72); drawStone(ctx, 1, 0, 0, 44, 44, a, b); drawStone(ctx, -1, 28, 28, 44, 44, a, b); }),
      el_('h3', null, 'Anzeige'), tg('Mögliche Züge anzeigen', 'showMoves'), tg('Letzten Zug markieren', 'showLast'), tg('Koordinaten (a–g, 1–7) anzeigen', 'showCoords'));
    right.append(el_('h3', null, 'Vorschau'), pv);
    body.append(left, right);
    function sync() { syncs.forEach(f => f()); lvl.pick(work.level - 1); paintPreview(); }
    const p = openSheet('Einstellungen', body, sheet => [button('Standard', 'link', () => { Object.assign(work, LOOK); sync(); }), el_('div', 'grow'),
                                                          button('Abbrechen', '', () => closeSheet(sheet)), button('Übernehmen', 'primary', () => closeSheet(sheet, true))], true);
    requestAnimationFrame(sync);
    p.then(ok => { if (!ok) return; cfg = Object.assign(cfg, work); store('muehle.einstellungen', cfg); renderSide(); });
  }

  function percent(w, d, total) { return total === 0 ? '–' : Math.round(100 * (w + d * 0.5) / total) + ' %'; }
  function openStats() {
    const body = el_('div');
    const fill = () => {
      body.innerHTML = '';
      const comp = stats.filter(r => !r.zwei);
      const count = f => { let w = 0, d = 0, l = 0; for (const r of comp) if (f(r)) { if (r.ergebnis > 0) w++; else if (r.ergebnis < 0) l++; else d++; } return [w, d, l]; };
      const [w, d, l] = count(() => true), total = w + d + l;
      body.append(el_('h3', null, 'Gegen den Computer'));
      const tiles = el_('div', 'stat-tiles');
      [[total, 'Partien'], [w, 'Siege'], [d, 'Remis'], [l, 'Niederlagen'], [percent(w, d, total), 'Punktequote']].forEach(([v, c]) => {
        const t = el_('div', 'stat-tile'); t.append(el_('b', null, String(v)), el_('span', null, c)); tiles.append(t);
      });
      body.append(tiles, el_('h3', null, 'Nach Stärke und Farbe'));
      const legend = el_('div', 'legend');
      legend.innerHTML = '<span><i style="background:#E6E6E6"></i>Siege</span><span><i style="background:#8A8A8A"></i>Remis</span><span><i style="background:#4B4B4B"></i>Niederlagen</span>';
      body.append(legend);
      for (const [label, f, gap] of [['Leicht', r => r.stufe === 1], ['Mittel', r => r.stufe === 2], ['Schwer', r => r.stufe === 3],
                                     ['Mit Weiß', r => r.farbe === 1, true], ['Mit Schwarz', r => r.farbe === -1]]) {
        const [rw, rd, rl] = count(f), t = rw + rd + rl;
        const row = el_('div', 'barrow' + (gap ? ' gap' : '')), bar = el_('div', 'bar');
        if (t > 0) [[rw, '#E6E6E6'], [rd, '#8A8A8A'], [rl, '#4B4B4B']].forEach(([v, c]) => { const i = el_('i'); i.style.width = (100 * v / t) + '%'; i.style.background = c; bar.append(i); });
        row.append(el_('span', null, label), bar, el_('small', null, t === 0 ? 'keine Partie' : rw + ' S · ' + rd + ' R · ' + rl + ' N   ' + percent(rw, rd, t)));
        body.append(row);
      }
      let run = 0, best = 0;
      for (const r of comp) { run = r.ergebnis > 0 ? run + 1 : 0; best = Math.max(best, run); }
      body.append(el_('p', 'line-text', 'Aktuelle Siegesserie: ' + run + '   ·   Längste Siegesserie: ' + best));
      const two = stats.filter(r => r.zwei);
      body.append(el_('h3', null, 'Zwei Spieler'), el_('p', 'line-text', two.length === 0 ? 'Noch keine Partie zu zweit beendet.'
        : two.length + (two.length === 1 ? ' Partie' : ' Partien') + ' – Weiß gewinnt ' + two.filter(r => r.ergebnis > 0).length +
          ', Schwarz gewinnt ' + two.filter(r => r.ergebnis < 0).length + ', Remis ' + two.filter(r => r.ergebnis === 0).length));
      body.append(el_('h3', null, 'Letzte Partien'));
      const games = el_('div', 'games');
      if (!stats.length) games.append(el_('div', 'empty', 'Noch keine beendeten Partien. Gezählt wird jede Partie, die mit Sieg, Remis oder Aufgabe endet.'));
      for (const r of stats.slice().reverse()) {
        const g = el_('div', 'game'), dt = new Date(r.datum);
        const when = isNaN(dt) ? '' : dt.toLocaleDateString('de-DE') + ', ' + dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        g.append(el_('div', 'who', r.zwei ? 'Zwei Spieler' : 'Computer · ' + LEVEL_NAMES[r.stufe] + (r.farbe === 1 ? ' · mit Weiß' : ' · mit Schwarz')));
        let res, cls;
        if (r.zwei) { res = r.ergebnis > 0 ? 'Weiß gewinnt' : r.ergebnis < 0 ? 'Schwarz gewinnt' : 'Remis'; cls = 'draw'; }
        else if (r.ergebnis > 0) { res = 'Sieg'; cls = 'win'; } else if (r.ergebnis < 0) { res = 'Niederlage'; cls = 'loss'; } else { res = 'Remis'; cls = 'draw'; }
        g.append(el_('span', 'pill ' + cls, res), el_('div', 'meta', when + '  ·  ' + r.grund + '  ·  ' + r.zuege + (r.zuege === 1 ? ' Zug' : ' Züge')));
        games.append(g);
      }
      body.append(games);
    };
    fill();
    return openSheet('Statistik', body, sheet => [
      button('Statistik zurücksetzen …', 'link', async () => {
        if (!stats.length) return;
        if (await message('Statistik zurücksetzen', 'Alle ' + stats.length + ' gespeicherten Partien aus der Statistik löschen? Das lässt sich nicht rückgängig machen.', ['Zurücksetzen', 'Abbrechen']) !== 0) return;
        stats = []; store('muehle.statistik', stats); fill();
      }), el_('div', 'grow'), button('Schließen', 'primary', () => closeSheet(sheet))], true);
  }

  // ---------------------------------------------------------------- Knöpfe und Tasten
  $('bUndo').addEventListener('click', undo);
  $('bRedo').addEventListener('click', redoMove);
  $('bHint').addEventListener('click', showHint);
  $('bRules').addEventListener('click', openRules);
  $('bResign').addEventListener('click', resign);
  $('bStats').addEventListener('click', openStats);
  $('bNew').addEventListener('click', askNewGame);
  $('bSettings').addEventListener('click', openSettings);
  document.addEventListener('keydown', e => {
    if (sheets.length) { if (e.key === 'Escape') closeSheet(sheets[sheets.length - 1]); return; }
    const ctrl = e.ctrlKey || e.metaKey;
    if ((ctrl && e.key === 'z') || e.key === 'ArrowLeft') { e.preventDefault(); undo(); }
    else if ((ctrl && e.key === 'y') || e.key === 'ArrowRight') { e.preventDefault(); redoMove(); }
    else if (ctrl && e.key === 'n') { e.preventDefault(); askNewGame(); }
    else if (ctrl && e.key === 'h') { e.preventDefault(); showHint(); }
    else if (e.key === 'Escape' && (pending || selected >= 0)) { pending = null; selected = -1; renderStatus(); draw(); }
  });

  // ---------------------------------------------------------------- Start
  if (!loadGame()) startNewGame(1, false);
  new ResizeObserver(layoutBoard).observe(wrap);
  layoutBoard();
  maybeComputerMove();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  window.muehle = { state: () => ({ moves: played.map(Muehle.notation), legal: legal.map(Muehle.notation), gameOver, resultText, humanSide, thinking, pending: !!pending, stats: stats.length }),
                    play: t => { const m = Muehle.parse(pos, t); if (m) playMove(m); return !!m; } };
})();

// ---------------------------------------------------------------- Menü oben rechts (Handy hochkant)
// Die Einträge werden aus den vorhandenen Knöpfen gebaut (gleiches Symbol, gleicher Text, gleiche Aktion);
// beim Öffnen wird übernommen, ob ein Knopf gerade gesperrt ist. Reihenfolge und Auswahl: data-items im Kopf.
(() => {
  const menu = document.getElementById('menu'), btn = document.getElementById('menuBtn');
  if (!menu || !btn) return;
  const RULES_ICON = '<svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M9 8h6M9 12h6"/></svg>';
  const items = [];
  const show = on => {
    if (on) items.forEach(([b, src]) => { b.disabled = src.disabled; });
    menu.hidden = !on; btn.setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  menu.dataset.items.split(',').forEach(id => {
    if (id === '|') { const s = document.createElement('div'); s.className = 'sep'; menu.appendChild(s); return; }
    const src = document.getElementById(id);
    if (!src) return;
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    const svg = src.querySelector('svg');
    b.innerHTML = svg ? svg.outerHTML : RULES_ICON;
    b.appendChild(document.createTextNode(src.textContent.trim()));
    b.addEventListener('click', () => { show(false); src.click(); });
    menu.appendChild(b); items.push([b, src]);
  });
  btn.addEventListener('click', e => { e.stopPropagation(); show(menu.hidden); });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) show(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) show(false); });
  window.addEventListener('resize', () => show(false));
})();
