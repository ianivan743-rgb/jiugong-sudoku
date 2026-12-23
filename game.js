'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const DIFFS = {
    easy:   { name: '简单', clues: 41 },
    medium: { name: '中等', clues: 33 },
    hard:   { name: '困难', clues: 28 },
    hell:   { name: '地狱', clues: 24 },
  };
  const DIFF_ORDER = ['easy', 'medium', 'hard', 'hell'];
  const HINTS_MAX = 5;
  const SAVE_KEY = 'sudoku.save.v1';
  const REC_KEY = 'sudoku.records.v1';
  const SND_KEY = 'sudoku.sound.v1';
  const PREF_KEY = 'sudoku.pref.v1';

  // ---------- 存档 ----------
  function loadJSON(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
    catch { return fallback; }
  }
  const records = loadJSON(REC_KEY, {});
  for (const d of DIFF_ORDER) records[d] = records[d] || { wins: 0, best: null };

  // ---------- 音效 ----------
  const Sound = (() => {
    let ctx = null;
    let enabled = loadJSON(SND_KEY, true);
    function ac() {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    function tone(freq, dur, type = 'sine', vol = 0.12, delay = 0) {
      if (!enabled) return;
      try {
        const c = ac();
        const t = c.currentTime + delay;
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(c.destination);
        o.start(t); o.stop(t + dur + 0.05);
      } catch { /* 音频不可用时静默 */ }
    }
    return {
      get enabled() { return enabled; },
      toggle() { enabled = !enabled; localStorage.setItem(SND_KEY, JSON.stringify(enabled)); return enabled; },
      tap()   { tone(620, 0.06, 'triangle', 0.06); },
      place() { tone(520, 0.09, 'triangle', 0.1); tone(780, 0.12, 'sine', 0.08, 0.05); },
      error() { tone(180, 0.2, 'sawtooth', 0.07); tone(140, 0.22, 'sawtooth', 0.05, 0.06); },
      hint()  { tone(660, 0.1, 'sine', 0.1); tone(880, 0.12, 'sine', 0.1, 0.08); tone(1100, 0.18, 'sine', 0.09, 0.16); },
      erase() { tone(300, 0.07, 'triangle', 0.06); },
      win()   { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, 'triangle', 0.11, i * 0.12)); },
      click() { tone(440, 0.05, 'square', 0.035); },
    };
  })();

  // ---------- 状态 ----------
  let S = null; // 当前对局
  let timerId = null;
  let confirmAction = null;

  function freshState(diff, gen) {
    return {
      diff,
      puzzle: gen.puzzle,
      solution: gen.solution,
      board: gen.puzzle.slice(),
      notes: new Array(81).fill(0),
      hinted: new Array(81).fill(false),
      hintsLeft: HINTS_MAX,
      mistakes: 0,
      seconds: 0,
      selected: -1,
      notesMode: false,
      started: false,
      finished: false,
      paused: false,
      history: [],
    };
  }

  function saveGame() {
    if (!S || !S.started) return;
    if (S.finished) { localStorage.removeItem(SAVE_KEY); return; }
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      diff: S.diff, puzzle: S.puzzle, solution: S.solution, board: S.board,
      notes: S.notes, hinted: S.hinted, hintsLeft: S.hintsLeft,
      mistakes: S.mistakes, seconds: S.seconds,
    }));
  }

  function saveRecords() { localStorage.setItem(REC_KEY, JSON.stringify(records)); }

  // ---------- 棋盘 DOM ----------
  const boardEl = $('board');
  const cells = [];
  for (let i = 0; i < 81; i++) {
    const r = (i / 9) | 0, c = i % 9;
    const el = document.createElement('div');
    el.className = 'cell';
    el.setAttribute('role', 'gridcell');
    el.tabIndex = -1;
    el.style.setProperty('--deal', r + c);
    if (c % 3 === 2 && c !== 8) el.classList.add('box-r');
    if (r % 3 === 2 && r !== 8) el.classList.add('box-b');
    const val = document.createElement('span');
    val.className = 'val';
    const notes = document.createElement('div');
    notes.className = 'notes';
    for (let d = 1; d <= 9; d++) {
      const s = document.createElement('span');
      s.dataset.d = d;
      notes.appendChild(s);
    }
    el.append(val, notes);
    el.addEventListener('pointerdown', () => selectCell(i));
    boardEl.appendChild(el);
    cells.push({ el, val, noteSpans: [...notes.children] });
  }

  // ---------- 数字键盘 ----------
  const numpadEl = $('numpad');
  const numBtns = [];
  for (let d = 1; d <= 9; d++) {
    const b = document.createElement('button');
    b.className = 'num-btn';
    b.innerHTML = `${d}<small></small>`;
    b.setAttribute('aria-label', `填入数字 ${d}`);
    b.addEventListener('click', () => placeNumber(d));
    numpadEl.appendChild(b);
    numBtns.push(b);
  }

  // ---------- 渲染 ----------
  function isPeer(a, b) {
    const ra = (a / 9) | 0, ca = a % 9, rb = (b / 9) | 0, cb = b % 9;
    return ra === rb || ca === cb || (((ra / 3) | 0) === ((rb / 3) | 0) && ((ca / 3) | 0) === ((cb / 3) | 0));
  }

  function renderBoard() {
    if (!S) return;
    const sel = S.selected;
    const selVal = sel >= 0 ? S.board[sel] : 0;
    for (let i = 0; i < 81; i++) {
      const { el, val, noteSpans } = cells[i];
      const v = S.board[i];
      const given = S.puzzle[i] !== 0;
      el.tabIndex = i === sel ? 0 : -1;
      el.setAttribute('aria-label',
        `第${((i / 9) | 0) + 1}行第${(i % 9) + 1}列，${v ? (given ? '已知数' : '已填') + v : '空格'}`);
      el.classList.toggle('given', given);
      el.classList.toggle('user', !given && v !== 0 && !S.hinted[i]);
      el.classList.toggle('hinted', S.hinted[i]);
      el.classList.toggle('error', v !== 0 && !given && v !== S.solution[i]);
      el.classList.toggle('selected', i === sel);
      el.classList.toggle('peer', sel >= 0 && i !== sel && isPeer(i, sel));
      el.classList.toggle('same', v !== 0 && selVal !== 0 && v === selVal && i !== sel);
      val.textContent = v || '';
      const nm = v === 0 ? S.notes[i] : 0;
      for (let d = 1; d <= 9; d++) noteSpans[d - 1].textContent = nm & (1 << d) ? d : '';
    }
  }

  function renderStatus() {
    $('timer').textContent = fmtTime(S.seconds);
    $('mistakes').textContent = S.mistakes;
    const filled = S.board.reduce((n, v, i) => n + (v !== 0 && v === S.solution[i] ? 1 : 0), 0);
    $('progress').textContent = `${filled}/81`;
    for (let d = 1; d <= 9; d++) {
      let n = 0;
      for (let i = 0; i < 81; i++) if (S.board[i] === d && S.board[i] === S.solution[i]) n++;
      const btn = numBtns[d - 1];
      btn.querySelector('small').textContent = Math.max(0, 9 - n);
      btn.classList.toggle('done', n >= 9);
      btn.classList.toggle('notes-mode', S.notesMode);
      btn.disabled = !S.started || S.finished;
    }
    for (const dotsId of ['hintDots', 'hintDotsMobile']) {
      const dots = $(dotsId);
      dots.innerHTML = '';
      for (let k = 0; k < HINTS_MAX; k++) {
        const i = document.createElement('i');
        if (k >= S.hintsLeft) i.classList.add('used');
        dots.appendChild(i);
      }
    }
    const locked = !S.started || S.finished;
    $('hintBtnText').textContent = S.hintsLeft > 0 ? `使用提示（剩 ${S.hintsLeft} 次）` : '提示已用完';
    $('hintBtn').disabled = locked || S.hintsLeft <= 0;
    $('hintCountMobile').textContent = S.hintsLeft;
    $('hintBtnMobile').disabled = locked || S.hintsLeft <= 0;
    $('notesBtn').classList.toggle('on', S.notesMode);
    $('notesBtn').setAttribute('aria-pressed', S.notesMode);
    $('notesBtn').disabled = locked;
    $('notesState').textContent = S.notesMode ? '开' : '关';
    $('eraseBtn').disabled = locked;
    $('pauseBtn').disabled = locked;
    $('undoBtn').disabled = locked || S.history.length === 0;
  }

  function renderRecords() {
    const tbody = $('recordsBody');
    tbody.innerHTML = '';
    let total = 0;
    for (const d of DIFF_ORDER) {
      const r = records[d];
      total += r.wins;
      const tr = document.createElement('tr');
      tr.innerHTML =
        `<td class="r-diff r-${d}">${DIFFS[d].name}</td>` +
        `<td class="r-wins">${r.wins}</td>` +
        `<td class="r-best">${r.best != null ? fmtTime(r.best) : '—'}</td>`;
      tbody.appendChild(tr);
      document.querySelector(`[data-wins="${d}"]`).textContent = `${r.wins} 胜`;
    }
    $('totalWins').textContent = total;
  }

  function renderDiffTabs() {
    document.querySelectorAll('.diff-tab').forEach(t =>
      t.classList.toggle('active', S && t.dataset.diff === S.diff));
  }

  function renderAll() { renderBoard(); renderStatus(); renderDiffTabs(); }

  function fmtTime(s) {
    const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0, sec = s % 60;
    const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  // ---------- 遮罩 / 弹窗 / Toast ----------
  function showOverlay(title, sub, { spinner = false, resume = false, start = false, kicker = '', hint = '' } = {}) {
    $('overlayTitle').textContent = title;
    $('overlaySub').textContent = sub;
    $('overlaySpinner').hidden = !spinner;
    $('resumeBtn').hidden = !resume;
    $('startBtn').hidden = !start;
    $('overlayKicker').hidden = !kicker;
    $('overlayKicker').textContent = kicker;
    $('overlayHint').hidden = !hint;
    $('overlayHint').textContent = hint;
    $('boardOverlay').hidden = false;
  }
  function hideOverlay() { $('boardOverlay').hidden = true; }

  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function openConfirm(title, text, action) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    confirmAction = action;
    $('modalMask').hidden = false;
    $('confirmModal').hidden = false;
    $('winModal').hidden = true;
  }
  function closeModals() {
    $('modalMask').hidden = true;
    $('confirmModal').hidden = true;
    $('winModal').hidden = true;
    confirmAction = null;
  }
  function modalOpen() { return !$('modalMask').hidden; }

  // ---------- 计时 ----------
  function startTimer() {
    stopTimer();
    timerId = setInterval(() => {
      if (!S || S.finished || S.paused || document.hidden) return;
      S.seconds++;
      $('timer').textContent = fmtTime(S.seconds);
      if (S.seconds % 5 === 0) saveGame();
    }, 1000);
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

  // ---------- 对局流程 ----------
  function inProgress() {
    if (!S || S.finished || !S.started) return false;
    return S.history.length > 0 || S.seconds > 15 || S.hintsLeft < HINTS_MAX;
  }

  function requestNewGame(diff) {
    if (inProgress() && !modalOpen()) {
      openConfirm('开始新对局？', `当前「${DIFFS[S.diff].name}」对局的进度将被放弃，胜场记录不受影响。`, () => startGame(diff));
    } else {
      startGame(diff);
    }
  }

  function startGame(diff) {
    closeModals();
    stopTimer();
    if (S && S.started && !S.finished) localStorage.removeItem(SAVE_KEY);
    localStorage.setItem(PREF_KEY, JSON.stringify(diff));
    $('pauseIcon').hidden = false;
    $('playIcon').hidden = true;
    showOverlay('正在生成谜题…', `难度「${DIFFS[diff].name}」· 保证唯一解`, { spinner: true });
    setTimeout(() => {
      const gen = SudokuCore.generate(DIFFS[diff].clues);
      S = freshState(diff, gen);
      S.selected = S.board.findIndex(v => v === 0);
      boardEl.classList.remove('deal');
      void boardEl.offsetWidth;
      boardEl.classList.add('deal');
      renderAll();
      const d = DIFFS[diff];
      $('boardOverlay').dataset.diff = diff;
      showOverlay(d.name, `${d.clues} 个已知数 · 唯一解 · 提示 5 次`, {
        start: true, kicker: '难度已就绪', hint: '按 Enter 同样可开始',
      });
      Sound.click();
    }, 40);
  }

  function beginGame() {
    if (!S || S.started || S.finished) return;
    S.started = true;
    hideOverlay();
    renderAll();
    startTimer();
    saveGame();
    Sound.place();
    if (S.selected >= 0) cells[S.selected].el.focus({ preventScroll: true });
  }

  function resumeSaved(saved) {
    const gen = { puzzle: saved.puzzle, solution: saved.solution };
    S = freshState(saved.diff, gen);
    Object.assign(S, {
      board: saved.board, notes: saved.notes, hinted: saved.hinted,
      hintsLeft: saved.hintsLeft, mistakes: saved.mistakes, seconds: saved.seconds,
      started: true,
    });
    S.selected = S.board.findIndex(v => v === 0);
    renderAll();
    startTimer();
    toast('已恢复上一局进度');
  }

  // ---------- 交互 ----------
  function selectCell(i) {
    if (!S || !S.started || S.finished || S.paused || modalOpen()) return;
    if (S.selected !== i) Sound.tap();
    S.selected = i;
    renderBoard();
    cells[i].el.focus({ preventScroll: true });
  }

  function pushHistory(i) {
    S.history.push({ i, prev: S.board[i], prevHinted: S.hinted[i], notes: S.notes.slice() });
    if (S.history.length > 300) S.history.shift();
  }

  function clearPeerNotes(i, d) {
    const bit = 1 << d;
    for (let k = 0; k < 81; k++) if (k !== i && isPeer(k, i)) S.notes[k] &= ~bit;
  }

  function shakeCell(i) {
    const el = cells[i].el;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
  function flashCell(i) {
    const el = cells[i].el;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  function placeNumber(d) {
    if (!S || !S.started || S.finished || S.paused || modalOpen()) return;
    const i = S.selected;
    if (i < 0) { toast('先点击选择一个格子'); return; }
    if (S.puzzle[i] !== 0 || S.hinted[i]) { shakeCell(i); Sound.tap(); return; }

    if (S.notesMode) {
      if (S.board[i] !== 0) { shakeCell(i); return; }
      pushHistory(i);
      S.notes[i] ^= (1 << d);
      Sound.tap();
      renderAll(); saveGame();
      return;
    }

    if (S.board[i] === d) { eraseCell(); return; }

    pushHistory(i);
    S.board[i] = d;
    S.notes[i] = 0;
    if (d === S.solution[i]) {
      clearPeerNotes(i, d);
      Sound.place();
      flashCell(i);
    } else {
      S.mistakes++;
      Sound.error();
      shakeCell(i);
    }
    renderAll(); saveGame();
    checkWin();
  }

  function eraseCell() {
    if (!S || !S.started || S.finished || S.paused || modalOpen()) return;
    const i = S.selected;
    if (i < 0) return;
    if (S.puzzle[i] !== 0 || S.hinted[i]) { shakeCell(i); return; }
    if (S.board[i] === 0 && S.notes[i] === 0) return;
    pushHistory(i);
    S.board[i] = 0;
    S.notes[i] = 0;
    Sound.erase();
    renderAll(); saveGame();
  }

  function undo() {
    if (!S || !S.started || S.finished || S.paused || modalOpen()) return;
    const h = S.history.pop();
    if (!h) { toast('没有可撤销的操作'); return; }
    S.board[h.i] = h.prev;
    S.hinted[h.i] = h.prevHinted;
    S.notes = h.notes;
    S.selected = h.i;
    Sound.erase();
    renderAll(); saveGame();
  }

  function toggleNotes() {
    if (!S || !S.started || S.finished) return;
    S.notesMode = !S.notesMode;
    Sound.click();
    renderStatus();
    toast(S.notesMode ? '笔记模式：填候选小数字' : '笔记模式已关闭');
  }

  function useHint() {
    if (!S || !S.started || S.finished || S.paused || modalOpen()) return;
    if (S.hintsLeft <= 0) { toast('本局 5 次提示已用完'); return; }
    let target = -1;
    const sel = S.selected;
    const usable = (i) => i >= 0 && S.puzzle[i] === 0 && !S.hinted[i] && S.board[i] !== S.solution[i];
    if (usable(sel)) target = sel;
    else {
      const candidates = [];
      for (let i = 0; i < 81; i++) if (usable(i)) candidates.push(i);
      if (candidates.length === 0) return;
      target = candidates[(Math.random() * candidates.length) | 0];
    }
    pushHistory(target);
    S.board[target] = S.solution[target];
    S.notes[target] = 0;
    S.hinted[target] = true;
    S.hintsLeft--;
    S.selected = target;
    clearPeerNotes(target, S.board[target]);
    Sound.hint();
    flashCell(target);
    renderAll(); saveGame();
    checkWin();
  }

  function togglePause() {
    if (!S || !S.started || S.finished || modalOpen()) return;
    S.paused = !S.paused;
    $('pauseIcon').hidden = S.paused;
    $('playIcon').hidden = !S.paused;
    if (S.paused) {
      showOverlay('已暂停', '计时停止 · 棋盘已隐藏', { resume: true });
      saveGame();
    } else {
      hideOverlay();
    }
    Sound.click();
  }

  function checkWin() {
    for (let i = 0; i < 81; i++) if (S.board[i] !== S.solution[i]) return;
    S.finished = true;
    stopTimer();
    localStorage.removeItem(SAVE_KEY);
    const rec = records[S.diff];
    rec.wins++;
    const isNewBest = rec.best == null || S.seconds < rec.best;
    if (isNewBest) rec.best = S.seconds;
    saveRecords();
    renderRecords();
    renderStatus();
    Sound.win();
    launchConfetti();
    setTimeout(() => showWinModal(isNewBest), 650);
  }

  function showWinModal(isNewBest) {
    $('winDiff').textContent = DIFFS[S.diff].name;
    $('winDiff').className = `r-${S.diff}`;
    $('winTime').textContent = fmtTime(S.seconds);
    $('winHints').textContent = `${HINTS_MAX - S.hintsLeft}/${HINTS_MAX}`;
    $('winMistakes').textContent = S.mistakes;
    $('winSub').textContent = `你攻克了「${DIFFS[S.diff].name}」难度，累计 ${records[S.diff].wins} 胜`;
    $('newRecordTag').hidden = !isNewBest;
    const idx = DIFF_ORDER.indexOf(S.diff);
    const nextBtn = $('winNextBtn');
    if (idx < DIFF_ORDER.length - 1) {
      nextBtn.hidden = false;
      nextBtn.textContent = `挑战「${DIFFS[DIFF_ORDER[idx + 1]].name}」`;
      nextBtn.dataset.next = DIFF_ORDER[idx + 1];
    } else {
      nextBtn.hidden = true;
    }
    $('modalMask').hidden = false;
    $('winModal').hidden = false;
    $('confirmModal').hidden = true;
  }

  // ---------- 彩带 ----------
  const confettiCanvas = $('confetti');
  let confettiRAF = null;
  function launchConfetti() {
    const ctx = confettiCanvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    confettiCanvas.width = innerWidth * dpr;
    confettiCanvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = ['#ffc145', '#4dabf7', '#5c7cfa', '#3ddc97', '#e599f7', '#ff6b6b'];
    const parts = Array.from({ length: 160 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.4,
      y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 11,
      vy: -Math.random() * 11 - 3,
      w: Math.random() * 7 + 4,
      h: Math.random() * 5 + 3,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.3,
      color: colors[(Math.random() * colors.length) | 0],
      life: 1,
    }));
    if (confettiRAF) cancelAnimationFrame(confettiRAF);
    let last = performance.now();
    function frame(now) {
      const dt = Math.min((now - last) / 16.7, 3);
      last = now;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      let alive = false;
      for (const p of parts) {
        p.vy += 0.28 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.life -= 0.006 * dt;
        if (p.life <= 0 || p.y > innerHeight + 30) continue;
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive) confettiRAF = requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, innerWidth, innerHeight); confettiRAF = null; }
    }
    confettiRAF = requestAnimationFrame(frame);
  }

  // ---------- 事件绑定 ----------
  document.querySelectorAll('.diff-tab').forEach(t =>
    t.addEventListener('click', () => {
      if (S && t.dataset.diff === S.diff && !S.finished) { toast('当前已选择该难度'); return; }
      requestNewGame(t.dataset.diff);
    }));

  $('hintBtn').addEventListener('click', useHint);
  $('hintBtnMobile').addEventListener('click', useHint);
  $('startBtn').addEventListener('click', beginGame);
  $('eraseBtn').addEventListener('click', eraseCell);
  $('undoBtn').addEventListener('click', undo);
  $('notesBtn').addEventListener('click', toggleNotes);
  $('newGameBtn').addEventListener('click', () => requestNewGame(S ? S.diff : 'easy'));
  $('pauseBtn').addEventListener('click', togglePause);
  $('resumeBtn').addEventListener('click', togglePause);

  $('soundBtn').addEventListener('click', () => {
    const on = Sound.toggle();
    $('soundOnIcon').hidden = !on;
    $('soundOffIcon').hidden = on;
    $('soundBtn').classList.toggle('muted-state', !on);
    if (on) Sound.click();
    toast(on ? '声音已开启' : '声音已静音');
  });

  $('confirmYes').addEventListener('click', () => {
    const act = confirmAction;
    closeModals();
    if (act) act();
  });
  $('confirmNo').addEventListener('click', closeModals);
  $('winAgainBtn').addEventListener('click', () => startGame(S.diff));
  $('winNextBtn').addEventListener('click', () => startGame($('winNextBtn').dataset.next));
  $('modalMask').addEventListener('click', (e) => {
    if (e.target === $('modalMask') && !$('confirmModal').hidden) closeModals();
  });

  $('resetRecordsBtn').addEventListener('click', () => {
    openConfirm('清空胜场记录？', '四个难度的胜场与最佳用时将全部归零，此操作不可恢复。', () => {
      for (const d of DIFF_ORDER) records[d] = { wins: 0, best: null };
      saveRecords();
      renderRecords();
      toast('胜场记录已清零');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (modalOpen()) {
      if (e.key === 'Escape' && !$('confirmModal').hidden) closeModals();
      return;
    }
    if (!S) return;
    const k = e.key;
    if (!S.started) {
      if (k === 'Enter' || k === ' ') { beginGame(); e.preventDefault(); }
      return;
    }
    if (k >= '1' && k <= '9') { placeNumber(+k); e.preventDefault(); return; }
    if (k === 'Backspace' || k === 'Delete' || k === '0') { eraseCell(); e.preventDefault(); return; }
    if (k === 'n' || k === 'N') { toggleNotes(); return; }
    if (k === 'h' || k === 'H') { useHint(); return; }
    if (k === 'p' || k === 'P') { togglePause(); return; }
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { undo(); e.preventDefault(); return; }
    if (S.paused || S.finished) return;
    const moves = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 };
    if (k in moves) {
      e.preventDefault();
      let i = S.selected < 0 ? 0 : S.selected;
      const step = moves[k];
      if (step === -1 && i % 9 === 0) i += 8;
      else if (step === 1 && i % 9 === 8) i -= 8;
      else i = (i + step + 81) % 81;
      selectCell(i);
    }
  });

  window.addEventListener('beforeunload', saveGame);

  // ---------- 启动 ----------
  $('soundOnIcon').hidden = !Sound.enabled;
  $('soundOffIcon').hidden = Sound.enabled;
  $('soundBtn').classList.toggle('muted-state', !Sound.enabled);
  renderRecords();

  const saved = loadJSON(SAVE_KEY, null);
  if (saved && DIFFS[saved.diff] && Array.isArray(saved.board) && saved.board.length === 81) {
    resumeSaved(saved);
  } else {
    const pref = loadJSON(PREF_KEY, 'easy');
    startGame(DIFFS[pref] ? pref : 'easy');
  }
})();