(() => {
  'use strict';
const TURNSTILE_SITE_KEY = '0x4AAAAAAG4IO7JZM8bN9FL0';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = { boards: [], board: '', sort: 'bumped', query: '', threadId: null, toastTimer: null, searchTimer: null };
  const boardInfo = id => state.boards.find(b => b.id === id) || { id, name: id, mark: '//' };
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const shortDate = raw => {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '';
    const delta = Math.max(0, Date.now() - date.getTime());
    if (delta < 60_000) return 'только что';
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} мин. назад`;
    if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} ч. назад`;
    return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  };
  const fullDate = raw => {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
let turnstileWidgetId = null;
let turnstilePending = null;
let turnstileToken = null;
let turnstileTokenAt = 0;

function getTurnstileToken() {
  if (turnstileToken && Date.now() - turnstileTokenAt < 240000) {
    const token = turnstileToken;
    turnstileToken = null;
    return Promise.resolve(token);
  }

  if (turnstilePending) return turnstilePending.promise;

  if (!window.turnstile) {
    return Promise.reject(new Error('Cloudflare ещё загружается. Попробуй снова.'));
  }

  let resolvePending;
  let rejectPending;
  const promise = new Promise((resolve, reject) => {
    resolvePending = resolve;
    rejectPending = reject;
  });

  turnstilePending = { promise, reject: rejectPending };

  try {
    if (turnstileWidgetId === null) {
      turnstileWidgetId = window.turnstile.render(
        '#turnstile-container',
        {
          sitekey: TURNSTILE_SITE_KEY,
          execution: 'execute',
          appearance: 'interaction-only',
          callback: token => {
            turnstileToken = token;
            turnstileTokenAt = Date.now();
            turnstilePending = null;
            resolvePending(token);
          },
          'error-callback': () => {
            turnstilePending = null;
            rejectPending(new Error('Ошибка проверки Cloudflare.'));
          },
          'expired-callback': () => {
            turnstileToken = null;
            turnstilePending = null;
            rejectPending(new Error('Проверка истекла. Попробуй снова.'));
          }
        }
      );
    }
    window.turnstile.execute(turnstileWidgetId);
  } catch (error) {
    turnstilePending = null;
    rejectPending(error);
  }

  return promise;
}

function prepareTurnstile() {
  if (turnstilePending) return;
  if (turnstileToken && Date.now() - turnstileTokenAt < 240000) return;
  turnstileToken = null;
  getTurnstileToken().catch(() => {});
}

async function api(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const protectedPost = method === 'POST' && (
    url === '/api/threads' ||
    url === '/api/reports' ||
    /^\/api\/threads\/\d+\/replies$/.test(url)
  );

  let body = options.body;
  let tokenUsed = false;

  try {
    if (protectedPost) {
      const token = await getTurnstileToken();
      const payload = JSON.parse(body || '{}');
      body = JSON.stringify({ ...payload, 'cf-turnstile-response': token });
      tokenUsed = true;
    }

    const response = await fetch(url, {
      ...options,
      body,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    let data;
    try { data = await response.json(); } catch { data = {}; }
    if (!response.ok) throw new Error(data.error || `Ошибка ${response.status}`);
    return data;
  } finally {
    if (tokenUsed && turnstileWidgetId !== null && window.turnstile) {
      window.turnstile.reset(turnstileWidgetId);
    }
  }
}

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
  }
  function setModal(id, visible) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = !visible;
    document.body.style.overflow = visible ? 'hidden' : '';
    if (visible && id === 'compose-modal') setTimeout(() => $('#compose-board').focus(), 40);
  }
  function renderBoards() {
    $('#board-nav').innerHTML = state.boards.map(board => `
      <button class="board-link ${state.board === board.id ? 'active' : ''}" data-board="${escapeHTML(board.id)}">
        <span class="board-mark">${escapeHTML(board.mark)}</span><span class="board-name">${escapeHTML(board.name)}</span><span class="board-count">${board.threads}</span>
      </button>`).join('');
    $('#compose-board').innerHTML = state.boards.map(board => `<option value="${escapeHTML(board.id)}">/${escapeHTML(board.id)}/ — ${escapeHTML(board.name)}</option>`).join('');
    updateNavState();
  }
  function updateNavState() {
    $$('.home-link').forEach(el => el.classList.toggle('active', !state.board && !state.threadId));
    $$('.board-link').forEach(el => el.classList.toggle('active', el.dataset.board === state.board && !state.threadId));
  }
  function setViewTitle() {
    const board = state.board ? boardInfo(state.board) : null;
    $('#section-title').innerHTML = board ? `/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}<span class="heading-period">.</span>` : 'Последние обсуждения<span class="heading-period">.</span>';
    $('.section-eyebrow').innerHTML = `<span class="eyebrow-dash"></span> ${board ? 'ДОСКА / ' + escapeHTML(board.id.toUpperCase()) : 'ОБЩИЙ ПОТОК'}`;
  }
  async function loadBoards() {
    state.boards = await api('/api/boards');
    renderBoards();
  }
  function threadCard(thread) {
    const board = boardInfo(thread.board);
    const excerpt = thread.last_reply || thread.body;
    return `<article class="thread-card" data-thread="${thread.id}" tabindex="0" role="button" aria-label="Открыть тему: ${escapeHTML(thread.title)}">
      <div class="thread-icon">${escapeHTML(board.mark)}</div>
      <div class="thread-main">
        <div class="thread-meta"><span class="thread-board">/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}</span><span class="meta-sep">·</span><span>АНОНИМ</span><span class="meta-sep">·</span><span>${escapeHTML(shortDate(thread.created_at))}</span></div>
        <h3 class="thread-title">${escapeHTML(thread.title)}</h3>
        <p class="thread-excerpt">${escapeHTML(excerpt)}</p>
        <div class="thread-stats"><span class="reply-stat"><svg viewBox="0 0 16 16"><path d="M2 3.5h12v8H7l-3.5 2v-2H2z"/></svg>${thread.replies_count} ответов</span><span>№ ${thread.id}</span></div>
      </div>
      <div class="thread-trailing"><span class="thread-time">${escapeHTML(shortDate(thread.bumped_at))}</span><span class="thread-open">↗</span></div>
    </article>`;
  }
  async function loadThreads() {
    if (state.threadId) return;
    setViewTitle();
    $('#feed').innerHTML = '<div class="loading-state"><span class="loader"></span> Загружаем обсуждения…</div>';
    const params = new URLSearchParams();
    if (state.board) params.set('board', state.board);
    if (state.query) params.set('q', state.query);
    params.set('sort', state.sort);
    try {
      const threads = await api(`/api/threads?${params}`);
      $('#thread-count').textContent = `${String(threads.length).padStart(2, '0')} ТЕМ В ЛЕНТЕ`;
      if (!threads.length) {
        $('#feed').innerHTML = `<div class="empty-state"><div class="empty-icon">✳</div><strong>${state.query ? 'Ничего не нашлось' : 'Здесь пока тихо'}</strong><p>${state.query ? 'Попробуй изменить поисковый запрос.' : 'Стань первым, кто начнёт разговор в этом разделе.'}</p>${state.query ? '' : '<button class="primary-button" id="empty-create">＋ Создать первую тему</button>'}</div>`;
        $('#empty-create')?.addEventListener('click', openComposer);
      } else {
        $('#feed').innerHTML = threads.map(threadCard).join('');
      }
      await loadBoards();
    } catch (error) {
      $('#feed').innerHTML = `<div class="error-state">Не удалось загрузить ленту: ${escapeHTML(error.message)}<br><button class="sort-button" id="retry-load">Повторить</button></div>`;
      $('#retry-load')?.addEventListener('click', loadThreads);
    }
  }
  function postCard(post, isOP = false, type = 'reply') {
    return `<article class="post-card">
      <div class="post-avatar">${isOP ? 'OP' : 'AN'}</div>
      <div class="post-content"><div class="post-head"><span class="post-author">Аноним</span>${isOP ? '<span class="op-badge">АВТОР ТЕМЫ</span>' : ''}<span class="post-date">${escapeHTML(fullDate(post.created_at))}</span></div>
      <div class="post-body">${escapeHTML(post.body)}</div>
      <div class="post-actions"><button class="report-button" data-report-type="${type}" data-report-id="${post.id}">⚑ Пожаловаться</button></div></div>
    </article>`;
  }
  async function openThread(id, updateHash = true) {
    state.threadId = Number(id);
    if (updateHash) history.pushState({ threadId: state.threadId }, '', `#thread/${state.threadId}`);
    updateNavState();
    $('#hero').hidden = true;
    $('.content-section').style.paddingTop = '0';
    $('.content-section').classList.add('detail-mode');
    $('#section-title').textContent = 'Обсуждение';
    $('#feed').innerHTML = '<div class="loading-state"><span class="loader"></span> Открываем тему…</div>';
    try {
      const data = await api(`/api/threads/${state.threadId}`);
      const thread = data.thread;
      state.board = thread.board;
      updateNavState();
      const board = boardInfo(thread.board);
      $('#thread-count').textContent = `ТЕМА № ${thread.id}`;
      $('#feed').innerHTML = `<section class="thread-view">
        <button class="back-link" id="back-to-feed">← НАЗАД К ОБСУЖДЕНИЯМ</button>
        <header class="detail-head"><div class="detail-board">/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}</div><h2>${escapeHTML(thread.title)}</h2><div class="detail-meta"><span>АНОНИМ</span><span>·</span><span>${escapeHTML(fullDate(thread.created_at))}</span><span>·</span><span>№ ${thread.id}</span></div></header>
        ${postCard({id:thread.id,body:thread.body,created_at:thread.created_at}, true, 'thread')}
        <div class="reply-heading">Ответы <span class="reply-count">(${data.replies.length})</span></div>
        <div id="reply-list">${data.replies.length ? data.replies.map(reply => postCard(reply, false, 'reply')).join('') : '<div class="detail-empty">Пока никто не ответил. Напиши первым.</div>'}</div>
        <form class="reply-form" id="reply-form"><label for="reply-body">ТВОЙ ОТВЕТ / АНОНИМНО</label><textarea id="reply-body" maxlength="3000" minlength="2" required placeholder="Добавь что-нибудь к разговору…"></textarea><div class="reply-form-foot"><span>до 3000 символов · без профиля</span><button class="primary-button" type="submit"><span>↗</span> Отправить</button></div><div class="form-error" id="reply-error" role="alert"></div></form>
      </section>`;
      $('#back-to-feed').addEventListener('click', backToFeed);
      $('#reply-form').addEventListener('submit', submitReply);
      prepareTurnstile();
    } catch (error) {
      $('#feed').innerHTML = `<div class="error-state">${escapeHTML(error.message)}<br><button class="sort-button" id="back-error">Вернуться к ленте</button></div>`;
      $('#back-error')?.addEventListener('click', backToFeed);
    }
  }
  function backToFeed(updateHash = true) {
    state.threadId = null;
    $('#hero').hidden = false;
    $('.content-section').style.paddingTop = '';
    $('.content-section').classList.remove('detail-mode');
    if (updateHash) history.pushState({}, '', state.board ? `#board/${state.board}` : '#home');
    updateNavState();
    loadThreads();
  }
  function openComposer() {
    if (!state.boards.length) return;
    $('#compose-board').value = state.board || state.boards[0].id;
    $('#compose-error').textContent = '';
    setModal('compose-modal', true);
    prepareTurnstile();
  }
  async function submitThread(event) {
    event.preventDefault();
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    $('#compose-error').textContent = '';
    try {
      const result = await api('/api/threads', { method: 'POST', body: JSON.stringify({ board: $('#compose-board').value, title: $('#compose-title-input').value, body: $('#compose-body').value }) });
      setModal('compose-modal', false);
      event.currentTarget.reset();
      showToast('Тема опубликована. Добро пожаловать в разговор.');
      state.board = '';
      state.query = '';
      $('#search-input').value = '';
      await loadBoards();
      await openThread(result.id);
    } catch (error) {
      $('#compose-error').textContent = error.message;
    } finally { button.disabled = false; }
  }
  async function submitReply(event) {
    event.preventDefault();
    const input = $('#reply-body');
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    $('#reply-error').textContent = '';
    try {
      await api(`/api/threads/${state.threadId}/replies`, { method: 'POST', body: JSON.stringify({ body: input.value }) });
      showToast('Ответ добавлен анонимно.');
      await openThread(state.threadId, false);
    } catch (error) { $('#reply-error').textContent = error.message; }
    finally { button.disabled = false; }
  }
  async function reportPost(type, id) {
    const reason = window.prompt('Почему ты жалуешься?\nНапример: спам, травля, угрозы, личные данные.');
    if (reason === null) return;
    try {
      await api('/api/reports', { method: 'POST', body: JSON.stringify({ type, id, reason: reason.trim() || 'Другое' }) });
      showToast('Жалоба отправлена модератору. Спасибо.');
    } catch (error) { showToast(error.message); }
  }
  function setBoard(board) {
    state.board = board;
    state.threadId = null;
    $('#hero').hidden = false;
    $('.content-section').style.paddingTop = '';
    $('.content-section').classList.remove('detail-mode');
    history.pushState({}, '', board ? `#board/${board}` : '#home');
    updateNavState();
    loadThreads();
  }
  function restoreHash() {
    const hash = location.hash;
    const thread = hash.match(/^#thread\/(\d+)$/);
    const board = hash.match(/^#board\/([a-z]+)$/);
    if (thread) openThread(Number(thread[1]), false);
    else {
      state.board = board && state.boards.some(b => b.id === board[1]) ? board[1] : '';
      state.threadId = null;
      $('#hero').hidden = false;
      $('.content-section').style.paddingTop = '';
      $('.content-section').classList.remove('detail-mode');
      loadThreads();
    }
  }
  document.addEventListener('click', event => {
    const board = event.target.closest('[data-board]');
    if (board) { setBoard(board.dataset.board); return; }
    const thread = event.target.closest('[data-thread]');
    if (thread) { openThread(thread.dataset.thread); return; }
    const report = event.target.closest('[data-report-type]');
    if (report) { reportPost(report.dataset.reportType, Number(report.dataset.reportId)); return; }
    const close = event.target.closest('[data-close]');
    if (close) setModal(close.dataset.close, false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { setModal('compose-modal', false); setModal('info-modal', false); }
    if (event.key === '/' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) { event.preventDefault(); $('#search-input').focus(); }
    if (event.key === 'Enter' && event.target.matches('[data-thread]')) openThread(event.target.dataset.thread);
  });
  $('.brand').addEventListener('click', event => { event.preventDefault(); setBoard(''); });
  $('#new-thread-button').addEventListener('click', openComposer);
  $('#compose-form').addEventListener('submit', submitThread);
  $('#about-button').addEventListener('click', () => setModal('info-modal', true));
  $('#rules-button').addEventListener('click', () => setModal('info-modal', true));
  $('#refresh-button').addEventListener('click', () => state.threadId ? openThread(state.threadId, false) : loadThreads());
  $('#search-input').addEventListener('input', event => {
    clearTimeout(state.searchTimer);
    state.query = event.target.value.trim();
    state.searchTimer = setTimeout(loadThreads, 260);
  });
  $$('.sort-button[data-sort]').forEach(button => button.addEventListener('click', () => {
    state.sort = button.dataset.sort;
    $$('.sort-button[data-sort]').forEach(el => el.classList.toggle('active', el === button));
    loadThreads();
  }));
  window.addEventListener('popstate', restoreHash);
  // Refresh the shared feed periodically so other visitors' new posts appear without a manual reload.
  setInterval(() => { if (!state.threadId && $('#compose-modal').hidden) loadThreads(); }, 30000);
  window.addEventListener('hashchange', () => { if (!state.threadId && location.hash.startsWith('#thread/')) restoreHash(); });
  (async () => {
    try { await loadBoards(); restoreHash(); }
    catch (error) { $('#feed').innerHTML = `<div class="error-state">Сервер пока недоступен: ${escapeHTML(error.message)}. Запусти server.py и обнови страницу.</div>`; }
  })();
})();
