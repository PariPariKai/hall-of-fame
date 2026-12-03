// ===== Поиск в верхнем меню =====
// Поле рисует site.js (между именем стримера и разделами), а этот файл он подгружает сам при первом наведении
// или фокусе, поэтому страницам ничего подключать не нужно.
// Ищет по названиям заказов (аниме, фильмы, сериалы, игры), играм «Боли», никам заказчиков и названиям разделов.
// Выключенные разделы и разделы «только для меня» (у посетителей) не ищутся.
// Результат ведёт на страницу раздела к нужной карточке: #show=название (orders.js, pain-games) или #nick=ник.
(function () {
  'use strict';
  const LISTS = [
    { id: 'anime', page: 'anime.html', label: 'Аниме', icon: 'torii' },
    { id: 'movies', page: 'movies.html', label: 'Фильмы', icon: 'film' },
    { id: 'series', page: 'series.html', label: 'Сериалы', icon: 'tv' },
    { id: 'games', page: 'games.html', label: 'Игры', icon: 'gamepad' },
  ];
  const STATUS = {
    pending: 'в очереди', watching: 'смотрим', watched: 'просмотрено', playing: 'играем', completed: 'пройдено',
    played: 'сыграно', dropped: 'дропнуто', paused: 'на паузе',
  };
  const LIMIT = { order: 7, nick: 4, page: 3 };
  const norm = s => String(s == null ? '' : s).toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

  // Раздел виден этому посетителю? Нет в списке разделов — считаем, что виден.
  function visible(id) {
    const m = siteModules.list().find(x => x.id === id);
    return !m || (siteModules.isOn(m) && (!siteModules.isPrivate(m) || siteModules.streamer()));
  }

  let indexReady = null;
  function buildIndex() {
    const orders = [], pain = [], nicks = new Map();
    const lists = LISTS.filter(l => visible(l.id)).map(l => hof.table(l.id).then(items => items.forEach(it => {
      if (!it.title || !it.nick) return;   // как на страницах заказов: без ника или названия — не заказ
      orders.push({ list: l, title: it.title, nick: it.nick, status: String(it.status || 'pending').toLowerCase(), n: norm(it.title) });
      const k = norm(it.nick);
      if (!nicks.has(k)) nicks.set(k, { nick: it.nick, n: k, lists: new Map() });
      const per = nicks.get(k).lists;
      per.set(l, (per.get(l) || 0) + 1);
    })).catch(() => { /* раздел не загрузился — ищем по остальным */ }));
    const painList = visible('pain-games')
      ? hof.table('pain').then(items => items.forEach(it => { if (it.name) pain.push({ title: it.name, n: norm(it.name) }); })).catch(() => {})
      : null;
    return Promise.all(lists.concat(painList)).then(() => ({ orders, pain, nicks: [...nicks.values()] }));
  }

  // Чем раньше совпадение, тем выше: с начала названия, с начала слова, где-то внутри
  function score(n, q) {
    const i = n.indexOf(q);
    if (i < 0) return -1;
    if (i === 0) return 0;
    return /[\s\-:.,(«"']/.test(n[i - 1]) ? 1 : 2;
  }
  // Подсветить найденное (ё и е считаются одной буквой; длина строки при этом не меняется)
  function mark(text, q) {
    const low = String(text).toLocaleLowerCase('ru').replace(/ё/g, 'е');
    const i = low.indexOf(q);
    if (i < 0 || !q) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }
  const byScore = (a, b) => a.s - b.s || a.title.length - b.title.length;

  function find(index, q) {
    const groups = [];
    // Заказы: одно название в одном разделе — одна строка, заказчики через запятую
    const seen = new Map();
    index.orders.forEach(o => {
      const s = score(o.n, q);
      if (s < 0) return;
      const key = o.list.id + '|' + o.n;
      if (seen.has(key)) { seen.get(key).nicks.push(o.nick); return; }
      seen.set(key, Object.assign({ s, nicks: [o.nick] }, o));
    });
    const orders = [...seen.values()].map(o => ({
      s: o.s, title: o.title, icon: o.list.icon,
      href: o.list.page + '#show=' + encodeURIComponent(o.title),
      sub: [o.list.label, STATUS[o.status], 'заказ от ' + o.nicks.slice(0, 2).join(', ') + (o.nicks.length > 2 ? ' и др.' : '')].filter(Boolean).join(' · '),
    })).concat(index.pain.map(p => ({ s: score(p.n, q), title: p.title, icon: 'flame', href: 'pain-games.html#show=' + encodeURIComponent(p.title), sub: 'Боль · игра в пуле' })).filter(p => p.s >= 0))
      .sort(byScore).slice(0, LIMIT.order);
    if (orders.length) groups.push(['Заказы', orders]);

    // Зрители: ник → раздел, где у него больше всего заказов (остальные разделы перечислены в подписи)
    const nicks = index.nicks.map(v => ({ v, s: score(v.n, q) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s || a.v.nick.length - b.v.nick.length)
      .slice(0, LIMIT.nick).map(({ v, s }) => {
        const per = [...v.lists].sort((a, b) => b[1] - a[1]);
        return {
          s, title: v.nick, icon: 'user', href: per[0][0].page + '#nick=' + encodeURIComponent(v.nick),
          sub: per.map(([l, c]) => `${l.label} ${c}`).join(' · '),
        };
      });
    if (nicks.length) groups.push(['Зрители', nicks]);

    const pages = siteModules.list().filter(m => m.page && siteModules.isOn(m) && (!siteModules.isPrivate(m) || siteModules.streamer()))
      .map(m => ({ s: score(norm(m.title), q), title: m.title, icon: 'pin', href: m.page, sub: 'Раздел сайта' }))
      .filter(p => p.s >= 0).sort(byScore).slice(0, LIMIT.page);
    if (pages.length) groups.push(['Разделы', pages]);
    // Группа с самым точным совпадением — первой (ник «Mono…» выше, чем «…mono» в середине названия)
    const best = list => Math.min(...list.map(r => r.s));
    return groups.sort((a, b) => best(a[1]) - best(b[1]));
  }

  function attach(box) {
    if (box.dataset.ready) return;
    box.dataset.ready = '1';
    const input = box.querySelector('.site-search__input');
    const out = box.querySelector('.site-search__results');
    let active = -1;
    const items = () => [...out.querySelectorAll('.site-search__item')];
    const setActive = i => {
      const all = items();
      active = all.length ? (i + all.length) % all.length : -1;
      all.forEach((el, k) => el.classList.toggle('is-active', k === active));
      if (all[active]) all[active].scrollIntoView({ block: 'nearest' });
    };
    const close = () => { out.hidden = true; active = -1; };

    async function run() {
      const q = norm(input.value);
      if (q.length < 2) { close(); return; }
      if (!indexReady) indexReady = buildIndex();
      out.hidden = false;
      if (!out.innerHTML) out.innerHTML = '<div class="site-search__empty">Ищу...</div>';
      const index = await indexReady;
      if (norm(input.value) !== q) return;   // пока грузилось, напечатали дальше
      const groups = find(index, q);
      out.innerHTML = groups.length ? groups.map(([title, list]) => `<div class="site-search__group">${title}</div>` + list.map(r =>
        `<a class="site-search__item" href="${esc(r.href)}">${icon(r.icon)}<span class="site-search__text">` +
        `<span class="site-search__title">${mark(r.title, q)}</span><span class="site-search__sub">${esc(r.sub)}</span></span></a>`).join('')).join('')
        : '<div class="site-search__empty">Ничего не нашлось. Попробуй часть названия или ника.</div>';
      setActive(0);
    }

    input.addEventListener('input', run);
    input.addEventListener('focus', () => { if (norm(input.value).length >= 2) run(); });
    input.addEventListener('blur', close);
    // Клик по результату не должен уводить фокус из поля (иначе список закроется раньше перехода)
    out.addEventListener('mousedown', e => e.preventDefault());
    out.addEventListener('click', () => { input.value = ''; close(); input.blur(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setActive(active + (e.key === 'ArrowDown' ? 1 : -1)); }
      else if (e.key === 'Enter') {
        const el = items()[active];
        if (el) { e.preventDefault(); el.click(); }
      } else if (e.key === 'Escape') { input.value = ''; close(); input.blur(); }
    });
    if (document.activeElement === input) run();
  }

  window.siteSearch = { attach };
})();
