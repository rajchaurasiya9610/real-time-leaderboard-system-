// @ts-check
(function () {
  'use strict';

  const state = {
    token: localStorage.getItem('rta_token') || null,
    username: localStorage.getItem('rta_username') || null,
    games: /** @type {Array<{id:string,label:string,unit:string}>} */ ([]),
    activeTab: 'leaderboard',
    es: /** @type {EventSource|null} */ (null),
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // ---------- API helper ----------
  async function api(path, options = {}) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    const res = await fetch(path, Object.assign({}, options, { headers }));
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
    return data;
  }

  let toastTimer = null;
  function toast(message, tone = 'info') {
    const el = $('#toast');
    el.textContent = message;
    el.className = `toast toast-${tone}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  // ---------- auth ----------
  function isLoggedIn() { return Boolean(state.token); }

  function setSession(token, username) {
    state.token = token;
    state.username = username;
    localStorage.setItem('rta_token', token);
    localStorage.setItem('rta_username', username);
    renderAuthStatus();
    showApp();
  }

  function clearSession() {
    state.token = null;
    state.username = null;
    localStorage.removeItem('rta_token');
    localStorage.removeItem('rta_username');
    state.activeTab = 'leaderboard';
    renderAuthStatus();
    showApp();
  }

  function renderAuthStatus() {
    const el = $('#authStatus');
    if (isLoggedIn()) {
      el.innerHTML = `<span class="who">Playing as <strong>${escapeHtml(state.username)}</strong></span><button id="logoutBtn" class="ghost-btn" type="button">Log out</button>`;
      $('#logoutBtn').addEventListener('click', clearSession);
    } else {
      el.innerHTML = '';
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    const form = /** @type {HTMLFormElement} */ (e.target);
    const username = form.username.value.trim();
    const password = form.password.value;
    $('#loginNote').textContent = '';
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      setSession(data.token, data.user.username);
      toast(`Welcome back, ${data.user.username}!`, 'success');
      form.reset();
    } catch (err) {
      $('#loginNote').textContent = err.message;
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    const form = /** @type {HTMLFormElement} */ (e.target);
    const username = form.username.value.trim();
    const password = form.password.value;
    $('#registerNote').textContent = '';
    try {
      const data = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) });
      setSession(data.token, data.user.username);
      toast(`Account created — welcome, ${data.user.username}!`, 'success');
      form.reset();
    } catch (err) {
      $('#registerNote').textContent = err.message;
    }
  }

  function wireAuthForms() {
    $('#loginForm').addEventListener('submit', handleLogin);
    $('#registerForm').addEventListener('submit', handleRegister);
    $$('.auth-switch-btn').forEach((btn) => btn.addEventListener('click', () => {
      const mode = btn.dataset.auth;
      $$('.auth-switch-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      $('#loginForm').hidden = mode !== 'login';
      $('#registerForm').hidden = mode !== 'register';
    }));
  }

  // ---------- tabs / layout ----------
  function showApp() {
    const guestTabs = new Set(['leaderboard', 'reports']);
    const needsAuth = !isLoggedIn() && !guestTabs.has(state.activeTab);

    $('#authPanel').hidden = !needsAuth;
    for (const tab of ['play', 'leaderboard', 'stats', 'reports']) {
      $(`#${tab}Tab`).hidden = needsAuth || state.activeTab !== tab;
    }
    $$('.tab').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab));

    if (!needsAuth) onTabShown(state.activeTab);
  }

  function onTabShown(tab) {
    if (tab === 'play') renderGameGrid();
    if (tab === 'leaderboard') loadLeaderboard();
    if (tab === 'stats') loadStats();
    if (tab === 'reports') loadReports();
  }

  function wireTabs() {
    $$('.tab').forEach((btn) => btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (!isLoggedIn() && (tab === 'play' || tab === 'stats')) {
        toast('Log in to use this tab', 'error');
      }
      state.activeTab = tab;
      showApp();
    }));
  }

  // ---------- game modal shell ----------
  let activeCleanup = null;

  const GAME_RENDERERS = {
    reaction_time: renderReactionGame,
    click_speed: renderClickSpeedGame,
    quick_math: renderQuickMathGame,
  };

  function openGameModal(gameId) {
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
    $('#gameModal').hidden = false;
    const renderer = GAME_RENDERERS[gameId];
    activeCleanup = renderer ? renderer($('#gameModalBody')) || null : null;
  }

  function closeGameModal() {
    if (activeCleanup) { activeCleanup(); activeCleanup = null; }
    $('#gameModal').hidden = true;
    $('#gameModalBody').innerHTML = '';
  }

  function wireModal() {
    $('#closeModal').addEventListener('click', closeGameModal);
    $('#gameModal').addEventListener('click', (e) => {
      if (e.target.id === 'gameModal') closeGameModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('#gameModal').hidden) closeGameModal();
    });
  }

  async function finishGame(gameId, rawScore, displayText) {
    const body = $('#gameModalBody');
    body.innerHTML = '<div class="result-block"><p>Submitting score...</p></div>';
    try {
      const result = await api('/api/scores', { method: 'POST', body: JSON.stringify({ game: gameId, score: rawScore }) });
      body.innerHTML = `
        <div class="result-block">
          <div class="headline">${escapeHtml(displayText)}</div>
          <p>${result.points} points</p>
          ${result.isNewBestAllTime ? '<div class="best-badge">New personal best!</div>' : ''}
          <button class="primary" id="modalDone" type="button">Done</button>
        </div>`;
      $('#modalDone').addEventListener('click', closeGameModal);
      toast('Score submitted!', 'success');
    } catch (err) {
      body.innerHTML = `
        <div class="result-block">
          <p>Could not submit score: ${escapeHtml(err.message)}</p>
          <button class="primary" id="modalDone" type="button">Close</button>
        </div>`;
      $('#modalDone').addEventListener('click', closeGameModal);
    }
  }

  // ---------- game 1: reaction time ----------
  function renderReactionGame(container) {
    let phase = 'idle'; // idle -> waiting -> go
    let timeoutId = null;
    let goAt = 0;

    container.innerHTML = `
      <div class="game-stage">
        <h3>Reaction Time</h3>
        <p class="instructions">Click Start, wait for the box to turn green, then click it as fast as you can.</p>
        <div class="reaction-box" id="reactionBox">Click Start to begin</div>
        <button class="primary" id="reactionStart" type="button">Start</button>
      </div>`;
    const box = container.querySelector('#reactionBox');
    const startBtn = container.querySelector('#reactionStart');

    function startRound() {
      phase = 'waiting';
      box.className = 'reaction-box wait';
      box.textContent = 'Wait for green...';
      startBtn.hidden = true;
      const delay = 1000 + Math.random() * 3000;
      timeoutId = setTimeout(() => {
        phase = 'go';
        goAt = performance.now();
        box.className = 'reaction-box go';
        box.textContent = 'Click now!';
      }, delay);
    }

    startBtn.addEventListener('click', startRound);
    box.addEventListener('click', () => {
      if (phase === 'waiting') {
        clearTimeout(timeoutId);
        box.className = 'reaction-box';
        box.textContent = 'Too soon — click Start to retry';
        startBtn.hidden = false;
        phase = 'idle';
      } else if (phase === 'go') {
        const elapsed = Math.round(performance.now() - goAt);
        phase = 'done';
        finishGame('reaction_time', elapsed, `${elapsed} ms`);
      }
    });

    return () => { if (timeoutId) clearTimeout(timeoutId); };
  }

  // ---------- game 2: click speed ----------
  function renderClickSpeedGame(container) {
    let clicks = 0;
    let started = false;
    let endTime = 0;
    let rafId = null;

    container.innerHTML = `
      <div class="game-stage">
        <h3>Click Speed</h3>
        <p class="instructions">Click the button as many times as you can in 5 seconds.</p>
        <div class="big-count" id="clickCount">0</div>
        <div class="timer-readout" id="clickTimer">5.0s</div>
        <button class="click-target" id="clickTarget" type="button">Click me!</button>
      </div>`;
    const countEl = container.querySelector('#clickCount');
    const timerEl = container.querySelector('#clickTimer');
    const target = container.querySelector('#clickTarget');

    function tick() {
      const remaining = Math.max(0, endTime - performance.now());
      timerEl.textContent = `${(remaining / 1000).toFixed(1)}s`;
      if (remaining <= 0) {
        target.disabled = true;
        finishGame('click_speed', clicks, `${clicks} clicks`);
        return;
      }
      rafId = requestAnimationFrame(tick);
    }

    target.addEventListener('click', () => {
      if (target.disabled) return;
      clicks += 1;
      countEl.textContent = String(clicks);
      if (!started) {
        started = true;
        endTime = performance.now() + 5000;
        rafId = requestAnimationFrame(tick);
      }
    });

    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }

  // ---------- game 3: quick math sprint ----------
  function renderQuickMathGame(container) {
    let correct = 0;
    let current = null;
    const endTime = performance.now() + 30000;
    let rafId = null;

    container.innerHTML = `
      <div class="game-stage">
        <h3>Quick Math Sprint</h3>
        <p class="instructions">Solve as many as you can in 30 seconds.</p>
        <div class="timer-readout" id="mathTimer">30.0s</div>
        <div class="math-question" id="mathQuestion"></div>
        <div class="math-answers" id="mathAnswers"></div>
        <p class="hint">Correct so far: <strong id="mathCorrect">0</strong></p>
      </div>`;
    const timerEl = container.querySelector('#mathTimer');
    const qEl = container.querySelector('#mathQuestion');
    const answersEl = container.querySelector('#mathAnswers');
    const correctEl = container.querySelector('#mathCorrect');

    function nextQuestion() {
      const a = 1 + Math.floor(Math.random() * 12);
      const b = 1 + Math.floor(Math.random() * 12);
      const ops = ['+', '-', '\u00d7'];
      const op = ops[Math.floor(Math.random() * ops.length)];
      const answer = op === '+' ? a + b : op === '-' ? a - b : a * b;
      current = answer;
      qEl.textContent = `${a} ${op} ${b}`;

      const options = new Set([answer]);
      let guard = 0;
      while (options.size < 4 && guard < 50) {
        guard += 1;
        const offset = Math.floor(Math.random() * 9) - 4;
        options.add(answer + (offset === 0 ? 5 : offset));
      }
      const shuffled = Array.from(options).sort(() => Math.random() - 0.5);
      answersEl.innerHTML = '';
      shuffled.forEach((value) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = String(value);
        btn.addEventListener('click', () => {
          if (value === current) {
            correct += 1;
            correctEl.textContent = String(correct);
          }
          nextQuestion();
        });
        answersEl.appendChild(btn);
      });
    }

    function tick() {
      const remaining = Math.max(0, endTime - performance.now());
      timerEl.textContent = `${(remaining / 1000).toFixed(1)}s`;
      if (remaining <= 0) {
        answersEl.innerHTML = '';
        qEl.textContent = "Time's up!";
        finishGame('quick_math', correct, `${correct} correct`);
        return;
      }
      rafId = requestAnimationFrame(tick);
    }

    nextQuestion();
    rafId = requestAnimationFrame(tick);
    return () => { if (rafId) cancelAnimationFrame(rafId); };
  }

  // ---------- play tab: game grid ----------
  const GAME_META = {
    reaction_time: { accent: 'var(--coral)', blurb: 'How fast can you react once it turns green?' },
    click_speed: { accent: 'var(--teal)', blurb: 'Mash the button — most clicks in 5 seconds wins.' },
    quick_math: { accent: 'var(--gold)', blurb: 'Quick arithmetic — as many as you can in 30 seconds.' },
  };

  async function ensureGamesLoaded() {
    if (state.games.length === 0) {
      state.games = await api('/api/games');
    }
    return state.games;
  }

  async function renderGameGrid() {
    const grid = $('#gameGrid');
    grid.innerHTML = '<p class="hint">Loading games...</p>';
    try {
      const games = await ensureGamesLoaded();
      grid.innerHTML = '';
      for (const game of games) {
        const meta = GAME_META[game.id] || {};
        const card = document.createElement('div');
        card.className = 'game-card';
        card.style.setProperty('--accent', meta.accent || 'var(--gold)');
        card.innerHTML = `
          <h3>${escapeHtml(game.label)}</h3>
          <p>${escapeHtml(meta.blurb || '')}</p>
          <button type="button">Play</button>`;
        card.querySelector('button').addEventListener('click', () => openGameModal(game.id));
        grid.appendChild(card);
      }
    } catch (err) {
      grid.innerHTML = `<p class="hint">Could not load games: ${escapeHtml(err.message)}</p>`;
    }
  }

  // ---------- shared ledger renderer ----------
  function renderLedger(container, entries, { flash = false } = {}) {
    if (!entries.length) {
      container.innerHTML = '<p class="ledger-empty">No scores yet for this period — be the first!</p>';
      return;
    }
    container.innerHTML = '';
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'ledger-row' + (flash ? ' flash' : '');
      row.dataset.rank = String(entry.rank);
      const isYou = state.username && entry.username === state.username;
      row.innerHTML = `
        <span class="ledger-rank">${entry.rank}</span>
        <span class="ledger-name">${escapeHtml(entry.username)}${isYou ? '<span class="you-tag">you</span>' : ''}</span>
        <span class="ledger-score">
          <span class="points">${entry.points} pts</span>
          ${entry.rawFormatted ? `<span class="raw">${escapeHtml(entry.rawFormatted)}</span>` : ''}
        </span>`;
      container.appendChild(row);
    }
    if (flash) {
      setTimeout(() => container.querySelectorAll('.ledger-row.flash').forEach((r) => r.classList.remove('flash')), 700);
    }
  }

  // ---------- leaderboard tab ----------
  function populateScopeOptions(games) {
    const select = $('#lbScope');
    if (select.options.length > 0) return;
    const optGlobal = document.createElement('option');
    optGlobal.value = 'global';
    optGlobal.textContent = 'Global (all games)';
    select.appendChild(optGlobal);
    for (const game of games) {
      const opt = document.createElement('option');
      opt.value = game.id;
      opt.textContent = game.label;
      select.appendChild(opt);
    }
  }

  async function loadLeaderboard(liveUpdate = false) {
    try {
      populateScopeOptions(await ensureGamesLoaded());
    } catch { /* leaderboard can still render without the scope dropdown populated */ }
    const scope = $('#lbScope').value || 'global';
    const period = $('#lbPeriod').value;
    const table = $('#lbTable');
    if (!liveUpdate) table.innerHTML = '<p class="hint">Loading...</p>';
    try {
      const snapshot = await api(`/api/leaderboard/${encodeURIComponent(scope)}?period=${period}&limit=20`);
      renderLedger(table, snapshot.entries, { flash: liveUpdate });
      $('#lbLive').hidden = false;
    } catch (err) {
      table.innerHTML = `<p class="ledger-empty">${escapeHtml(err.message)}</p>`;
    }
  }

  function wireLeaderboardControls() {
    $('#lbScope').addEventListener('change', () => loadLeaderboard());
    $('#lbPeriod').addEventListener('change', () => loadLeaderboard());
  }

  // ---------- stats tab ----------
  async function loadStats() {
    const ranksEl = $('#myRanks');
    const historyEl = $('#myHistory');
    ranksEl.innerHTML = '<p class="hint">Loading...</p>';
    historyEl.innerHTML = '';
    try {
      const games = await ensureGamesLoaded();
      const scopes = [{ id: 'global', label: 'Global' }, ...games];
      const results = await Promise.all(
        scopes.map((s) => api(`/api/rank/${encodeURIComponent(s.id)}?period=alltime`).then((r) => Object.assign({}, r, { label: s.label })))
      );
      ranksEl.innerHTML = '';
      for (const r of results) {
        const card = document.createElement('div');
        card.className = 'rank-card';
        card.innerHTML = `
          <div class="label">${escapeHtml(r.label)}</div>
          <div class="value">${r.ranked ? `#${r.rank} <span class="of">of ${r.totalRanked}</span>` : '\u2014'}</div>`;
        ranksEl.appendChild(card);
      }

      const history = await api('/api/history?limit=15');
      if (!history.length) {
        historyEl.innerHTML = '<p class="ledger-empty">No scores submitted yet — play a game!</p>';
      } else {
        historyEl.innerHTML = '';
        for (const h of history) {
          const game = games.find((g) => g.id === h.game);
          const row = document.createElement('div');
          row.className = 'ledger-row';
          row.innerHTML = `
            <span class="ledger-rank">&#9670;</span>
            <span class="ledger-name">${escapeHtml(game ? game.label : h.game)}</span>
            <span class="ledger-score"><span class="points">${h.points} pts</span><span class="raw">${new Date(h.timestamp).toLocaleString()}</span></span>`;
          historyEl.appendChild(row);
        }
      }
    } catch (err) {
      ranksEl.innerHTML = `<p class="hint">${escapeHtml(err.message)}</p>`;
    }
  }

  // ---------- reports tab ----------
  async function loadReports() {
    const period = $('#repPeriod').value;
    const table = $('#repTable');
    table.innerHTML = '<p class="hint">Loading...</p>';
    try {
      const snapshot = await api(`/api/reports/top-players?period=${period}&limit=10`);
      renderLedger(table, snapshot.entries);
    } catch (err) {
      table.innerHTML = `<p class="ledger-empty">${escapeHtml(err.message)}</p>`;
    }
    loadReportHistory();
  }

  async function loadReportHistory() {
    const el = $('#repHistory');
    try {
      const history = await api('/api/reports/history?limit=10');
      if (!history.length) {
        el.innerHTML = '<p class="hint">No reports generated yet.</p>';
        return;
      }
      el.innerHTML = '';
      for (const report of history) {
        const details = document.createElement('details');
        details.className = 'report-item';
        const when = new Date(report.generatedAt).toLocaleString();
        details.innerHTML = `
          <summary><span>${when} \u2014 ${escapeHtml(report.period)}</span><span class="trigger-tag">${report.trigger}</span></summary>
          <div class="ledger"></div>`;
        renderLedger(details.querySelector('.ledger'), report.entries);
        el.appendChild(details);
      }
    } catch (err) {
      el.innerHTML = `<p class="hint">${escapeHtml(err.message)}</p>`;
    }
  }

  function wireReportsControls() {
    $('#repPeriod').addEventListener('change', loadReports);
    $('#genReport').addEventListener('click', async () => {
      try {
        await api('/api/reports/generate', { method: 'POST' });
        toast('Report generated', 'success');
        loadReports();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  // ---------- live updates ----------
  function connectSse() {
    if (state.es) return;
    state.es = new EventSource('/api/stream');
    state.es.addEventListener('leaderboard-update', () => {
      if (state.activeTab === 'leaderboard') loadLeaderboard(true);
    });
  }

  // ---------- boot ----------
  function boot() {
    renderAuthStatus();
    wireAuthForms();
    wireTabs();
    wireModal();
    wireLeaderboardControls();
    wireReportsControls();
    connectSse();
    showApp();
  }

  boot();
})();
