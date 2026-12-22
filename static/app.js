(() => {
  'use strict';
const TURNSTILE_SITE_KEY = '0x4AAAAAAG4IO7JZM8bN9FL0';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  function getSessionIdentity() {
    const key = 'faceless-session-v1';
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (saved && /^\d{4}$/.test(saved.id) &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved.token)) {
        return saved;
      }
    } catch {}
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    const identity = {
      id: String(bytes[0] % 10000).padStart(4, '0'),
      token: crypto.randomUUID()
    };
    try { sessionStorage.setItem(key, JSON.stringify(identity)); } catch {}
    return identity;
  }
  const sessionIdentity = getSessionIdentity();
  const state = { boards: [], board: '', sort: 'bumped', query: '', threadId: null, threadData: null, replyTo: null, toastTimer: null, searchTimer: null };
  const savedLanguage = localStorage.getItem('faceless-language');
  const language = { current: ['en', 'pl', 'ru'].includes(savedLanguage) ? savedLanguage : 'en' };
  const translations = {
    en: {
      latest:'Latest discussions', general:'GENERAL FEED', board:'BOARD', loading:'Loading discussions…',
      topics:'TOPICS IN FEED', nothing:'Nothing found', quiet:'It’s quiet here for now',
      searchHint:'Try changing your search.', first:'Be the first to start a conversation here.',
      createFirst:'＋ Create the first topic', retry:'Retry', loadError:'Could not load the feed:',
      anonymous:'ANONYMOUS', replies:'replies', discussion:'Discussion', opening:'Opening topic…',
      back:'← BACK TO DISCUSSIONS', author:'TOPIC AUTHOR', answers:'Replies',
      noReplies:'No replies yet. Be the first to write one.', yourReply:'YOUR REPLY / ANONYMOUS',
      replyHint:'Add something to the conversation…', chars:'up to 3000 characters · no profile',
      send:'Send', report:'⚑ Report', backFeed:'Back to feed',
      posted:'Topic published. Welcome to the conversation.', promptReport:'Why are you reporting this?\\nFor example: spam, harassment, threats, personal information.', authorName:'Anonymous', reply:'↩ Reply', replyingTo:'REPLYING TO', cancelReply:'Cancel', serverUnavailable:'Server unavailable:', replyAdded:'Reply added anonymously.',
      reportPrompt:'Why are you reporting this?\nFor example: spam, harassment, threats, personal information.',
      other:'Other', reportSent:'Report sent to moderation. Thank you.',
      justNow:'just now', minutes:'min. ago', hours:'hr. ago',
      board_b:'General', board_tech:'Technology', board_games:'Games',
      board_media:'Media', board_random:'Miscellaneous',
      serverError:'The server is unavailable right now. Start server.py and refresh the page.', cloudflareLoading:'Cloudflare is still loading. Please try again.', cloudflareError:'Cloudflare verification failed.', cloudflareExpired:'Verification expired. Please try again.', httpError:'Error'
    },
    pl: {
      latest:'Najnowsze dyskusje', general:'GŁÓWNY STRUMIEŃ', board:'DZIAŁ', loading:'Ładowanie dyskusji…',
      topics:'TEMATÓW W STRUMIENIU', nothing:'Nic nie znaleziono', quiet:'Na razie jest tu cicho',
      searchHint:'Spróbuj zmienić wyszukiwaną frazę.', first:'Rozpocznij pierwszą rozmowę w tym dziale.',
      createFirst:'＋ Utwórz pierwszy temat', retry:'Ponów', loadError:'Nie udało się załadować dyskusji:',
      anonymous:'ANONIM', replies:'odpowiedzi', discussion:'Dyskusja', opening:'Otwieranie tematu…',
      back:'← WRÓĆ DO DYSKUSJI', author:'AUTOR TEMATU', answers:'Odpowiedzi',
      noReplies:'Nikt jeszcze nie odpowiedział. Napisz pierwszy.', yourReply:'TWOJA ODPOWIEDŹ / ANONIMOWO',
      replyHint:'Dodaj coś do rozmowy…', chars:'do 3000 znaków · bez profilu',
      send:'Wyślij', report:'⚑ Zgłoś', backFeed:'Wróć do dyskusji',
      posted:'Temat opublikowany. Dołącz do rozmowy.', promptReport:'Dlaczego zgłaszasz ten wpis?\\nNa przykład: spam, nękanie, groźby, dane osobowe.', authorName:'Anonim', reply:'↩ Odpowiedz', replyingTo:'ODPOWIEDŹ DO', cancelReply:'Anuluj', serverUnavailable:'Serwer jest niedostępny:', replyAdded:'Dodano anonimową odpowiedź.',
      reportPrompt:'Dlaczego zgłaszasz ten wpis?\nNa przykład: spam, nękanie, groźby, dane osobowe.',
      other:'Inne', reportSent:'Zgłoszenie wysłane do moderacji. Dziękujemy.',
      justNow:'przed chwilą', minutes:'min temu', hours:'godz. temu',
      board_b:'Ogólny', board_tech:'Technologia', board_games:'Gry',
      board_media:'Media', board_random:'Różne',
      serverError:'Serwer jest teraz niedostępny. Uruchom server.py i odśwież stronę.', cloudflareLoading:'Cloudflare nadal się ładuje. Spróbuj ponownie.', cloudflareError:'Weryfikacja Cloudflare nie powiodła się.', cloudflareExpired:'Weryfikacja wygasła. Spróbuj ponownie.', httpError:'Błąd'
    },
    ru: {
      latest:'Последние обсуждения', general:'ОБЩИЙ ПОТОК', board:'ДОСКА', loading:'Загружаем обсуждения…',
      topics:'ТЕМ В ЛЕНТЕ', nothing:'Ничего не нашлось', quiet:'Здесь пока тихо',
      searchHint:'Попробуй изменить поисковый запрос.', first:'Стань первым, кто начнёт разговор в этом разделе.',
      createFirst:'＋ Создать первую тему', retry:'Повторить', loadError:'Не удалось загрузить ленту:',
      anonymous:'АНОНИМ', replies:'ответов', discussion:'Обсуждение', opening:'Открываем тему…',
      back:'← НАЗАД К ОБСУЖДЕНИЯМ', author:'АВТОР ТЕМЫ', answers:'Ответы',
      noReplies:'Пока нет ответов. Стань первым, кто напишет.', yourReply:'ТВОЙ ОТВЕТ / АНОНИМНО',
      replyHint:'Добавь что-нибудь к разговору…', chars:'до 3000 символов · без профиля',
      send:'Отправить', report:'⚑ Пожаловаться', backFeed:'Вернуться к ленте',
      posted:'Тема опубликована. Добро пожаловать в разговор.', promptReport:'Почему ты жалуешься?\\nНапример: спам, травля, угрозы, личные данные.', authorName:'Аноним', reply:'↩ Ответить', replyingTo:'ОТВЕТ НА', cancelReply:'Отмена', serverUnavailable:'Сервер пока недоступен:', replyAdded:'Ответ добавлен анонимно.',
      reportPrompt:'Почему ты жалуешься?\nНапример: спам, травля, угрозы, личные данные.',
      other:'Другое', reportSent:'Жалоба отправлена модератору. Спасибо.',
      justNow:'только что', minutes:'мин. назад', hours:'ч. назад',
      board_b:'Общий', board_tech:'Технологии', board_games:'Игры',
      board_media:'Медиа', board_random:'Разное',
      serverError:'Сервер пока недоступен. Запусти server.py и обнови страницу.', cloudflareLoading:'Cloudflare ещё загружается. Попробуй снова.', cloudflareError:'Ошибка проверки Cloudflare.', cloudflareExpired:'Проверка истекла. Попробуй снова.', httpError:'Ошибка'
    }
  };
  const t = key => translations[language.current][key] || translations.en[key] || key;

  const pageText = {
    en: {
      network:"NETWORK OPEN", online:"anonymous · no accounts", privacy:"NO REGISTRATION",
      about:"About", space:"SPACE", all:"All discussions", boards:"BOARDS",
      sideTitle:"Your words leave a trace?", sideText:"No name, email or profile needed. Speak anonymously.",
      publication:"PUBLICATION OPEN", made:"MADE FOR WORDS",
      eyebrow:"A PLACE WITHOUT NAMES", heroTitle:"Speak freely.<br><em>Stay yourself.</em>",
      heroText:"Anonymous discussions without accounts or unnecessary questions.<br class=\"desktop-break\"> One thought can start a big conversation.",
      create:"＋ Create a topic", noRegistration:"No registration required", boardCount:"BOARDS",
      sort:"SORT BY", active:"Active", newest:"Newest",
      feedEnd:"END OF FEED — BEGINNING OF SOMETHING NEW", refresh:"Refresh ↻",
      footer:"WRITE. READ. NO INTRODUCTIONS NEEDED.", rules:"COMMUNITY RULES ↗",
      composeKicker:"NEW POST / 001", composeTitle:"Start a conversation",
      composeIntro:"No name. No profile. Just what you want to say.",
      boardLabel:"BOARD", titleLabel:"TITLE", titleHint:"What shall we talk about?",
      messageLabel:"MESSAGE", chars:"up to 4000 characters", bodyHint:"Write what you think…",
      anonymousPost:"PUBLISHED ANONYMOUSLY", publish:"Publish",
      infoKicker:"A NOTE ABOUT THIS SPACE", infoTitle:"Anonymity —<br><em>not a free pass.</em>",
      infoText:"Faceless is an open anonymous community. Read and write without registration, a name, email or profile. Posts do not reveal the author's identity.",
      rule1:"Do not include personal information — yours or anyone else's.",
      rule2:"Threats, harassment, illegal content and disclosure of private information are prohibited.",
      rule3:"The Report button sends a post to moderation.",
      privacyNote:"IP addresses are not stored in the post database. For spam protection, an address is temporarily used in server memory and is not saved.",
      understood:"Understood", close:"Close", languageTitle:"Choose your language",
      languageDescription:"Select the language you want to use."
    },
    pl: {
      network:"SIEĆ OTWARTA", online:"anonimowo · bez kont", privacy:"BEZ REJESTRACJI",
      about:"O forum", space:"PRZESTRZEŃ", all:"Wszystkie dyskusje", boards:"DZIAŁY",
      sideTitle:"Twoje słowa zostawiają ślad?", sideText:"Nie potrzebujesz imienia, e-maila ani profilu. Pisz anonimowo.",
      publication:"PUBLIKOWANIE OTWARTE", made:"STWORZONE DLA SŁÓW",
      eyebrow:"MIEJSCE BEZ IMION", heroTitle:"Mów swobodnie.<br><em>Pozostań sobą.</em>",
      heroText:"Anonimowe dyskusje bez kont i zbędnych pytań.<br class=\"desktop-break\"> Jedna myśl może rozpocząć wielką rozmowę.",
      create:"＋ Utwórz temat", noRegistration:"Bez rejestracji", boardCount:"DZIAŁÓW",
      sort:"SORTOWANIE", active:"Aktywne", newest:"Najnowsze",
      feedEnd:"KONIEC STRUMIENIA — POCZĄTEK CZEGOŚ NOWEGO", refresh:"Odśwież ↻",
      footer:"PISZ. CZYTAJ. NIE MUSISZ SIĘ PRZEDSTAWIAĆ.", rules:"ZASADY SPOŁECZNOŚCI ↗",
      composeKicker:"NOWY WPIS / 001", composeTitle:"Rozpocznij rozmowę",
      composeIntro:"Bez imienia. Bez profilu. Po prostu napisz, co chcesz.",
      boardLabel:"DZIAŁ", titleLabel:"TYTUŁ", titleHint:"O czym porozmawiamy?",
      messageLabel:"WIADOMOŚĆ", chars:"do 4000 znaków", bodyHint:"Napisz, co myślisz…",
      anonymousPost:"OPUBLIKOWANO ANONIMOWO", publish:"Opublikuj",
      infoKicker:"KILKA SŁÓW O TEJ PRZESTRZENI", infoTitle:"Anonimowość —<br><em>to nie przyzwolenie na wszystko.</em>",
      infoText:"Faceless to otwarta anonimowa społeczność. Możesz czytać i pisać bez rejestracji, imienia, e-maila i profilu. Publikacje nie ujawniają tożsamości autora.",
      rule1:"Nie podawaj danych osobowych — swoich ani cudzych.",
      rule2:"Zabronione są groźby, nękanie, nielegalne treści i ujawnianie prywatnych danych.",
      rule3:"Przycisk Zgłoś wysyła publikację do moderacji.",
      privacyNote:"Adresy IP nie są zapisywane w bazie publikacji. W celu ochrony przed spamem adres jest tymczasowo używany w pamięci serwera i nie jest zapisywany.",
      understood:"Rozumiem", close:"Zamknij", languageTitle:"Wybierz język",
      languageDescription:"Wybierz język, którego chcesz używać."
    },
    ru: {
      network:"СЕТЬ ОТКРЫТА", online:"анонимно · без аккаунтов", privacy:"БЕЗ РЕГИСТРАЦИИ",
      about:"О форуме", space:"ПРОСТРАНСТВО", all:"Все обсуждения", boards:"ДОСКИ",
      sideTitle:"Твои слова — твой след?", sideText:"Здесь не нужны имя, почта или профиль. Пиши от лица анонима.",
      publication:"ПУБЛИКАЦИЯ ОТКРЫТА", made:"СДЕЛАНО ДЛЯ СЛОВ",
      eyebrow:"МЕСТО БЕЗ ИМЁН", heroTitle:"Говори свободно.<br><em>Оставайся собой.</em>",
      heroText:"Анонимные обсуждения без аккаунтов и лишних вопросов.<br class=\"desktop-break\"> Одна мысль может начать большой разговор.",
      create:"＋ Создать тему", noRegistration:"Никакой регистрации", boardCount:"ДОСОК",
      sort:"СОРТИРОВКА", active:"Активные", newest:"Новые",
      feedEnd:"КОНЕЦ ЛЕНТЫ — НАЧАЛО ЧЕГО-ТО НОВОГО", refresh:"Обновить ↻",
      footer:"ПИШИ. ЧИТАЙ. НЕ НУЖНО ПРЕДСТАВЛЯТЬСЯ.", rules:"ПРАВИЛА СООБЩЕСТВА ↗",
      composeKicker:"НОВАЯ ПУБЛИКАЦИЯ / 001", composeTitle:"Начни разговор",
      composeIntro:"Без имени. Без профиля. Просто то, что хочется сказать.",
      boardLabel:"ДОСКА", titleLabel:"ЗАГОЛОВОК", titleHint:"О чём поговорим?",
      messageLabel:"СООБЩЕНИЕ", chars:"до 4000 символов", bodyHint:"Напиши свою мысль…",
      anonymousPost:"ПУБЛИКУЕТСЯ КАК АНОНИМ", publish:"Опубликовать",
      infoKicker:"КОРОТКО О ПРОСТРАНСТВЕ", infoTitle:"Анонимность —<br><em>не вседозволенность.</em>",
      infoText:"Faceless — открытое анонимное сообщество. Читать и писать можно без регистрации, имени, почты и профиля. Публикации не показывают личность автора.",
      rule1:"Не указывай в сообщениях личные данные — свои или чужие.",
      rule2:"Запрещены угрозы, травля, незаконный контент и публикация чужих приватных данных.",
      rule3:"Кнопка «Пожаловаться» отправляет публикацию на модерацию.",
      privacyNote:"IP-адрес не записывается в базу публикаций. Для защиты от спама адрес временно используется в оперативной памяти сервера и не сохраняется.",
      understood:"Понятно", close:"Закрыть", languageTitle:"Выбери язык",
      languageDescription:"Выбери язык, на котором хочешь пользоваться сайтом."
    }
  };

  function applyPageLanguage() {
    const c = pageText[language.current];
    const put = (selector, value, html = false) => {
      const el = $(selector);
      if (el) html ? el.innerHTML = value : el.textContent = value;
    };
    put('.topbar-center span:nth-child(2)', c.network);
    put('#online-label', c.online);
    const privacy = $('.privacy-pill');
    if (privacy) privacy.lastChild.textContent = ' ' + c.privacy;
    put('#about-button', '?');
    $('#about-button')?.setAttribute('title', c.about);
    $('#about-button')?.setAttribute('aria-label', c.about);
    put('.sidebar > .sidebar-label', c.space);
    put('.home-link span:nth-child(2)', c.all);
    put('.boards-label', c.boards + ' <span class="label-line"></span>', true);
    $('#board-nav')?.setAttribute('aria-label', c.boards);
    put('.side-card-title', c.sideTitle);
    put('.side-card p', c.sideText);
    put('.side-card-foot', '<span class="tiny-dot"></span> ' + c.publication, true);
    put('.sidebar-bottom span:last-child', c.made);
    put('.hero .eyebrow', '<span class="eyebrow-dash"></span> ' + c.eyebrow, true);
    put('.hero h1', c.heroTitle, true);
    put('.hero-copy > p', c.heroText, true);
    put('#new-thread-button', c.create);
    put('.hero-note', '<span class="keyboard-key">⌘</span> ' + c.noRegistration, true);
    put('.hero-index span:last-child', '05 ' + c.boardCount);
    put('.sort-label', c.sort);
    put('[data-sort="bumped"]', c.active);
    put('[data-sort="new"]', c.newest);
    const search = $('#search-input');
    if (search) search.placeholder = t('searchHint');
    put('.feed-footer > span:nth-child(2)', c.feedEnd);
    put('#refresh-button', c.refresh);
    put('.main-footer span:nth-child(2)', c.footer);
    put('#rules-button', c.rules);
    put('.compose-modal .modal-kicker', c.composeKicker);
    put('#compose-title', c.composeTitle + '<span class="heading-period">.</span>', true);
    put('.compose-modal .modal-intro', c.composeIntro);
    put('label[for="compose-board"]', c.boardLabel);
    put('label[for="compose-title-input"]', c.titleLabel);
    put('label[for="compose-body"]', c.messageLabel);
    if ($('#compose-title-input')) $('#compose-title-input').placeholder = c.titleHint;
    if ($('#compose-body')) $('#compose-body').placeholder = c.bodyHint;
    put('.field-hint', c.chars);
    put('.anonymous-indicator', '<span class="tiny-dot"></span> ' + c.anonymousPost, true);
    put('#compose-form button[type="submit"]', '<span>↗</span> ' + c.publish, true);
    put('.info-modal .modal-kicker', c.infoKicker);
    put('#info-title', c.infoTitle, true);
    put('.info-modal > p', c.infoText);
    $$('.info-points > div span').forEach((el, i) => el.textContent = [c.rule1,c.rule2,c.rule3][i]);
    put('.privacy-note > span:last-child', c.privacyNote);
    put('.info-modal [data-close="info-modal"]', c.understood);
    $$('.close-button').forEach(el => el.setAttribute('aria-label', c.close));
    put('#language-heading', c.languageTitle);
    put('#language-description', c.languageDescription);
    put('#language-button', language.current.toUpperCase());
    document.documentElement.lang = language.current;
    document.title = 'Faceless — ' + ({en:'anonymous community',pl:'anonimowa społeczność',ru:'анонимное сообщество'})[language.current];
  }

  function showLanguageOverlay() {
    $('#language-overlay').hidden = false;
  }

  function chooseLanguage(code) {
    if (!['en','pl','ru'].includes(code)) return;
    language.current = code;
    localStorage.setItem('faceless-language', code);
    applyPageLanguage();
    renderBoards();
    if (state.threadId) openThread(state.threadId, false);
    else loadThreads();
    $('#language-overlay').hidden = true;
  }

  $('#language-button').addEventListener('click', showLanguageOverlay);
  $$('[data-language]').forEach(button => {
    button.addEventListener('click', () => chooseLanguage(button.dataset.language));
  });
  applyPageLanguage();
  if (!savedLanguage || !['en','pl','ru'].includes(savedLanguage)) showLanguageOverlay();

  const locale = () => ({ en:'en-GB', pl:'pl-PL', ru:'ru-RU' })[language.current];
  const boardInfo = id => {
    const board = state.boards.find(item => item.id === id);
    return board ? { ...board, name: t('board_' + id) } : { id, name: id, mark: '//' };
  };
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const shortDate = raw => {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '';
    const delta = Math.max(0, Date.now() - date.getTime());
    if (delta < 60_000) return t('justNow');
    if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} ${t('minutes')}`;
    if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} ${t('hours')}`;
    return date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  };
  const fullDate = raw => {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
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
    return Promise.reject(new Error(t('cloudflareLoading')));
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
            rejectPending(new Error(t('cloudflareError')));
          },
          'expired-callback': () => {
            turnstileToken = null;
            turnstilePending = null;
            rejectPending(new Error(t('cloudflareExpired')));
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
    if (!response.ok) throw new Error(data.error || `${t('httpError')} ${response.status}`);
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
    $('#board-nav').innerHTML = state.boards.map(board => {
      const translated = boardInfo(board.id);
      return `
      <button class="board-link ${state.board === board.id ? 'active' : ''}" data-board="${escapeHTML(board.id)}">
        <span class="board-mark">${escapeHTML(board.mark)}</span><span class="board-name">${escapeHTML(translated.name)}</span><span class="board-count">${board.threads}</span>
      </button>`;
    }).join('');
    $('#compose-board').innerHTML = state.boards.map(board => `<option value="${escapeHTML(board.id)}">/${escapeHTML(board.id)}/ — ${escapeHTML(boardInfo(board.id).name)}</option>`).join('');
    updateNavState();
  }
  function updateNavState() {
    $$('.home-link').forEach(el => el.classList.toggle('active', !state.board && !state.threadId));
    $$('.board-link').forEach(el => el.classList.toggle('active', el.dataset.board === state.board && !state.threadId));
  }
  function setViewTitle() {
    const board = state.board ? boardInfo(state.board) : null;
    $('#section-title').innerHTML = board ? `/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}<span class="heading-period">.</span>` : t('latest') + '<span class="heading-period">.</span>';
    $('.section-eyebrow').innerHTML = `<span class="eyebrow-dash"></span> ${board ? t('board') + ' / ' + escapeHTML(board.id.toUpperCase()) : t('general')}`;
  }
  async function loadBoards() {
    state.boards = await api('/api/boards');
    renderBoards();
  }
  function authorLabel(post) {
    return post.author_id ? `${t('authorName')} #${escapeHTML(post.author_id)}` : t('authorName');
  }
  function threadCard(thread) {
    const board = boardInfo(thread.board);
    const excerpt = thread.last_reply || thread.body;
    return `<article class="thread-card" data-thread="${thread.id}" tabindex="0" role="button" aria-label="${t("discussion")}: ${escapeHTML(thread.title)}">
      <div class="thread-icon">${escapeHTML(board.mark)}</div>
      <div class="thread-main">
        <div class="thread-meta"><span class="thread-board">/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}</span><span class="meta-sep">·</span><span>${authorLabel(thread)}</span><span class="meta-sep">·</span><span>${escapeHTML(shortDate(thread.created_at))}</span></div>
        <h3 class="thread-title">${escapeHTML(thread.title)}</h3>
        <p class="thread-excerpt">${escapeHTML(excerpt)}</p>
        <div class="thread-stats"><span class="reply-stat"><svg viewBox="0 0 16 16"><path d="M2 3.5h12v8H7l-3.5 2v-2H2z"/></svg>${thread.replies_count} ${t("replies")}</span><span>№ ${thread.id}</span></div>
      </div>
      <div class="thread-trailing"><span class="thread-time">${escapeHTML(shortDate(thread.bumped_at))}</span><span class="thread-open">↗</span></div>
    </article>`;
  }
  async function loadThreads() {
    if (state.threadId) return;
    setViewTitle();
    $('#feed').innerHTML = `<div class="loading-state"><span class="loader"></span> ${t('loading')}</div>`;
    const params = new URLSearchParams();
    if (state.board) params.set('board', state.board);
    if (state.query) params.set('q', state.query);
    params.set('sort', state.sort);
    try {
      const threads = await api(`/api/threads?${params}`);
      $('#thread-count').textContent = `${String(threads.length).padStart(2, '0')} ${t('topics')}`;
      if (!threads.length) {
        $('#feed').innerHTML = `<div class="empty-state"><div class="empty-icon">✳</div><strong>${state.query ? t('nothing') : t('quiet')}</strong><p>${state.query ? t('searchHint') : t('first')}</p>${state.query ? '' : `<button class="primary-button" id="empty-create">${t('createFirst')}</button>`}</div>`;
        $('#empty-create')?.addEventListener('click', openComposer);
      } else {
        $('#feed').innerHTML = threads.map(threadCard).join('');
      }
      await loadBoards();
    } catch (error) {
      $('#feed').innerHTML = `<div class="error-state">${t('loadError')} ${escapeHTML(error.message)}<br><button class="sort-button" id="retry-load">${t('retry')}</button></div>`;
      $('#retry-load')?.addEventListener('click', loadThreads);
    }
  }
  function postCard(post, isOP = false, type = 'reply') {
    const quote = !isOP && (post.reply_to_thread || post.reply_to_id)
      ? `<div class="post-quote"><span>${t('replyingTo')} · ${escapeHTML(post.reply_to_author_id ? `${t('authorName')} #${post.reply_to_author_id}` : t('authorName'))}</span><p>${escapeHTML(post.reply_to_body || '')}</p></div>`
      : '';
    return `<article class="post-card">
      <div class="post-avatar">${isOP ? 'OP' : 'AN'}</div>
      <div class="post-content"><div class="post-head"><span class="post-author">${authorLabel(post)}</span>${isOP ? `<span class="op-badge">${t('author')}</span>` : ''}<span class="post-date">${escapeHTML(fullDate(post.created_at))}</span></div>
      ${quote}<div class="post-body">${escapeHTML(post.body)}</div>
      <div class="post-actions"><button class="reply-button" data-reply-type="${type}" data-reply-id="${post.id}">${t('reply')}</button><button class="report-button" data-report-type="${type}" data-report-id="${post.id}">${t('report')}</button></div></div>
    </article>`;
  }
  async function openThread(id, updateHash = true) {
    state.threadId = Number(id);
    if (updateHash) history.pushState({ threadId: state.threadId }, '', `#thread/${state.threadId}`);
    updateNavState();
    $('#hero').hidden = true;
    $('.content-section').style.paddingTop = '0';
    $('.content-section').classList.add('detail-mode');
    $('#section-title').textContent = t('discussion');
    $('#feed').innerHTML = `<div class="loading-state"><span class="loader"></span> ${t('opening')}</div>`;
    try {
      const data = await api(`/api/threads/${state.threadId}`);
      const thread = data.thread;
      state.threadData = data;
      state.replyTo = null;
      state.board = thread.board;
      updateNavState();
      const board = boardInfo(thread.board);
      $('#thread-count').textContent = `${t('discussion').toUpperCase()} № ${thread.id}`;
      $('#feed').innerHTML = `<section class="thread-view">
        <button class="back-link" id="back-to-feed">${t('back')}</button>
        <header class="detail-head"><div class="detail-board">/${escapeHTML(board.id)}/ ${escapeHTML(board.name)}</div><h2>${escapeHTML(thread.title)}</h2><div class="detail-meta"><span>${authorLabel(thread)}</span><span>·</span><span>${escapeHTML(fullDate(thread.created_at))}</span><span>·</span><span>№ ${thread.id}</span></div></header>
        ${postCard({id:thread.id,body:thread.body,created_at:thread.created_at,author_id:thread.author_id}, true, 'thread')}
        <div class="reply-heading">${t('answers')} <span class="reply-count">(${data.replies.length})</span></div>
        <div id="reply-list">${data.replies.length ? data.replies.map(reply => postCard(reply, false, 'reply')).join('') : `<div class="detail-empty">${t('noReplies')}</div>`}</div>
        <form class="reply-form" id="reply-form"><div id="reply-quote-editor" class="reply-quote-editor" hidden></div><label for="reply-body">${t('yourReply')}</label><textarea id="reply-body" maxlength="3000" minlength="2" required placeholder="${t("replyHint")}"></textarea><div class="reply-form-foot"><span>${t('chars')}</span><button class="primary-button" type="submit"><span>↗</span> ${t('send')}</button></div><div class="form-error" id="reply-error" role="alert"></div></form>
      </section>`;
      $('#back-to-feed').addEventListener('click', backToFeed);
      $('#reply-form').addEventListener('submit', submitReply);
      prepareTurnstile();
    } catch (error) {
      $('#feed').innerHTML = `<div class="error-state">${escapeHTML(error.message)}<br><button class="sort-button" id="back-error">${t('backFeed')}</button></div>`;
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
      const result = await api('/api/threads', { method: 'POST', body: JSON.stringify({ board: $('#compose-board').value, title: $('#compose-title-input').value, body: $('#compose-body').value, author_id: sessionIdentity.id, author_session_id: sessionIdentity.token }) });
      setModal('compose-modal', false);
      event.currentTarget.reset();
      showToast(t('posted'));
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
      await api(`/api/threads/${state.threadId}/replies`, { method: 'POST', body: JSON.stringify({ body: input.value, author_id: sessionIdentity.id, author_session_id: sessionIdentity.token, reply_to_id: state.replyTo && !state.replyTo.isThread ? state.replyTo.id : null, reply_to_thread: !!(state.replyTo && state.replyTo.isThread) }) });
      showToast(t('replyAdded'));
      state.replyTo = null;
      await openThread(state.threadId, false);
    } catch (error) { $('#reply-error').textContent = error.message; }
    finally { button.disabled = false; }
  }
  async function reportPost(type, id) {
    const reason = window.prompt(t('promptReport'));
    if (reason === null) return;
    try {
      await api('/api/reports', { method: 'POST', body: JSON.stringify({ type, id, reason: reason.trim() || t('other') }) });
      showToast(t('reportSent'));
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
    const cancelReply = event.target.closest('[data-cancel-reply]');
    if (cancelReply) {
      state.replyTo = null;
      $('#reply-quote-editor').hidden = true;
      $('#reply-quote-editor').innerHTML = '';
      return;
    }
    const replyButton = event.target.closest('[data-reply-type]');
    if (replyButton) {
      if (!state.threadData) return;
      const isThread = replyButton.dataset.replyType === 'thread';
      const target = isThread
        ? state.threadData.thread
        : state.threadData.replies.find(item => Number(item.id) === Number(replyButton.dataset.replyId));
      if (!target) return;
      state.replyTo = { id: Number(target.id), isThread, body: target.body, author: authorLabel(target) };
      const editor = $('#reply-quote-editor');
      editor.innerHTML = `<div class="reply-quote-editor-head">${t('replyingTo')} · ${escapeHTML(state.replyTo.author)}<button type="button" data-cancel-reply>${t('cancelReply')}</button></div><p>${escapeHTML(target.body)}</p>`;
      editor.hidden = false;
      $('#reply-body').focus();
      return;
    }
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
    catch (error) { $('#feed').innerHTML = `<div class="error-state">${t('serverUnavailable')} ${escapeHTML(error.message)}</div>`; }
  })();
})();
