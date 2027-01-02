// Общее для страниц сайта: верхнее меню и набор иконок.
// Подключается синхронно в начале <body>, сразу после core.js: <script src="core/core.js?v=3"></script><script src="core/site.js?v=41"></script> — меню появляется сразу, без мигания.
// Иконки — SVG вместо эмодзи: эмодзи на каждом устройстве рисуются по-своему и ломают дизайн.
// В разметке: <svg class="ic"><use href="#i-film"></use></svg>, в скриптах: icon('film').
// ===== Разделы сайта (модули) и профиль стримера =====
// Какие разделы включены и как они зовутся в меню — data/modules.json (админка → «Разделы»).
// Профиль — ключи streamer_* и site_season в data/config.json (админка → «Настройки»).
// Чтобы меню и тема появлялись сразу, последний известный вид хранится в браузере (localStorage 'hof-site'),
// свежие файлы догружаются следом; если что-то поменялось — меню перерисуется само.
// Выключенный раздел: пропадает из меню, ссылки на него прячутся на всех страницах,
// а его страница показывает «Раздел закрыт». Главная и админка не выключаются.
// Для страниц:
//   siteModules.pageOn('movies.html') — страница открыта?  siteModules.on('movies') — то же по id раздела
//   siteModules.list() — разделы по порядку; siteModules.ready — промис свежих данных; siteModules.onChange(fn)
//   siteModules.isPrivate(m) — раздел «только для меня»; siteModules.streamer() — этот браузер вошёл (токен или код)
//   siteModules.inMenu(m) — показывать ли раздел в верхнем меню (menu: FALSE — нет)
//   siteModules.offSeason(m) — включён, но сейчас не его время. from и until — первый и последний день раздела:
//     ГГГГ-ММ-ДД — один раз, ММ-ДД в обоих — каждый год (12-18 и 01-14: с 18 декабря по 14 января)
//   siteModules.today() — сегодня у стримера, ГГГГ-ММ-ДД;  siteModules.newYear() — какой Новый год встречаем: с июля уже следующий. В разметке: <span data-new-year></span>
//   siteModules.isSeparator(m) — разделитель внутри выпадающего списка (id «sep-…», без страницы, title — подпись)
//   siteProfile.name / .channel / .twitchUrl / .tz / .donateUrl;  siteModules.season() — тема сайта сегодня: 'winter' или ''
//   В разметке: data-module="movies" — блок спрячется, если раздел выключен.
(function () {
  'use strict';
  const DEFAULT_MODULES = [
    ['hall', 'Зал Славы', 'hall.html', ''], ['tickets', 'Билеты', 'tickets.html', ''],
    ['anime', 'Аниме', 'anime.html', 'Заказы зрителя'], ['movies', 'Фильмы', 'movies.html', 'Заказы зрителя'],
    ['series', 'Сериалы', 'series.html', 'Заказы зрителя'], ['games', 'Игры', 'games.html', 'Заказы зрителя'],
    ['pain-games', 'Боль', 'pain-games.html', 'Заказы зрителя'],
    ['experiments', 'Эксперименты', 'experiments.html', ''], ['rules', 'Правила', 'rules.html', ''],
    ['prices', 'Прайс-лист', 'prices.html', '', 'TRUE'], ['suggest', 'Предложка', 'suggest.html', '', 'TRUE'],
    ['goals', 'Цели на год', 'goals.html', '', '', 'TRUE', 'FALSE', '12-18', '01-14'],
    ['admin', 'Админка сайта', 'admin.html', 'Для стримера'], ['templates', 'Шаблоны', 'templates.html', 'Для стримера'],
    ['sep-wheels', 'Рулетки', '', 'Для стримера'],
    ['picker', 'Рулетка заказов', 'picker.html', 'Для стримера'], ['chat-wheel', 'Чат-рулетка', 'chat-wheel.html', 'Для стримера'],
    ['court', 'Рулетка наказаний', 'court.html', 'Для стримера'], ['pain', 'Боль стримера за шекели', 'pain.html', 'Для стримера'],
    ['cards-stream', 'Хаос-рулетка', 'cards.html?stream', 'Для стримера'], ['cards', 'Админка-рулетка', 'cards.html', 'Для стримера'],
  ].map(([id, title, page, group, hot, on, menu, from, until]) => ({ id, title, page, group, on: on || 'TRUE', private: group === 'Для стримера' ? 'TRUE' : '', hot: hot || '', menu: menu || '', from: from || '', until: until || '' }));
  const DEFAULT_PROFILE = { name: 'ParipariKai', channel: 'pariparikai', tz: 'Asia/Jerusalem', season: 'winter-auto', seasonOn: '12-01', seasonOff: '03-01', donateUrl: 'https://dalink.to/pariparikai' };
  const ALWAYS = ['index.html', 'admin.html'];   // эти страницы не закрываются никогда
  const KEY = 'hof-site';

  const truthy = hof.truthy;
  // Сроки считаются по часовому поясу стримера, раздел открывается и закрывается сам, без правок в файлах
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: profile.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const offSeason = m => {
    const from = String(m.from || '').trim(), until = String(m.until || '').trim(), now = today();
    if (/^\d\d-\d\d$/.test(from) && /^\d\d-\d\d$/.test(until)) {
      const d = now.slice(5);
      return from <= until ? d < from || d > until : d < from && d > until;   // второй случай — срок через Новый год
    }
    const full = s => /^\d{4}-\d\d-\d\d$/.test(s);
    return (full(from) && now < from) || (full(until) && now > until);
  };
  // 'winter-auto' — зима сама, каждый год: с дня seasonOn (ММ-ДД) до дня seasonOff, в сам этот день её уже нет
  const season = () => {
    if (profile.season !== 'winter-auto') return profile.season;
    const d = today().slice(5), on = profile.seasonOn || '12-01', off = profile.seasonOff || '03-01';
    return (on <= off ? d >= on && d < off : d >= on || d < off) ? 'winter' : '';
  };
  const newYear = () => { const [y, mo] = today().split('-').map(Number); return mo >= 7 ? y + 1 : y; };
  const isOn = m => (String(m.on == null ? '' : m.on).trim() === '' || truthy(m.on)) && !offSeason(m);
  const isPrivate = m => truthy(m.private);
  // menu: FALSE — раздел работает и находится поиском, но в верхнем меню его нет (на него ведёт кнопка на другой странице)
  const inMenu = m => !/^(false|0|no|нет)$/i.test(String(m.menu == null ? '' : m.menu).trim());
  const isSeparator = m => /^sep-/.test(String(m.id || '')) && !m.page;
  // «Свой» браузер: здесь входили в админку (токен) или вводили код рулеток. Только он видит разделы «только для меня» в меню.
  // Это не защита (страницы открываются по прямой ссылке и всё равно просят вход), а просто не дразним посетителей.
  const streamer = () => { try { return !!(localStorage.getItem('hof-gh-token') || localStorage.getItem('hof-code') || localStorage.getItem('pain.code')); } catch (e) { return false; } };
  const fileOf = href => String(href || '').split(/[?#]/)[0];
  const isZone = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };

  function profileFrom(c) {
    const p = Object.assign({}, DEFAULT_PROFILE);
    if (String(c.streamer_name || '').trim()) p.name = c.streamer_name.trim();
    const m = String(c.streamer_twitch_url || '').match(/twitch\.tv\/(\w+)/i);
    if (m) p.channel = m[1].toLowerCase();
    if (isZone(String(c.streamer_timezone || '').trim())) p.tz = c.streamer_timezone.trim();
    if ('site_season' in c) p.season = String(c.site_season || '').trim();
    if (c.site_season_on) p.seasonOn = c.site_season_on;
    if (c.site_season_off) p.seasonOff = c.site_season_off;
    if ('streamer_donate_url' in c) p.donateUrl = String(c.streamer_donate_url || '').trim();
    return p;
  }

  let state = null;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* без хранилища — по умолчанию */ }
  if (!state || !Array.isArray(state.modules) || !state.profile) state = { modules: DEFAULT_MODULES, profile: DEFAULT_PROFILE };
  state.profile = Object.assign({}, DEFAULT_PROFILE, state.profile);

  const profile = {};
  Object.defineProperty(profile, 'twitchUrl', { enumerable: false, get: () => 'https://www.twitch.tv/' + profile.channel });
  Object.assign(profile, state.profile);

  function closedPages() {
    const pages = {};
    state.modules.forEach(m => { const f = fileOf(m.page); if (f) pages[f] = pages[f] || isOn(m); });
    return Object.keys(pages).filter(f => !pages[f] && !ALWAYS.includes(f));
  }
  let openTitle = '';   // заголовок страницы, пока его не сменил «Раздел закрыт»
  const here = () => location.pathname.split('/').pop() || 'index.html';

  // Ссылки на выключенные разделы и блоки data-module прячем стилем — так прячется и то, что страница дорисует позже
  function apply() {
    const closed = closedPages();
    const offIds = state.modules.filter(m => !isOn(m)).map(m => m.id);
    const css = closed.map(f => `a[href="${f}"],a[href^="${f}?"],a[href^="${f}#"]`)
      .concat(offIds.map(id => `[data-module~="${id}"]`)).join(',');
    let st = document.getElementById('hof-modules-css');
    if (!st) { st = document.createElement('style'); st.id = 'hof-modules-css'; document.head.appendChild(st); }
    st.textContent = (css ? css + '{display:none!important}' : '') +
      'html.hof-closed body>*:not(.site-nav):not(.hof-closed-box):not(.winter-snow){display:none!important}' +
      '.hof-closed-box{max-width:520px;margin:18vh auto 0;padding:0 16px;text-align:center;font-family:var(--font,sans-serif);color:var(--text,#fff)}' +
      '.hof-closed-box h1{font-size:28px;letter-spacing:2px;text-transform:uppercase;color:var(--gold,#FAC775);margin:0 0 12px}' +
      '.hof-closed-box p{color:var(--muted,rgba(255,255,255,.62));line-height:1.6;margin:0 0 20px}' +
      '.hof-closed-box a{color:var(--gold,#FAC775)}';
    document.querySelectorAll('[data-new-year]').forEach(el => { el.textContent = newYear(); });
    if (here() === 'index.html') document.title = profile.name;   // заголовок главной — имя стримера
    const shut = closed.includes(here());
    const shutTitle = 'Раздел закрыт · ';
    if (!document.title.startsWith(shutTitle)) openTitle = document.title;
    if (shut) document.title = shutTitle + profile.name;
    else if (document.title.startsWith(shutTitle) && openTitle) document.title = openTitle;   // раздел включили: свежий список пришёл позже запасного
    document.documentElement.classList.toggle('hof-closed', shut);
    let box = document.querySelector('.hof-closed-box');
    if (shut && !box && document.body) {
      box = document.createElement('div');
      box.className = 'hof-closed-box';
      box.innerHTML = '<h1>Раздел закрыт</h1><p>Сейчас его нет на сайте. Загляни на главную, там всё остальное.</p><a href="index.html">На главную</a>';
      document.body.appendChild(box);
    } else if (!shut && box) box.remove();
  }

  const listeners = [];
  const api = {
    list: () => state.modules.slice(),
    on: id => { const m = state.modules.find(x => x.id === id); return !m || isOn(m); },
    pageOn: href => !closedPages().includes(fileOf(href)),
    onChange: fn => listeners.push(fn),
    isOn, offSeason, newYear, today, season, isPrivate, isSeparator, inMenu, streamer,
    ready: null,
  };

  api.ready = Promise.all([
    window.hof ? hof.json('data/modules.json').then(d => d && d.items).catch(() => null) : null,
    window.hof ? hof.config().catch(() => null) : null,
  ]).then(([mods, cfg]) => {
    const next = {
      modules: Array.isArray(mods) && mods.length ? mods.map(m => ({ id: m.id, title: m.title, page: m.page, group: m.group || '', on: m.on, private: m.private || '', hot: m.hot || '', menu: m.menu || '', from: m.from || '', until: m.until || '' })) : state.modules,
      profile: cfg ? profileFrom(cfg) : state.profile,
    };
    if (JSON.stringify(next) === JSON.stringify(state)) return api;
    state = next;
    Object.assign(profile, state.profile);
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* в следующий раз догрузим снова */ }
    apply();
    listeners.forEach(fn => { try { fn(api); } catch (e) { console.error(e); } });
    return api;
  });

  window.siteModules = api;
  window.siteProfile = profile;
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
})();

(function () {
  'use strict';
  // Контуры в стиле Lucide (24×24, обводка currentColor). Цвет иконки = цвет текста вокруг.
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m20.5 20.5-4.2-4.2"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M16 2.5v4M8 2.5v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    film: '<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9M12.4 3.4l3.1 4"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    tv: '<rect x="2" y="7" width="20" height="15" rx="2.5"/><path d="m17 2-5 5-5-5"/>',
    torii: '<path d="M2 4.5c3.2 1.3 6.4 1.9 10 1.9s6.8-.6 10-1.9"/><path d="M4 10.5h16M6.5 6.6V21M17.5 6.6V21M12 6.9v3.6"/>',
    gamepad: '<path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.41.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.55-.6-6.58-.69-7.26A4 4 0 0 0 17.32 5z"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
    crown: '<path d="M11.56 3.27a.5.5 0 0 1 .88 0l2.95 5.6a1 1 0 0 0 1.52.29L21.18 5.5a.5.5 0 0 1 .8.52l-2.83 10.25a1 1 0 0 1-.96.73H5.81a1 1 0 0 1-.96-.73L2.02 6.02a.5.5 0 0 1 .8-.52l4.27 3.66a1 1 0 0 0 1.52-.29z"/><path d="M5 21h14"/>',
    target: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82"/>',
    hourglass: '<path d="M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    'volume-off': '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>',
    dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" stroke-width="3"/>',
    timer: '<path d="M10 2h4M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
    swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    flip: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    bot: '<path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    pause: '<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
    play: '<path d="M6.5 4.2v15.6a1 1 0 0 0 1.53.85l12.48-7.8a1 1 0 0 0 0-1.7L8.03 3.35A1 1 0 0 0 6.5 4.2z"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    star: '<path d="M11.52 2.3a.53.53 0 0 1 .96 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.78.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.02a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .29-.9l5.17-.76a2.12 2.12 0 0 0 1.6-1.16z"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
    video: '<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.94a.5.5 0 0 0-.76-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2.5"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    gem: '<path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6M2 9h20"/>',
    wheel: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5V10M12 14v7.5M2.5 12H10M14 12h7.5M5.3 5.3l5.3 5.3M13.4 13.4l5.3 5.3M18.7 5.3l-5.3 5.3M10.6 13.4l-5.3 5.3"/>',
    external: '<path d="M7 17 17 7M8 7h9v9"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
    pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6M10 22h4"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
    hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    square: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
    flask: '<path d="M10 2v7.53a2 2 0 0 1-.21.9L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.07-10.12a2 2 0 0 1-.21-.9V2"/><path d="M8.5 2h7M7 16h10"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
    scale: '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM2 16l3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1ZM7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
    gavel: '<path d="m14.5 12.5-8 8a2.12 2.12 0 1 1-3-3l8-8M16 16l6-6M8 8l6-6M9 7l8 8M21 11l-8-8"/>',
    ban: '<circle cx="12" cy="12" r="9.5"/><path d="m5.3 5.3 13.4 13.4"/>',
    tree: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    briefcase: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect x="2" y="6" width="20" height="14" rx="2"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    palette: '<circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .71-1.53l7-6a2 2 0 0 1 2.58 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    copy: '<rect x="8" y="8" width="14" height="14" rx="2.5"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  };

  // Меню строится из разделов (siteModules): у раздела есть группа — он в выпадающем списке этой группы.
  // Разделы «только для меня» видны только в браузере, где стример вошёл (siteModules.streamer()).
  function navLinks() {
    const out = [], groups = {}, mine = siteModules.streamer();
    siteModules.list().filter(m => (m.page || siteModules.isSeparator(m)) && siteModules.isOn(m) && siteModules.inMenu(m) && (mine || !siteModules.isPrivate(m))).forEach(m => {
      const sep = siteModules.isSeparator(m);
      if (sep && !m.group) return;   // разделитель имеет смысл только внутри выпадающего списка
      // hot — кнопка выделена золотой мерцающей рамкой (только отдельные ссылки, не пункты выпадающих списков)
      const hot = !m.group && /^(true|1|yes|да)$/i.test(String(m.hot || "").trim());
      const li = sep ? { sep: m.title } : `<li${hot ? ' class="site-nav__hot"' : ''}><a href="${esc(m.page)}">${esc(m.title)}</a></li>`;
      if (!m.group) { out.push(li); return; }
      if (!groups[m.group]) { groups[m.group] = { title: m.group, items: [] }; out.push(groups[m.group]); }
      groups[m.group].items.push(li);
    });
    return out.map(x => typeof x === 'string' ? x
      : `<li class="site-nav__dd"><button type="button" class="site-nav__dd-btn" aria-haspopup="true" aria-expanded="false">${esc(x.title)} <span class="site-nav__caret">▾</span></button><ul class="site-nav__menu">${menuItems(x.items)}</ul></li>`).join('');
  }
  // Пункты выпадающего списка: разделитель в начале, в конце или сразу за другим разделителем не рисуем
  // (так бывает, когда разделы под ним выключены или скрыты)
  function menuItems(items) {
    const out = [];
    items.forEach((it, i) => {
      if (typeof it === 'string') { out.push(it); return; }
      const next = items.slice(i + 1).find(x => typeof x === 'string');
      if (!out.length || !next || typeof out[out.length - 1] !== 'string') return;
      out.push(`<li class="site-nav__sep" role="separator">${it.sep ? `<span>${esc(it.sep)}</span>` : ''}</li>`);
    });
    return out.join('');
  }

  // Базовый вид иконок — и для страниц без site.css (рулетки со своими стилями).
  const ICON_CSS = '<style>.ic{width:1em;height:1em;flex:0 0 auto;display:inline-block;vertical-align:-0.14em;fill:none;stroke:currentColor;' +
    'stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.ic--fill{fill:currentColor}' +
    // Ссылки и кнопки-разделы меню — на одной линии (иначе кнопки сидят на пару пикселей ниже ссылок)
    '.site-nav__links{align-items:center}.site-nav__links>li>a,.site-nav__links>li>.site-nav__dd-btn{display:inline-flex;align-items:center;line-height:1.2;padding:5px 0 3px}' +
    // Последний раздел меню у правого края: выпадающий список прижимаем вправо, иначе он вылезает за экран
    // Заглавные буквы визуально сидят ниже центра строки — на компьютере поднимаем содержимое панели на 2px
    '@media (min-width:721px){.site-nav__inner{padding-top:10px;padding-bottom:14px}.site-nav__links>li:last-child>.site-nav__menu{left:auto;right:0;transform:translateY(-6px)}' +
    '.site-nav__links>li:last-child:hover>.site-nav__menu,.site-nav__links>li:last-child.is-open>.site-nav__menu,' +
    '.site-nav__links>li:last-child:focus-within>.site-nav__menu{transform:translateY(0)}}' +
    // Выделенный раздел (hot): золотая рамка, по которой бежит блик, и мягкое свечение. Цвет — настоящее золото, не тема (зимой --gold голубой)
    '.site-nav .site-nav__links>li.site-nav__hot>a{position:relative;isolation:isolate;padding:5px 12px 4px;border-radius:8px;color:#ffe08a;' +
    'text-shadow:0 0 8px rgba(255,200,70,0.55);border:1px solid rgba(255,205,90,0.35);border-bottom-color:rgba(255,205,90,0.35);' +
    'animation:hof-hot-glow 2.6s ease-in-out infinite}' +
    '.site-nav .site-nav__links>li.site-nav__hot>a::after{content:"";position:absolute;inset:-1px;padding:2px;border-radius:inherit;pointer-events:none;z-index:2;' +
    'background:linear-gradient(110deg,#8a6214 0%,#e9b949 22%,#fff4c4 30%,#e9b949 38%,#8a6214 55%,#e9b949 75%,#fff4c4 82%,#e9b949 89%,#8a6214 100%) 0 0/300% 100%;' +
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);' +
    'animation:hof-hot-shine 3.2s linear infinite}' +
    '.site-nav .site-nav__links>li.site-nav__hot>a:hover,.site-nav .site-nav__links>li.site-nav__hot>a.is-active{color:#fff3c4;border-color:rgba(255,215,110,0.6);text-shadow:0 0 10px rgba(255,205,80,0.8)}' +
    '@keyframes hof-hot-shine{to{background-position:-150% 0}}' +
    '@keyframes hof-hot-glow{0%,100%{box-shadow:0 0 6px rgba(255,190,60,0.25)}50%{box-shadow:0 0 16px rgba(255,190,60,0.55),0 0 2px rgba(255,230,150,0.6)}}' +
    '@media (prefers-reduced-motion:reduce){.site-nav .site-nav__links>li.site-nav__hot>a,.site-nav .site-nav__links>li.site-nav__hot>a::after{animation:none}}</style>';
  const sprite = ICON_CSS + '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">' +
    Object.entries(ICONS).map(([name, body]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${body}</symbol>`).join('') +
    '</svg>';

  window.icon = (name, cls) =>
    `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;

  // Всплывающее сообщение внизу страницы: нужен <div class="toast" id="toast" role="status"></div>, вид — в site.css
  let toastTimer = 0;
  window.siteToast = (text, err, ms) => {
    const t = document.getElementById('toast');
    t.className = 'toast is-on' + (err ? ' toast--err' : '');
    t.innerHTML = icon(err ? 'alert' : 'check') + '<span>' + esc(text) + '</span>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('is-on'), ms || (err ? 7000 : 3500));
  };

  const me = document.currentScript;
  // data-nav="off" — страница без меню (оверлеи для OBS), но с иконками.
  const withNav = !me || me.dataset.nav !== 'off';
  const html = sprite + (withNav
    ? `<nav class="site-nav"><div class="site-nav__inner"><a class="site-nav__brand" href="index.html">${esc(siteProfile.name)}</a>` +
      `<div class="site-search" role="search"><span class="site-search__icon">${icon('search')}</span>` +
      `<input class="site-search__input" type="search" placeholder="Фильм, игра или ник" aria-label="Поиск по сайту" autocomplete="off" spellcheck="false">` +
      `<div class="site-search__results" hidden></div></div><ul class="site-nav__links">${navLinks()}</ul></div></nav>`
    : '');
  if (me && me.parentNode) me.insertAdjacentHTML('afterend', html);
  else document.body.insertAdjacentHTML('afterbegin', html);
  if (!withNav) return;

  // Меню: подсветка текущей страницы и открытие разделов по клику (для тач-экранов)
  const nav = document.querySelector('.site-nav');
  const here = (location.pathname.split('/').pop() || 'index.html') + location.search;
  function markActive() {
    nav.querySelectorAll('.site-nav__links a').forEach(a => {
      if (a.getAttribute('href') !== here) return;
      a.classList.add('is-active');
      const dd = a.closest('.site-nav__dd');
      if (dd) dd.classList.add('is-active');
    });
  }
  markActive();
  // Разделы поменялись (выключили, переименовали) или стример вошёл/вышел — меню перерисовывается
  const redraw = () => {
    nav.querySelector('.site-nav__links').innerHTML = navLinks();
    nav.querySelector('.site-nav__brand').textContent = siteProfile.name;
    markActive();
  };
  siteModules.onChange(redraw);
  window.addEventListener('hof-auth', redraw);   // вход в этой вкладке (github.js)
  window.addEventListener('storage', e => { if (!e.key || /^(hof-gh-token|hof-code|pain\.code)$/.test(e.key)) redraw(); });   // в другой вкладке
  // Тайный вход: зажать имя стримера в меню на секунду — откроется админка (кнопки «Для стримера» посетители не видят)
  const brand = nav.querySelector('.site-nav__brand');
  let hold = null, held = false;
  const stopHold = () => { clearTimeout(hold); hold = null; };
  brand.addEventListener('pointerdown', e => {
    if (e.button) return;
    held = false;
    hold = setTimeout(() => { held = true; hold = null; location.href = 'admin.html'; }, 1000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => brand.addEventListener(ev, stopHold));
  brand.addEventListener('click', e => { if (held) e.preventDefault(); });
  brand.addEventListener('contextmenu', e => { if (hold || held) e.preventDefault(); });   // на телефоне долгое нажатие не открывает меню ссылки
  brand.addEventListener('dragstart', e => e.preventDefault());

  // Поиск в меню: сам поиск (core/search.js) грузим только когда к полю потянулись — остальным страницам он не мешает
  const search = nav.querySelector('.site-search');
  let searchLoad = null;
  const loadSearch = () => searchLoad || (searchLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'core/search.js?v=1';
    s.onload = resolve;
    s.onerror = () => { searchLoad = null; reject(); };
    document.head.appendChild(s);
  }).then(() => window.siteSearch.attach(search)).catch(() => { /* не загрузился — попробуем при следующем наведении */ }));
  search.addEventListener('pointerenter', loadSearch);
  search.addEventListener('focusin', loadSearch);
  // «/» на клавиатуре — сразу в поиск (если не печатаешь в другом поле)
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
    e.preventDefault();
    search.querySelector('input').focus();
  });
  const closeAll = () => nav.querySelectorAll('.site-nav__dd.is-open').forEach(dd => {
    dd.classList.remove('is-open');
    dd.querySelector('.site-nav__dd-btn').setAttribute('aria-expanded', 'false');
  });
  nav.addEventListener('click', e => {
    const btn = e.target.closest('.site-nav__dd-btn');
    if (!btn) return;
    e.stopPropagation();
    const dd = btn.parentElement;
    const open = !dd.classList.contains('is-open');
    closeAll();
    if (open) {
      dd.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
    }
  });
  document.addEventListener('click', closeAll);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
})();

// ===== Сезонное оформление =====
// SEASON = 'winter' — ледяные цвета (winter.css), кристаллы льда на фоне (winter-ice.svg) и лёгкий снег.
// Включается в админке: «Настройки» → «Оформление» (ключи site_season, site_season_on и site_season_off в data/config.json). Проверить без зимы на одной странице — ?season=off в адресе.
(function () {
  'use strict';
  const SEASON = siteModules.season(); // 'winter' или ''
  const me = document.currentScript;
  // Сезон виден страницам: window.siteSeason и класс season-winter на <html>
  // (по нему, например, шары Хаос-рулетки становятся ёлочными игрушками — и в OBS-оверлее тоже)
  window.siteSeason = /[?&]season=off\b/.test(location.search) ? '' : SEASON;
  if (window.siteSeason) document.documentElement.classList.add('season-' + window.siteSeason);
  if (SEASON !== 'winter' || !window.siteSeason) return;
  // оверлеи для OBS — без зимы: страницы без меню и прозрачный фон (cards.html?stream&bg=transparent)
  if ((me && me.dataset.nav === 'off') || /[?&]bg=transparent\b/.test(location.search)) return;
  const css = '<link rel="stylesheet" href="core/winter.css?v=4">';
  // Пока страница грузится — синхронно, чтобы не мелькнули старые цвета
  if (document.readyState === 'loading') document.write(css);
  else document.head.insertAdjacentHTML('beforeend', css);
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- гирлянды: общий рисовальщик (меню здесь, боковые на главной — modules/home) ----
  // festoon(): провод провисает от точки к точке в сторону sag, по per лампочек на пролёт.
  // Лампочки смотрят от провода в сторону провиса и чуть вниз (их тянет вес). Мерцание — классы xl-on в winter.css.
  const LIGHT_COLORS = ['#ff4d5e', '#ffc94a', '#4fd17d', '#55aaff', '#ff7ad9'];
  const f1 = n => +n.toFixed(1);
  const dimHex = hex => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16 & 255) * .4 | 0},${(n >> 8 & 255) * .4 | 0},${(n & 255) * .4 | 0})`; };
  window.siteLights = {
    COLORS: LIGHT_COLORS,
    defs: id => LIGHT_COLORS.map((c, i) => `<radialGradient id="${id}g${i}"><stop offset="0" stop-color="${c}" stop-opacity=".75"/>` +
      `<stop offset=".45" stop-color="${c}" stop-opacity=".22"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join(''),
    festoon({ id, points, sag, per = 3, k0 = 0 }) {
      let wire = `M${f1(points[0][0])} ${f1(points[0][1])}`, nails = '', bulbs = '', k = k0;
      for (let s = 0; s + 1 < points.length; s++) {
        const [x0, y0] = points[s], [x1, y1] = points[s + 1];
        const cx = (x0 + x1) / 2 + sag[0], cy = (y0 + y1) / 2 + sag[1];
        wire += ` Q${f1(cx)} ${f1(cy)} ${f1(x1)} ${f1(y1)}`;
        nails += `<circle cx="${f1(x1)}" cy="${f1(y1)}" r="2.2" fill="#6d7f72"/>`;
        for (let j = 1; j <= per; j++) {
          const t = j / (per + 1), u = 1 - t;
          const x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
          const tx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), ty = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
          let nx = ty, ny = -tx; if (nx * sag[0] + ny * sag[1] < 0) { nx = -nx; ny = -ny; }
          const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
          const ang = Math.atan2(ny * 0.8 + 0.45, nx * 0.8) * 180 / Math.PI - 90;
          const ci = k % LIGHT_COLORS.length, c = LIGHT_COLORS[ci], spark = k % 4 === 3;
          const style = `animation-delay:${f1(-(k * 0.23) - (spark ? Math.random() * 2 : 0))}s` + (spark ? `;animation-duration:${f1(1.5 + Math.random())}s` : '');
          // xl-bulb: по лампочке можно кликнуть — она лопается (bulbPop ниже); xl-hit — невидимая зона клика побольше самой лампочки
          bulbs += `<g class="xl-bulb" data-c="${c}" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(ang)})">` +
            `<ellipse class="xl-hit" cx="0" cy="11" rx="9" ry="12" fill="transparent"/>` +
            `<rect x="-2.6" y="-1" width="5.2" height="5.5" rx="1" fill="#2c4a36"/>` +
            `<path class="xl-broken" d="M-3.9 4.2 L-3.4 8.6 L-1.6 6.4 L-.2 9.8 L1.2 6.9 L2.6 8.9 L3.9 4.2 Z" fill="${dimHex(c)}"/>` +
            `<g class="xl-glass"><ellipse cx="0" cy="11.5" rx="4.6" ry="7.6" fill="${dimHex(c)}"/>` +
            `<g class="xl-on${spark ? ' xl-on--spark' : ''}" style="${style}">` +
              `<circle cx="0" cy="11.5" r="17" fill="url(#${id}g${ci})"/>` +
              `<ellipse cx="0" cy="11.5" rx="4.6" ry="7.6" fill="${c}"/>` +
              `<ellipse cx="-1.5" cy="8.6" rx="1.4" ry="2.6" fill="#fff" fill-opacity=".8"/>` +
            `</g></g></g>`;
          k++;
        }
      }
      const svg = `<path d="${wire}" fill="none" stroke="#24402e" stroke-width="2.2" stroke-linecap="round"/>` +
        `<path d="${wire}" fill="none" stroke="#5f8f6c" stroke-width=".7" stroke-opacity=".6" transform="translate(-.6 -.6)"/>` + nails + bulbs;
      return { svg, k };
    },
  };

  // ---- лампочки лопаются по клику; одна случайная лампочка — пасхалка ----
  // Звуки сделаны в ElevenLabs (sound effects). Лопнувшая лампочка через BULB_BACK мс «вкручивается» обратно.
  // Пасхалка: при каждой загрузке страницы секретной становится случайная лампочка из всех гирлянд страницы.
  // Её взрыв — ролик стримера на весь экран со звуком (EGG_VIDEO, громкость поднята прямо в файле).
  // Пустой EGG_VIDEO — вместо ролика просто белая вспышка со звуком xmas-flash.mp3.
  const EGG_VIDEO = 'video/xmas-egg.mp4?v=1';
  const BULB_BACK = 12000;
  const sfx = (src, vol) => {
    const pool = [];
    return () => {
      let a = pool.find(x => x.paused || x.ended);
      if (!a) { if (pool.length >= 4) return; a = new Audio(src); a.preload = 'auto'; pool.push(a); }
      a.volume = vol;
      a.preservesPitch = false;
      a.playbackRate = 0.88 + Math.random() * 0.3; // каждая лампочка звучит чуть по-своему
      a.currentTime = 0;
      a.play().catch(() => {});
    };
  };
  const popSound = sfx('sounds/xmas-pop.mp3?v=2', 0.55);
  const eggSound = sfx('sounds/xmas-flash.mp3', 0.8);
  let egg = null, eggDone = false;
  const pickEgg = except => {
    const all = [...document.querySelectorAll('.xl-bulb')].filter(b => b !== except && !b.classList.contains('is-popped'));
    egg = all.length ? all[Math.random() * all.length | 0] : null;
  };
  window.addEventListener('load', () => setTimeout(() => pickEgg(), 300));

  function bulbPop(b, pointerType) {
    // мерить ДО is-popped: у лопнувшей стекло скрыто, и его рамка — (0, 0)
    const g = b.querySelector('.xl-glass').getBoundingClientRect();
    b.classList.add('is-popped');
    // на широких экранах у html есть zoom (site.css): переводим экранные пиксели в пиксели вёрстки
    const nv = document.querySelector('.site-nav'), nr = nv && nv.getBoundingClientRect();
    const k = nr && nr.width ? nv.offsetWidth / nr.width : 1;
    const cx = (g.left + g.width / 2) * k, cy = (g.top + g.height / 2) * k, color = b.dataset.c || '#fff';
    popSound();
    if (!still) {
      // вспышка света и осколки стекла (летят по дуге и падают)
      const fx = document.createElement('i');
      fx.className = 'xl-burst';
      fx.style.cssText = `left:${cx}px;top:${cy}px;--c:${color}`;
      document.body.appendChild(fx);
      fx.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }],
        { duration: 320, easing: 'ease-out' }).onfinish = () => fx.remove();
      for (let i = 0; i < 9; i++) {
        const s = document.createElement('i');
        s.className = 'xl-shard';
        s.style.cssText = `left:${cx}px;top:${cy}px;background:${i % 3 ? color : '#fff'}`;
        document.body.appendChild(s);
        const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 60, vx = Math.cos(a) * v, vy = Math.sin(a) * v - 35;
        const spin = (Math.random() - 0.5) * 900, T = 0.75 + Math.random() * 0.35, frames = [];
        for (let f = 0; f <= 6; f++) {
          const t = f / 6 * T;
          frames.push({ transform: `translate(calc(-50% + ${f1(vx * t)}px), calc(-50% + ${f1(vy * t + 260 * t * t)}px)) rotate(${f1(spin * t)}deg)`, opacity: f < 4 ? 1 : 1 - (f - 3) / 3 });
        }
        s.animate(frames, { duration: T * 1000, easing: 'linear' }).onfinish = () => s.remove();
      }
    }
    if (!egg || !egg.isConnected) pickEgg(b); // гирлянду перерисовали (поменялся размер окна) — новая секретная
    if (b === egg && !eggDone) {
      eggDone = true;
      if (!EGG_VIDEO) setTimeout(eggFlash, 90);
      // Звук браузер разрешает только внутри «действия пользователя». Мышью это само нажатие,
      // а на телефоне — только когда палец ОТПУСТИЛИ (touchend/click), касание не считается.
      else if (pointerType === 'mouse') eggVideo();
      else {
        const go = () => { ['touchend', 'click'].forEach(t => document.removeEventListener(t, go, true)); eggVideo(); };
        ['touchend', 'click'].forEach(t => document.addEventListener(t, go, true));
      }
    }
    setTimeout(() => {
      b.classList.remove('is-popped');
      b.classList.add('is-new');
      setTimeout(() => b.classList.remove('is-new'), 700);
    }, BULB_BACK);
  }

  function eggFlash() {
    eggSound();
    const fl = document.createElement('div');
    fl.className = 'xl-flash';
    document.body.appendChild(fl);
    // одна вспышка, без мерцания: резкий свет и плавное затухание
    fl.animate([{ opacity: 0 }, { opacity: still ? .6 : 1, offset: .06 }, { opacity: still ? .6 : 1, offset: .2 }, { opacity: 0 }],
      { duration: 1700, easing: 'ease-out' }).onfinish = () => fl.remove();
  }

  // Ролик-пасхалка: на весь экран, со звуком; появляется сразу с первым кадром,
  // последние EGG_FADE секунд растворяется в прозрачность (сквозь него снова виден сайт).
  // Чтобы не ждать загрузки, ролик начинает качаться, когда курсор впервые над любой лампочкой.
  const EGG_FADE = 0.5;
  let eggV = null;
  const eggPreload = () => {
    if (eggV || !EGG_VIDEO) return eggV;
    eggV = document.createElement('video');
    eggV.src = EGG_VIDEO;
    eggV.preload = 'auto';
    eggV.playsInline = true;
    eggV.load();
    return eggV;
  };
  document.addEventListener('pointerover', e => { if (e.target.closest && e.target.closest('.xl-bulb')) eggPreload(); });

  function eggVideo() {
    const v = eggPreload();
    const box = document.createElement('div');
    box.className = 'xl-egg-video';
    box.appendChild(v);
    document.body.appendChild(box);
    v.volume = 1;
    v.currentTime = 0;
    let fadeT = 0, gone = false;
    const close = fast => {
      if (gone) return;
      gone = true;
      clearTimeout(fadeT);
      document.removeEventListener('keydown', onKey);
      box.style.transitionDuration = fast ? '.25s' : EGG_FADE + 's';
      box.classList.remove('is-on');
      setTimeout(() => { v.pause(); box.remove(); }, (fast ? 250 : EGG_FADE * 1000) + 50);
    };
    const onKey = e => { if (e.key === 'Escape') close(true); };
    // в последние EGG_FADE секунд — растворение (таймер от начала показа: точнее timeupdate и работает в фоне, в отличие от rAF).
    // Длину ролика телефон иногда узнаёт уже после старта — тогда ставим таймер, когда она появится.
    const planFade = () => {
      if (gone || !isFinite(v.duration) || !v.duration) return;
      clearTimeout(fadeT);
      fadeT = setTimeout(() => close(false), Math.max(0, (v.duration - v.currentTime - EGG_FADE) * 1000));
    };
    v.addEventListener('playing', () => { box.classList.add('is-on'); planFade(); }, { once: true });
    v.addEventListener('durationchange', planFade);
    v.addEventListener('ended', () => close(false), { once: true });
    // закрыть раньше — только новым нажатием прямо по ролику, и не в первые полсекунды:
    // на телефоне «клик» от того же касания, что лопнуло лампочку, прилетает уже в ролик
    const t0 = performance.now();
    box.addEventListener('pointerdown', () => { if (performance.now() - t0 > 500) close(true); });
    document.addEventListener('keydown', onKey);
    // браузер не дал звук — показываем ролик без звука; не вышло и так — хотя бы вспышка
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => { box.remove(); eggFlash(); });
    });
  }

  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.xl-bulb');
    if (!b || b.classList.contains('is-popped') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    bulbPop(b, e.pointerType);
  });

  const nav = document.querySelector('.site-nav');
  if (nav) {
    // ---- гирлянда вдоль низа меню (на всех страницах с меню) ----
    const lights = document.createElement('div');
    lights.className = 'nav-lights';
    lights.setAttribute('aria-hidden', 'true');
    nav.appendChild(lights);
    let lastW = 0;
    const buildLights = () => {
      const W = nav.clientWidth;
      if (!W || W === lastW) return;
      lastW = W;
      // пролёт ~150px на компьютере; на узком экране (телефон) пролёты короче и провисают меньше —
      // иначе на 375px влезает всего 6 лампочек
      const narrow = W < 700, span = narrow ? 80 : 150;
      const n = Math.max(2, Math.round(W / span)), L = W / n, pts = [];
      for (let i = 0; i <= n; i++) pts.push([i * L, 1]);
      const { svg } = siteLights.festoon({ id: 'nl', points: pts, sag: [0, narrow ? 22 : 28] });
      lights.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="48" viewBox="0 0 ${W} 48"><defs>${siteLights.defs('nl')}</defs>${svg}</svg>`;
    };
    buildLights();
    let lt = 0;
    window.addEventListener('resize', () => { clearTimeout(lt); lt = setTimeout(buildLights, 150); });

    // ---- кнопки меню — ледяные блоки: при нажатии трескаются от места нажатия, летят осколки ----
    const crack = (el, ev) => {
      const r = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
      if (!w || !r.width) return;
      const k = w / r.width; // поправка на html{zoom}
      const ox = ev.clientX ? (ev.clientX - r.left) * k : w / 2, oy = ev.clientY ? (ev.clientY - r.top) * k : h / 2;
      const rays = 5 + (Math.random() * 3 | 0), reach = Math.max(w, h), paths = [];
      for (let i = 0; i < rays; i++) {
        let a = (i / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.8, x = ox, y = oy, len = 0;
        const max = (0.25 + Math.random() * 0.45) * reach;
        let d = `M${f1(x)} ${f1(y)}`;
        while (len < max && x > -2 && x < w + 2 && y > -2 && y < h + 2) {
          const step = 4 + Math.random() * 7;
          a += (Math.random() - 0.5) * 0.9;
          x += Math.cos(a) * step; y += Math.sin(a) * step; len += step;
          d += ` L${f1(x)} ${f1(y)}`;
          if (Math.random() < 0.25) { // веточка
            const b = a + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.6), bl = 3 + Math.random() * 6;
            d += ` M${f1(x)} ${f1(y)} l${f1(Math.cos(b) * bl)} ${f1(Math.sin(b) * bl)} M${f1(x)} ${f1(y)}`;
          }
        }
        paths.push(d);
      }
      el.querySelectorAll('.ice-crack').forEach((old, i, all) => { if (i < all.length - 1) old.remove(); });
      el.insertAdjacentHTML('beforeend', `<svg class="ice-crack" viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
        paths.map(d => `<path class="ice-crack__shade" d="${d}" pathLength="1"/>`).join('') +
        paths.map(d => `<path class="ice-crack__line" d="${d}" pathLength="1"/>`).join('') + '</svg>');
      const svg = el.lastElementChild;
      svg.getBoundingClientRect(); // зафиксировать начальное состояние, чтобы трещины «побежали»
      svg.classList.add('is-on');
      setTimeout(() => svg.classList.add('is-fading'), 1100);
      setTimeout(() => svg.remove(), 1600);
      if (still) return;
      el.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-1px,1px) scale(.97)' }, { transform: 'translate(1px,0) scale(.98)' }, { transform: 'none' }], { duration: 180 });
      // осколки — в меню, поверх блока (сам блок обрезает всё по краям)
      const nr = nav.getBoundingClientRect(), nk = nav.offsetWidth / nr.width;
      const px = ev.clientX ? (ev.clientX - nr.left) * nk : (r.left - nr.left) * nk + w / 2;
      const py = ev.clientY ? (ev.clientY - nr.top) * nk : (r.top - nr.top) * nk + h / 2;
      for (let i = 0; i < 6; i++) {
        const s = document.createElement('i');
        s.className = 'ice-shard';
        s.style.left = px + 'px'; s.style.top = py + 'px';
        nav.appendChild(s);
        const dx = (Math.random() - 0.5) * 70, up = -6 - Math.random() * 16, rot = (Math.random() - 0.5) * 540;
        s.animate([
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${f1(dx * 0.5)}px), calc(-50% + ${f1(up)}px)) rotate(${f1(rot / 2)}deg)`, opacity: 1, offset: 0.35 },
          { transform: `translate(calc(-50% + ${f1(dx)}px), calc(-50% + ${f1(up + 34)}px)) rotate(${f1(rot)}deg)`, opacity: 0 },
        ], { duration: 650 + Math.random() * 250, easing: 'cubic-bezier(.3,.6,.6,1)' }).onfinish = () => s.remove();
      }
    };
    nav.addEventListener('pointerdown', e => {
      const el = e.target.closest('.site-nav__links > li > a, .site-nav__links > li > .site-nav__dd-btn');
      if (el && (e.button === 0 || e.pointerType !== 'mouse')) crack(el, e);
    });
  }

  // ---- снег: canvas позади содержимого ----
  const cv = document.createElement('canvas');
  cv.className = 'winter-snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.insertBefore(cv, document.body.firstChild);
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  let W = 0, H = 0, dpr = 1, flakes = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  // z — «глубина»: дальние снежинки мельче, бледнее и медленнее
  const make = (anyY) => {
    const z = Math.pow(Math.random(), 1.6);
    return {
      x: rnd(0, W), y: anyY ? rnd(0, H) : rnd(-40, -6), z,
      r: 1 + z * 2.4, a: 0.4 + z * 0.5,
      vy: 14 + z * 46, sway: rnd(6, 22) * (0.4 + z), ph: rnd(0, Math.PI * 2), sp: rnd(0.4, 1.1),
    };
  };
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = Math.min(150, Math.round(W * H / 13000));
    while (flakes.length < want) flakes.push(make(true));
    flakes.length = want;
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    // Цвет — каждый кадр: смена размера canvas сбрасывает настройки рисования (fillStyle → чёрный)
    ctx.fillStyle = '#eef7ff';
    for (const f of flakes) {
      ctx.globalAlpha = f.a;
      ctx.beginPath();
      ctx.arc(f.x + Math.sin(f.ph) * f.sway, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  resize();
  window.addEventListener('resize', () => { resize(); if (still) draw(); });
  if (still) { draw(); return; }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const f of flakes) {
      f.y += f.vy * dt; f.ph += f.sp * dt;
      if (f.y - f.r > H) Object.assign(f, make(false));
    }
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame); // во вкладке в фоне браузер сам ставит на паузу
})();

// ===== Время: часовой пояс стримера и кнопка «Моё время» =====
// Всё время в таблице — по часам стримера (STREAMER). Сайт переводит его в настоящие моменты времени,
// поэтому отсчёты верны в любом поясе, а показывает — по часам стримера или, кнопкой «Моё время»,
// по часам зрителя. Выбор общий для всех страниц и запоминается в браузере.
// В разметке: siteTime.toggle() — кнопка; время, которое пересчитывается, — с классом tz (зелёное в «моём времени»).
// ?tz=America/New_York в адресе — посмотреть сайт глазами зрителя из другого пояса.
(function () {
  'use strict';
  const STREAMER = siteProfile.tz; // часовой пояс стримера — админка → «Настройки» → «Стример»
  const isZone = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; } };
  const forced = new URLSearchParams(location.search).get('tz');
  const VIEWER = forced && isZone(forced) ? forced
    : (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
  let mine = false;
  try { mine = localStorage.getItem('hof-my-time') === '1'; } catch (e) { /* без хранилища — по часам стримера */ }

  const formats = {};
  const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  // Части даты по часам пояса tz: { y, mo (0–11), d, h, mi, wd (0 = вс) }
  function parts(date, tz) {
    tz = tz || STREAMER;
    const f = formats[tz] || (formats[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' }));
    const p = {};
    f.formatToParts(date).forEach(x => { p[x.type] = x.value; });
    return { y: +p.year, mo: +p.month - 1, d: +p.day, h: +p.hour % 24, mi: +p.minute, wd: WD[p.weekday] };
  }
  // Момент «y-mo-d h:mi по часам tz» (переход на летнее время учтён; d может выходить за пределы месяца)
  function at(y, mo, d, h, mi, tz) {
    tz = tz || STREAMER;
    const want = Date.UTC(y, mo, d, h || 0, mi || 0);
    let t = want;
    for (let i = 0; i < 3; i++) {
      const p = parts(new Date(t), tz);
      const diff = Date.UTC(p.y, p.mo, p.d, p.h, p.mi) - want;
      if (!diff) break;
      t -= diff;
    }
    return new Date(t);
  }
  // Дата/время из таблицы (по часам стримера). Google Sheets (EU) отдаёт DD.MM.YYYY — Date() прочитал бы как MM.DD
  function parse(str) {
    if (!str) return null;
    const s = String(str).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) return at(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) return at(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
    const t = Date.parse(s);
    return isNaN(t) ? null : new Date(t);
  }
  // Смещение пояса от UTC в минутах сейчас и подпись: «UTC+3», «UTC−5», «UTC+5:30»
  function offset(tz) {
    const now = new Date(Math.floor(Date.now() / 60000) * 60000);
    const p = parts(now, tz);
    return Math.round((Date.UTC(p.y, p.mo, p.d, p.h, p.mi) - now.getTime()) / 60000);
  }
  function offsetLabel(min) {
    const a = Math.abs(min);
    return `UTC${min < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''}`;
  }

  const listeners = [];
  const toggleHTML = () => `<button type="button" class="tz-toggle${mine ? ' is-on' : ''}" aria-pressed="${mine}"
    title="${mine ? 'Показать время стримера' : 'Пересчитать время в ваш часовой пояс'}">${window.icon ? icon('clock') : ''}Моё время</button>`;
  function setMine(on) {
    mine = !!on;
    try { localStorage.setItem('hof-my-time', mine ? '1' : '0'); } catch (e) { /* не запомнится — не страшно */ }
    document.body.classList.toggle('my-time', mine);
    document.querySelectorAll('.tz-toggle').forEach(b => { b.outerHTML = toggleHTML(); });
    listeners.forEach(fn => fn(mine));
  }
  document.body.classList.toggle('my-time', mine);
  document.addEventListener('click', e => { if (e.target.closest('.tz-toggle')) setMine(!mine); });

  window.siteTime = {
    streamer: STREAMER,
    viewer: VIEWER,
    isMine: () => mine,
    show: () => (mine ? VIEWER : STREAMER), // пояс, в котором показываем время
    parts, at, parse, offset, offsetLabel,
    hasTime: str => /\d{1,2}:\d{2}/.test(String(str || '')),
    // Разница «у вас +5 ч» (пусто, если пояса совпадают)
    diffLabel() {
      const h = (offset(VIEWER) - offset(STREAMER)) / 60;
      return h ? `у вас ${h > 0 ? '+' : '−'}${String(Math.abs(h)).replace('.', ',')} ч` : '';
    },
    // Подпись под временем: «Время стримера (UTC+3) · у вас −7 ч» или «Ваше время (UTC−4)»
    zoneLabel() {
      return mine ? `<span class="tz">Ваше время (${offsetLabel(offset(VIEWER))})</span>`
        : `Время стримера (${offsetLabel(offset(STREAMER))})${this.diffLabel() ? ' · ' + this.diffLabel() : ''}`;
    },
    toggle: toggleHTML,
    onChange: fn => listeners.push(fn),
  };
})();

// Данные сайта (siteData) и общие функции (esc, plural, hof.*) — в core.js, он подключается раньше site.js.
