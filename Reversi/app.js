// Reversi – Handy-Oberfläche. Ablauf wie in der Windows-App (F:\Claude\Spielesammlung\Reversi\src\Gui.cs).
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const LEVEL_NAMES = ['', 'Leicht', 'Mittel', 'Schwer'];
  // Brett: [Name, Fläche, Linien]
  const BOARDS = [['Grün', '#2E7D4F', '#123A22'], ['Dunkelgrün', '#1F5A3A', '#0B2416'], ['Holz', '#C79A5E', '#5A3A1E'], ['Blau', '#3F6E8C', '#1A3344'], ['Grau', '#6B6B6B', '#2A2A2A']];
  const STONES = [['Klassisch', '#F4F1EA', '#2A2A2A'], ['Rot', '#F4F1EA', '#B23A3A'], ['Holz', '#E8C99A', '#5A3A22'], ['Blau', '#EDEDED', '#2F5A96'], ['Grau', '#D6D6D6', '#555555']];
  const LOOK = { board: 0, stones: 0, showMoves: true, showLast: true, showCoords: true };
  const DEFAULTS = Object.assign({ level: 2, newSide: -1, newTwo: false }, LOOK);
  const UI_FONT = '"Segoe UI", system-ui, Roboto, sans-serif';
  const RULES_TEXT = [
    'Gespielt wird auf 8 × 8 Feldern. Schwarz beginnt, zu Beginn stehen je zwei Steine über Kreuz in der Mitte.',
    'Wer am Zug ist, setzt einen Stein so, dass er zusammen mit einem eigenen Stein eine Reihe gegnerischer Steine einschließt – waagrecht, senkrecht oder schräg. Alle eingeschlossenen Steine werden umgedreht und gehören dann ihm. Es dürfen mehrere Reihen auf einmal sein.',
    'Wer keinen solchen Zug hat, muss passen. Können beide nicht mehr setzen, ist das Spiel aus: Wer mehr Steine hat, gewinnt; bei Gleichstand ist es unentschieden.'
  ];

  function load(key, def) { try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : def; } catch (e) { return def; } }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* privates Fenster */ } }

  let cfg = Object.assign({}, DEFAULTS, load('reversi.einstellungen', {}));
  if (!(cfg.level >= 1 && cfg.level <= 3)) cfg.level = 2;
  if (!(cfg.board >= 0 && cfg.board < BOARDS.length)) cfg.board = 0;
  if (!(cfg.stones >= 0 && cfg.stones < STONES.length)) cfg.stones = 0;
  let stats = load('reversi.statistik', []);
  if (!Array.isArray(stats)) stats = [];

  // ---------------------------------------------------------------- Spielzustand
  let pos = Reversi.start(), history = [], played = [], redo = [], legal = [];
  let humanSide = -1, thinking = false, hintBusy = false, gameOver = false;
  let resultText = '', note = null, hintText = null, hint = null, gameId = 0;
  let gameKey = '', endReason = null, hintsUsed = 0, undosUsed = 0, resignedSide = 0, winnerSide = 0;

  // ---------------------------------------------------------------- Farben und Steine
  function rgb(hex) { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
  function mix(hex, to, k) { const a = rgb(hex), b = rgb(to); return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',') + ')'; }
  const isLight = hex => { const c = rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.55; };

  // Stein als flache Scheibe (wie PieceArt.Draw)
  function drawStone(ctx, pc, x0, y0, w, h, white, black) {
    if (!pc) return;
    const c = pc > 0 ? white : black, light = isLight(c);
    const edge = light ? mix(c, '#000000', 0.35) : mix(c, '#FFFFFF', 0.3);
    const d = Math.min(w, h) * 0.84, x = x0 + (w - d) / 2, y = y0 + (h - d) / 2 - d * 0.03, th = d * 0.08;
    const ell = (ex, ey, ew) => { ctx.beginPath(); ctx.ellipse(ex + ew / 2, ey + ew / 2, ew / 2, ew / 2, 0, 0, Math.PI * 2); };
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.27)'; ell(x + d * 0.02, y + th + d * 0.05, d); ctx.fill();
    ctx.fillStyle = mix(c, '#000000', light ? 0.3 : 0.45); ell(x, y + th, d); ctx.fill();
    ctx.fillStyle = c; ell(x, y, d); ctx.fill();
    ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, d / 40);
    ell(x, y, d); ctx.stroke();
    ell(x + d * 0.22, y + d * 0.22, d * 0.56); ctx.stroke();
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
  const rim = (size, look) => size * (look.showCoords ? 0.06 : 0.025);
  // st = { pos, legal, last, flips, hint, interact, look }
  function paintBoard(ctx, size, st) {
    const look = st.look, [, fill, line] = BOARDS[look.board], [, white, black] = STONES[look.stones];
    const m = rim(size, look), s = (size - 2 * m) / 8;
    const rc = i => [m + (i & 7) * s, m + (i >> 3) * s];
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = mix(fill, '#000000', 0.35);
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0, 0, size, size, size * 0.02) : ctx.rect(0, 0, size, size); ctx.fill();
    ctx.fillStyle = fill; ctx.fillRect(m, m, 8 * s, 8 * s);
    if (look.showLast && st.last && st.last.sq >= 0) { const [x, y] = rc(st.last.sq); ctx.fillStyle = 'rgba(255,220,80,.27)'; ctx.fillRect(x, y, s, s); }
    ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, size / 400);
    ctx.beginPath();
    for (let k = 0; k <= 8; k++) { ctx.moveTo(m + k * s, m); ctx.lineTo(m + k * s, m + 8 * s); ctx.moveTo(m, m + k * s); ctx.lineTo(m + 8 * s, m + k * s); }
    ctx.stroke();
    ctx.fillStyle = line;
    for (const k of [2, 6]) for (const l of [2, 6]) { ctx.beginPath(); ctx.arc(m + k * s, m + l * s, s * 0.05, 0, Math.PI * 2); ctx.fill(); }
    if (look.showCoords) {
      ctx.fillStyle = '#9E9E9E'; ctx.font = '600 ' + Math.max(9, m * 0.42) + 'px ' + UI_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let k = 0; k < 8; k++) { ctx.fillText('abcdefgh'[k], m + k * s + s / 2, m / 2); ctx.fillText(String(8 - k), m / 2, m + k * s + s / 2); }
    }
    for (let i = 0; i < 64; i++) if (st.pos.b[i]) { const [x, y] = rc(i); drawStone(ctx, st.pos.b[i], x, y, s, s, white, black); }
    if (look.showLast && st.last && st.last.sq >= 0) {
      const [x, y] = rc(st.last.sq);
      ctx.fillStyle = 'rgba(230,60,60,.9)'; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2 - s * 0.02, s * 0.08, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(230,60,60,.6)'; ctx.lineWidth = Math.max(1.5, s / 30);
      for (const f of st.flips || []) { const [fx, fy] = rc(f); ctx.beginPath(); ctx.arc(fx + s / 2, fy + s / 2 - s * 0.02, s * 0.07, 0, Math.PI * 2); ctx.stroke(); }
    }
    if (look.showMoves && st.interact) {
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      for (const mv of st.legal) if (mv.sq >= 0) { const [x, y] = rc(mv.sq); ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.11, 0, Math.PI * 2); ctx.fill(); }
    }
    if (st.hint && st.hint.sq >= 0) {
      const [x, y] = rc(st.hint.sq);
      ctx.strokeStyle = 'rgba(40,200,90,.86)'; ctx.lineWidth = s * 0.09;
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.33, 0, Math.PI * 2); ctx.stroke();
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
  function lastFlips() { return played.length ? Reversi.flippedBy(history[history.length - 1], played[played.length - 1]) : []; }
  function draw() {
    const ctx = sizeCanvas(cv, boardSize, boardSize);
    paintBoard(ctx, boardSize, { pos, legal: gameOver ? [] : legal, last: played.length ? played[played.length - 1] : null, flips: lastFlips(), hint,
                                 interact: canInteract(), look: cfg });
  }
  function squareAt(e) {
    const r = cv.getBoundingClientRect(), m = rim(r.width, cfg), s = (r.width - 2 * m) / 8;
    const c = Math.floor((e.clientX - r.left - m) / s), row = Math.floor((e.clientY - r.top - m) / s);
    return c < 0 || c > 7 || row < 0 || row > 7 ? -1 : row * 8 + c;
  }
  function canInteract() { return !gameOver && !thinking && (humanSide === 0 || pos.side === humanSide); }
  cv.addEventListener('pointerdown', e => {
    if (!canInteract()) return;
    const i = squareAt(e), m = legal.find(x => x.sq === i && i >= 0);
    if (m) playMove(m);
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
  function runSearch(p, depth, time, noise, exact) {
    const w = getWorker();
    if (!w) return new Promise(r => setTimeout(() => r(Reversi.findBest(p, depth, time, noise, exact)), 30));
    return new Promise(resolve => {
      const id = ++seq;
      waiting.set(id, m => resolve(m === undefined ? Reversi.findBest(p, depth, time, noise, exact) : m));
      w.postMessage({ id, pos: p, depth, time, noise, exact });
    });
  }
  const delay = ms => new Promise(r => setTimeout(r, ms));

  // ---------------------------------------------------------------- Anzeige
  const onlyPass = () => legal.length === 1 && legal[0].sq < 0;
  function afterChange() {
    legal = Reversi.legalMoves(pos);
    checkGameEnd();
    renderMoves();
    renderSide();
  }
  const bottomSide = () => humanSide !== 0 ? humanSide : -1;
  function renderSide() {
    renderCard($('pBottom'), bottomSide());
    renderCard($('pTop'), -bottomSide());
    renderStatus();
    renderButtons();
    draw();
  }
  function renderCard(el, side) {
    const color = side === 1 ? 'Weiß' : 'Schwarz';
    let title, sub;
    if (humanSide === 0) { title = color; sub = ''; }
    else if (side === humanSide) { title = 'Du'; sub = color; }
    else { title = 'Computer'; sub = color + ' · ' + LEVEL_NAMES[cfg.level]; }
    let state = null;
    if (gameOver) state = winnerSide === 0 ? 'unentschieden' : winnerSide === side ? 'gewinnt' : endReason === 'Aufgabe' ? 'hat aufgegeben' : 'verloren';
    else if (pos.side === side) state = thinking && side !== humanSide ? 'denkt nach …' : onlyPass() ? 'muss passen' : 'am Zug';
    if (state) sub = sub ? sub + ' · ' + state : state;
    el.innerHTML = '';
    el.classList.toggle('active', !gameOver && pos.side === side);
    const [, white, black] = STONES[cfg.stones];
    const dot = document.createElement('canvas');
    dot.style.width = dot.style.height = '30px';
    drawStone(sizeCanvas(dot, 30, 30), side, 0, 0, 30, 30, white, black);
    const names = el_('div', 'names');
    names.append(el_('div', 'title', title), el_('div', 'sub', sub));
    const n = el_('span', 'adv', String(Reversi.count(pos, side)));
    n.style.cssText = 'font-size:20px;font-weight:600;color:var(--text)';
    el.append(dot, names, n);
  }
  const plyText = m => m.sq < 0 ? 'passt' : Reversi.notation(m);
  function renderMoves() {
    const list = $('moveList');
    list.innerHTML = '';
    const all = played.map(plyText).concat(redo.map(plyText));
    if (!all.length) { list.append(el_('div', 'empty', 'Noch keine Züge. Tippe ein markiertes Feld an, um einen Stein zu setzen.')); return; }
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
    else if (hintBusy) s = 'Suche einen guten Zug …';
    else if (hintText) s = hintText;
    else if (note) s = note;
    else {
      s = humanSide === 0 ? (pos.side === 1 ? 'Weiß' : 'Schwarz') + ' ist am Zug' : pos.side === humanSide ? 'Du bist am Zug' : 'Der Computer ist am Zug';
      s += onlyPass() ? ' – kein Zug möglich, es wird gepasst.' : ' – setze einen Stein auf ein markiertes Feld.';
    }
    $('status').textContent = s;
    $('info').textContent = humanSide === 0 ? 'Zwei Spieler' : 'Computer: ' + LEVEL_NAMES[cfg.level] + '   ·   Du spielst ' + (humanSide === 1 ? 'Weiß' : 'Schwarz');
  }
  function renderButtons() {
    $('bUndo').disabled = history.length === 0;
    $('bRedo').disabled = redo.length === 0;
    $('bHint').disabled = gameOver || thinking || hintBusy || !(humanSide === 0 || pos.side === humanSide) || onlyPass();
    $('bResign').disabled = gameOver || played.length === 0;
  }

  // ---------------------------------------------------------------- Spielablauf
  function resetGame(side) {
    stopEngine();
    pos = Reversi.start();
    history = []; played = []; redo = [];
    humanSide = side; gameOver = false;
    resultText = ''; note = null; clearHint();
    gameKey = String(Date.now());
    hintsUsed = undosUsed = resignedSide = winnerSide = 0; endReason = null;
  }
  function startNewGame(side, announce) {
    resetGame(side);
    if (announce) note = (side === 0 ? 'Neues Spiel – zwei Spieler.' : 'Neues Spiel – du spielst ' + (side === 1 ? 'Weiß.' : 'Schwarz.')) + '  Schwarz beginnt.';
    afterChange();
    saveGame();
    nextTurn();
  }
  function stopEngine() { gameId++; thinking = false; }
  function clearHint() { hintText = null; hint = null; }
  function levelParams() { return cfg.level === 1 ? [1, 300, 60, 0] : cfg.level === 3 ? [10, 3000, 0, 14] : [4, 1000, 0, 10]; }
  // Computer am Zug → rechnen; muss der Mensch passen → nach kurzer Pause automatisch passen
  function nextTurn() {
    if (gameOver) return;
    if (humanSide !== 0 && pos.side !== humanSide) { computerMove(); return; }
    if (onlyPass()) autoPass();
  }
  async function autoPass() {
    const id = ++gameId;
    await delay(1100);
    if (id !== gameId || gameOver || !onlyPass()) return;
    const who = humanSide === 0 ? (pos.side === 1 ? 'Weiß' : 'Schwarz') + ' hat' : 'Du hast';
    playMove(legal[0]);
    if (!gameOver) { note = who + ' keinen Zug und musste passen.'; renderStatus(); }
  }
  async function computerMove() {
    const id = ++gameId;
    thinking = true;
    renderSide();
    const [d, t, n, x] = levelParams();
    const p = pos;
    const [m] = await Promise.all([runSearch(p, d, t, n, x), delay(450)]);
    if (id !== gameId) return;
    thinking = false;
    if (!m) { renderSide(); return; }
    playMove(m);
    if (m.sq < 0 && !gameOver) { note = 'Der Computer hat keinen Zug und muss passen – du bist wieder dran.'; renderStatus(); }
  }
  async function showHint() {
    if ($('bHint').disabled) return;
    hintBusy = true; renderSide();
    const p = pos;
    const m = await runSearch(p, 6, 1500, 0, 12);
    hintBusy = false;
    if (p === pos && m && !gameOver) { hintsUsed++; hint = m; hintText = 'Tipp: ' + Reversi.notation(m) + '  (grüner Ring)'; }
    renderSide();
  }
  function applyMove(m) { history.push(pos); played.push(m); pos = Reversi.make(pos, m); }
  function playMove(m) {
    if (gameOver) return;
    if (redo.length && Reversi.same(redo[0], m)) redo.shift(); else redo = [];
    applyMove(m);
    note = null; clearHint();
    afterChange();
    saveGame();
    if (gameOver) { recordResult(); setTimeout(showGameEnd, 60); return; }
    nextTurn();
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
  const passOnly = p => { const l = Reversi.legalMoves(p); return l.length === 1 && l[0].sq < 0; };
  function undo() {
    if (!history.length) return;
    stopEngine(); clearHint();
    undosUsed++; resignedSide = 0;
    do { redo.unshift(played.pop()); pos = history.pop(); } while (history.length && humanSide !== 0 && (pos.side !== humanSide || passOnly(pos)));
    note = 'Zug zurückgenommen.';
    afterChange(); saveGame(); nextTurn();
  }
  function redoMove() {
    if (!redo.length) return;
    stopEngine(); clearHint();
    do { applyMove(redo.shift()); } while (humanSide !== 0 && pos.side !== humanSide && redo.length);
    note = null;
    afterChange(); saveGame();
    if (gameOver) recordResult();
    nextTurn();
  }
  function checkGameEnd() {
    gameOver = true; winnerSide = 0;
    const w = Reversi.count(pos, 1), b = Reversi.count(pos, -1), score = 'Schwarz ' + b + ' : ' + w + ' Weiß';
    if (resignedSide) {
      winnerSide = -resignedSide; endReason = 'Aufgabe';
      const wn = winnerSide === 1 ? 'Weiß' : 'Schwarz';
      resultText = humanSide === 0 ? (resignedSide === 1 ? 'Weiß' : 'Schwarz') + ' gibt auf – ' + wn + ' gewinnt.'
        : resignedSide === humanSide ? 'Du hast aufgegeben – der Computer gewinnt.' : 'Der Computer gibt auf – du gewinnst!';
    } else if (!legal.length) {
      winnerSide = Math.sign(w - b); endReason = score;
      if (winnerSide === 0) resultText = 'Unentschieden – ' + score + '.';
      else if (humanSide === 0) resultText = (winnerSide === 1 ? 'Weiß' : 'Schwarz') + ' gewinnt mit ' + score + '.';
      else resultText = (winnerSide === humanSide ? 'Du gewinnst mit ' : 'Der Computer gewinnt mit ') + score + '.' + (winnerSide === humanSide ? '  Glückwunsch!' : '');
    } else { gameOver = false; endReason = null; }
  }

  // ---------------------------------------------------------------- Spielstand und Statistik
  function saveGame() {
    store('reversi.spielstand', { modus: humanSide, zuege: played.map(Reversi.notation), vor: redo.map(Reversi.notation),
                                  id: gameKey, aufgegeben: resignedSide, tipps: hintsUsed, zurueckgenommen: undosUsed });
  }
  function loadGame() {
    const d = load('reversi.spielstand', null);
    if (!d || [1, -1, 0].indexOf(d.modus) < 0) return false;
    resetGame(d.modus);
    if (d.id) gameKey = d.id;
    if (d.aufgegeben === 1 || d.aufgegeben === -1) resignedSide = d.aufgegeben;
    hintsUsed = d.tipps || 0; undosUsed = d.zurueckgenommen || 0;
    for (const t of d.zuege || []) { const m = Reversi.parse(pos, t); if (!m) break; applyMove(m); }
    let p = pos;
    for (const t of d.vor || []) { const m = Reversi.parse(p, t); if (!m) break; redo.push(m); p = Reversi.make(p, m); }
    if (played.length) note = 'Spielstand geladen – weiter geht\'s nach ' + played.length + (played.length === 1 ? ' Zug.' : ' Zügen.');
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
    store('reversi.statistik', stats);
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
      try { window.history.pushState({ reversiSheet: sheets.length }, ''); } catch (e) { /* ohne Verlauf */ }
    });
  }
  function removeTopSheet() { const s = sheets.pop(); if (!s) return; s.ov.remove(); s.resolve(s.result); }
  let ignorePop = 0;
  function closeSheet(sheet, result) {
    if (sheets[sheets.length - 1] !== sheet) return;
    sheet.result = result;
    removeTopSheet();
    if (window.history.state && window.history.state.reversiSheet) { ignorePop++; window.history.back(); }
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
    const sideRow = choiceRow(['Schwarz', 'Weiß', 'Zufällig'], side === -1 ? 0 : side === 1 ? 1 : 2, i => { side = [-1, 1, 2][i]; });
    const levelRow = choiceRow(['Leicht', 'Mittel', 'Schwer'], level - 1, i => { level = i + 1; });
    const desc = el_('p', null, 'Schwarz beginnt. Ein Stein muss gegnerische Steine in einer Linie einschließen; diese werden umgedreht. Wer am Ende mehr Steine hat, gewinnt.');
    desc.style.cssText = 'color:var(--muted);font-size:14px;line-height:1.45;margin:14px 0 0';
    const sync = () => { sideRow.setEnabled(!two); levelRow.setEnabled(!two); };
    body.append(el_('h3', null, 'Gegner'), choiceRow(['Computer', 'Zwei Spieler'], two ? 1 : 0, i => { two = i === 1; sync(); }),
                el_('h3', null, 'Du spielst'), sideRow, el_('h3', null, 'Stärke des Computers'), levelRow, desc);
    sync();
    const ok = await openSheet('Neues Spiel', body, sheet => [el_('div', 'grow'), button('Abbrechen', '', () => closeSheet(sheet)),
                                                               button('Spiel starten', 'primary', () => closeSheet(sheet, true))]);
    if (!ok) return;
    Object.assign(cfg, { newTwo: two, newSide: side, level });
    store('reversi.einstellungen', cfg);
    startNewGame(two ? 0 : side === 2 ? (Math.random() < 0.5 ? 1 : -1) : side, true);
  }

  function openSettings() {
    const work = Object.assign({}, cfg);
    const body = el_('div', 'settings-grid'), left = el_('div'), right = el_('div');
    const pv = document.createElement('canvas'); pv.className = 'preview';
    let demo = Reversi.start(), demoLast = null, demoPrev = demo;
    for (const u of ['f5', 'd6', 'c3', 'd3']) { const m = Reversi.parse(demo, u); demoPrev = demo; demoLast = m; demo = Reversi.make(demo, m); }
    const demoLegal = Reversi.legalMoves(demo), demoFlips = Reversi.flippedBy(demoPrev, demoLast);
    const syncs = [];
    function paintPreview() {
      const w = pv.clientWidth || 300;
      paintBoard(sizeCanvas(pv, w, w), w, { pos: demo, legal: demoLegal, last: demoLast, flips: demoFlips, hint: null, interact: true, look: work });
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
      ctx.strokeStyle = b; ctx.lineWidth = 1; ctx.beginPath();
      for (let k = 1; k < 4; k++) { ctx.moveTo(k * 18, 0); ctx.lineTo(k * 18, 72); ctx.moveTo(0, k * 18); ctx.lineTo(72, k * 18); }
      ctx.stroke();
      drawStone(ctx, 1, 18, 18, 18, 18, STONES[0][1], STONES[0][2]); drawStone(ctx, -1, 36, 18, 18, 18, STONES[0][1], STONES[0][2]);
      drawStone(ctx, -1, 18, 36, 18, 18, STONES[0][1], STONES[0][2]); drawStone(ctx, 1, 36, 36, 18, 18, STONES[0][1], STONES[0][2]);
    };
    const lvl = choiceRow(['Leicht', 'Mittel', 'Schwer'], work.level - 1, i => { work.level = i + 1; });
    const tg = (text, key) => { const r = toggleRow(text, work[key], v => { work[key] = v; sync(); }); syncs.push(() => r.set(work[key])); return r; };
    left.append(el_('h3', null, 'Stärke des Computers'), lvl,
      el_('h3', null, 'Farbe des Bretts'), tiles(BOARDS, 'board', miniBoard),
      el_('h3', null, 'Farbe der Steine'), tiles(STONES, 'stones', (ctx, [, a, b]) => { ctx.fillStyle = BOARDS[0][1]; ctx.fillRect(0, 0, 72, 72); drawStone(ctx, 1, 0, 0, 44, 44, a, b); drawStone(ctx, -1, 28, 28, 44, 44, a, b); }),
      el_('h3', null, 'Anzeige'), tg('Mögliche Züge anzeigen', 'showMoves'), tg('Letzten Zug markieren', 'showLast'), tg('Koordinaten (a–h, 1–8) anzeigen', 'showCoords'));
    right.append(el_('h3', null, 'Vorschau'), pv);
    body.append(left, right);
    function sync() { syncs.forEach(f => f()); lvl.pick(work.level - 1); paintPreview(); }
    const p = openSheet('Einstellungen', body, sheet => [button('Standard', 'link', () => { Object.assign(work, LOOK); sync(); }), el_('div', 'grow'),
                                                          button('Abbrechen', '', () => closeSheet(sheet)), button('Übernehmen', 'primary', () => closeSheet(sheet, true))], true);
    requestAnimationFrame(sync);
    p.then(ok => { if (!ok) return; cfg = Object.assign(cfg, work); store('reversi.einstellungen', cfg); renderSide(); });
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
        stats = []; store('reversi.statistik', stats); fill();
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
  });

  // ---------------------------------------------------------------- Start
  if (!loadGame()) startNewGame(-1, false);
  new ResizeObserver(layoutBoard).observe(wrap);
  layoutBoard();
  nextTurn();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  window.reversi = { state: () => ({ moves: played.map(Reversi.notation), legal: legal.map(Reversi.notation), gameOver, resultText, humanSide, thinking, black: Reversi.count(pos, -1), white: Reversi.count(pos, 1), stats: stats.length }),
                    play: t => { const m = Reversi.parse(pos, t); if (m) playMove(m); return !!m; } };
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
