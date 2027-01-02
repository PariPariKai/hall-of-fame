// Код страницы experiments.html (раздел experiments). Подключается из experiments.html, после lang.js (надписи), feedback.js (форма отзыва) и clicks.js (счётчик кликов).
'use strict';
const t = XLang.t;
const KINDS = {game: 'gamepad', mod: 'wrench', tool: 'bot', site: 'code', other: 'flask'};   // вид → иконка
const STATUSES = {done: 'tag--done', testing: 'tag--show', wip: 'tag--paused', soon: 'tag--paused'};   // статус → цвет метки
const LINKS = {play: 'play', download: 'download', video: 'video', source: 'code', page: 'external'};   // вид ссылки → иконка
// Облака для кнопок скачивания: логотип + название. host в data/experiments.json: gdrive | yadisk | itch | github | chrome
// Браузеры на Chromium для кнопки расширения: links[].browsers = ['edge', 'brave', 'yandex', 'opera']
const BROWSERS = {
  edge: {name: 'Microsoft Edge', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#0c74d5"/><path d="M3.2 15.6C4.4 10 9.6 7.4 13.6 8.6c3.2 1 4.6 3.6 3.6 5.6-.8 1.6-3.4 1.8-5.4 1-1.6-.6-2.2-2-1.4-3.2-3 .6-4.4 3.6-3.4 6.2C5.6 17.4 4 16.6 3.2 15.6Z" fill="#3fd34a"/></svg>'},
  brave: {name: 'Brave', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 7.5 3 4 6.5l.6 2-.6 1.6 2.4 8.4L12 22l5.6-3.5L20 10.1l-.6-1.6.6-2L16.5 3Z" fill="#fb542b"/><path d="M8.6 9.4 12 8l3.4 1.4-1 3.2-2.4 3-2.4-3Z" fill="#fff"/></svg>'},
  yandex: {logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#fc3f1d"/><path d="M13.2 6.5h-1.3c-2.2 0-3.5 1.2-3.5 3.1 0 1.6.8 2.5 2.3 3.5L8.3 17.5h1.9l2.4-4h.6v4h1.7v-11Zm-.9 5.7h-.5c-1.2 0-1.8-.8-1.8-2.4s.7-2.1 1.8-2.1h.5Z" fill="#fff"/></svg>'},
  opera: {name: 'Opera', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="9.5" ry="10" fill="#ff1b2d"/><ellipse cx="12" cy="12" rx="4.2" ry="7.4" fill="#fff"/></svg>'},
};

const HOSTS = {
  gdrive: {logo: '<svg viewBox="0 0 87.3 78" aria-hidden="true"><path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/><path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="#00ac47"/><path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.5l5.85 11.5z" fill="#ea4335"/><path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/><path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/><path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/></svg>'},
  itch: {name: 'itch.io', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="5" fill="#fa5c5c"/><path d="M5 9.5 6.5 5h11L19 9.5a1.75 1.75 0 0 1-3.5 0 1.75 1.75 0 0 1-3.5 0 1.75 1.75 0 0 1-3.5 0 1.75 1.75 0 0 1-3.5 0Z" fill="#fff"/><path d="M6.5 12.2v6.3h11v-6.3" fill="#fff"/><circle cx="10" cy="15.3" r="1.1" fill="#fa5c5c"/><circle cx="14" cy="15.3" r="1.1" fill="#fa5c5c"/></svg>'},
  github: {name: 'GitHub', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#181717" d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8 0 3.2.9.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1 .9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3"/></svg>'},
  chrome: {name: 'Chrome Web Store', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#db4437" d="M12 12 3.34 7A10 10 0 0 1 20.66 7Z"/><path fill="#f4b400" d="M12 12 20.66 7A10 10 0 0 1 12 22Z"/><path fill="#0f9d58" d="M12 12 12 22A10 10 0 0 1 3.34 7Z"/><circle cx="12" cy="12" r="4.6" fill="#fff"/><circle cx="12" cy="12" r="3.6" fill="#4285f4"/></svg>'},
  yadisk: {logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 19H8a6 6 0 1 1 1.1-11.9A6.5 6.5 0 0 1 21 10.5a4.3 4.3 0 0 1-3.5 8.5z" fill="#ffcc00" stroke="#d99a00" stroke-width="1.2"/></svg>'},
};
const hostName = k => t('hosts')[k] || HOSTS[k].name, browserName = k => t('browsers')[k] || BROWSERS[k].name;   // названия, которые переводятся, — в lang.js
const state = {items: [], intro: null, kind: 'all', timers: []};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function iconEl(name) { const s = el('span'); s.innerHTML = icon(name); return s.firstChild; }
function fmtDate(s) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s || '');
  if (!m) return '';
  const text = new Intl.DateTimeFormat(XLang.lang === 'ru' ? 'ru-RU' : 'en-US', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(Date.UTC(m[1], m[2] - 1, m[3]));
  return text.replace(/\s*г\.$/, '');
}
const kindOf = x => KINDS[x.kind] ? x.kind : 'other';
const list = v => (Array.isArray(v) ? v : []).filter(s => typeof s === 'string' && s.trim());

function buildList(label, items, iconName) {
  const box = el('div');
  box.append(el('div', 'xcard__label', label));
  const ul = el('ul', 'xcard__list');
  items.forEach(t => { const li = el('li'); li.append(iconEl(iconName), el('span', '', t)); ul.append(li); });
  box.append(ul);
  return box;
}

function buildCard(item) {
  const x = XLang.pick(item), kind = KINDS[kindOf(x)], status = STATUSES[x.status];
  const li = el('li', 'xcard' + (x.status === 'testing' ? ' is-testing' : ''));
  li.id = x.id || '';
  if (/^#[0-9a-f]{3,8}$/i.test(x.accent || '')) li.style.setProperty('--accent', x.accent);

  const cover = el('div', 'xcard__cover');
  const shots = list(x.gallery);
  if (shots.length) {
    cover.classList.add('has-img', 'has-gallery');
    cover.append(...buildGallery(shots, x.title || ''));
  } else if (x.cover) {
    const img = el('img');
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.src = x.cover;
    img.onerror = () => { img.remove(); cover.classList.remove('has-img'); };
    cover.classList.add('has-img');
    cover.append(img);
  }
  const big = el('div', 'xcard__kind-ic'); big.innerHTML = icon(kind);
  const tags = el('div', 'xcard__tags');
  const kindTag = el('span', 'tag tag--queue'); kindTag.append(iconEl(kind), t('kinds')[kindOf(x)][0]);
  tags.append(kindTag);
  if (status) tags.append(el('span', 'tag ' + status, t('statuses')[x.status]));
  cover.append(big, tags);
  if (x.badge && x.badge.value) {
    const badge = el('div', 'xcard__badge');
    badge.append(el('b', '', x.badge.value));
    if (x.badge.label) badge.append(el('span', '', x.badge.label));
    cover.append(badge);
  }

  const body = el('div', 'xcard__body');
  const head = el('div', 'xcard__head');
  head.append(el('h2', 'xcard__title', x.title || t('untitled')));
  const meta = el('div', 'xcard__meta');
  const ai = list(x.ai);
  if (ai.length) { const s = el('span', '', t('madeWith')); s.append(el('b', '', ai.join(', '))); meta.append(s); }
  if (x.version) meta.append(el('span', '', `${t('version')} ${x.version.replace(/^Версия\s+/i, '')}`));
  if (fmtDate(x.date)) meta.append(el('span', '', fmtDate(x.date)));
  if (meta.childNodes.length) head.append(meta);
  body.append(head);
  if (x.summary) body.append(el('p', 'xcard__summary', x.summary));
  if (list(x.requirements).length) body.append(buildList(t('needs'), list(x.requirements), 'chevron'));
  // "Что внутри" и "Как это сделано" спрятаны под кнопки в один ряд, чтобы карточка не вываливала всё сразу
  const more = el('div', 'xcard__more');
  const toggle = (click, label, content) => {
    const d = el('details', 'xcard__story');
    const sum = el('summary'); sum.dataset.click = click; sum.append(iconEl('chevron'), label);
    const box = el('div', 'xcard__story-text'); box.append(...content);
    d.append(sum, box); more.append(d);
  };
  if (list(x.features).length) {
    const ul = el('ul', 'xcard__list');
    list(x.features).forEach(t => { const li = el('li'); li.append(iconEl('check'), el('span', '', t)); ul.append(li); });
    toggle('inside', t('inside'), [ul]);
  }
  if (list(x.story).length) {
    const parts = x.storyTitle ? [el('h3', 'xcard__story-title', x.storyTitle)] : [];
    list(x.story).forEach(t => parts.push(el('p', '', t)));
    toggle('how', x.storyLabel || t('how'), parts);
  }
  if (more.childNodes.length) body.append(more);

  if (x.warning) { const w = el('div', 'xcard__warn'); w.append(iconEl('alert'), el('span', '', x.warning)); body.append(w); }

  const links = (Array.isArray(x.links) ? x.links : []).filter(l => l && LINKS[l.type]);
  if (links.length) {
    const actions = el('div', 'xcard__actions');
    links.forEach((l, i) => {
      const label = t('links')[l.type], ready = /^(https?:\/\/|[\w.\-\/]+$)/.test(l.url || '');
      const a = el('a', 'btn' + (i === 0 ? ' btn--main' : '') + (ready ? '' : ' is-off'));
      const host = HOSTS[l.host];
      if (host) { const logo = el('span', 'btn__logo'); logo.innerHTML = host.logo; a.append(logo); }
      else a.append(iconEl(LINKS[l.type]));
      a.append(l.label || (host ? `${label} · ${hostName(l.host)}` : label));
      if (l.size) a.append(el('span', 'btn__size', '· ' + l.size));
      const br = (Array.isArray(l.browsers) ? l.browsers : []).filter(k => BROWSERS[k]);
      if (br.length) {
        const row = el('span', 'btn__browsers');
        br.forEach(k => { const m = el('span', 'btn__logo btn__logo--mini'); m.title = browserName(k); m.innerHTML = BROWSERS[k].logo; row.append(m); });
        a.append(row);
        a.title = 'Chrome, ' + br.map(browserName).join(', ');
      }
      if (!ready) a.append(el('span', 'btn__size', t('soon')));
      if (ready) {
        a.href = l.url; a.dataset.click = XClicks.key(l);
        if (/^https?:/.test(l.url)) { a.target = '_blank'; a.rel = 'noopener'; }
        if (l.type === 'download' && !/^https?:/.test(l.url)) a.download = '';
      } else a.setAttribute('aria-disabled', 'true');
      actions.append(a);
    });
    if (XFeedback.can(item)) {
      const b = el('button', 'btn btn--ghost xcard__feedback');
      b.type = 'button'; b.dataset.feedback = item.id; b.dataset.click = 'feedback'; b.setAttribute('aria-label', t('cardFeedbackFor', {name: x.title}));
      b.append(iconEl('message'), t('cardFeedback'));
      actions.append(b);
    }
    body.append(actions);
  }

  li.append(cover, body);
  return li;
}

// Обложка-галерея. Картинки грузятся по мере листания (текущая и следующая), а не все сразу.
function buildGallery(shots, title) {
  const n = shots.length, box = el('div', 'xgal');
  const imgs = shots.map((src, i) => {
    const img = el('img');
    img.alt = t('shot', {title, i: i + 1, n}); img.decoding = 'async'; img.draggable = false; img.dataset.src = src;
    box.append(img);
    return img;
  });
  imgs[0].loading = 'lazy';
  const load = i => { if (!imgs[i].src) imgs[i].src = imgs[i].dataset.src; };
  const parts = [box], dots = [];
  let cur = 0;
  const show = i => {
    cur = (i + n) % n;
    load(cur);
    if (n > 1) load((cur + 1) % n);
    imgs.forEach((im, k) => im.classList.toggle('is-on', k === cur));
    dots.forEach((d, k) => { d.classList.toggle('is-on', k === cur); d.setAttribute('aria-current', k === cur ? 'true' : 'false'); });
  };
  // Сама листается раз в 6 секунд, пока зритель её не трогал; при наведении — пауза
  let auto = n > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches, hover = false;
  const go = i => { auto = false; show(i); };
  if (n > 1) {
    const nav = (cls, label, step) => {
      const b = el('button', 'xgal__nav ' + cls);
      b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = icon('chevron');
      b.addEventListener('click', e => { e.stopPropagation(); go(cur + step); });
      return b;
    };
    const dotsBox = el('div', 'xgal__dots');
    shots.forEach((_, i) => {
      const d = el('button', 'xgal__dot');
      d.type = 'button'; d.setAttribute('aria-label', t('shotN', i + 1));
      d.addEventListener('click', e => { e.stopPropagation(); go(i); });
      dots.push(d); dotsBox.append(d);
    });
    parts.push(nav('xgal__nav--prev', t('prev'), -1), nav('xgal__nav--next', t('next'), 1), dotsBox);
    // Свайп пальцем или мышью
    let x0 = null, swiped = false;
    box.addEventListener('pointerdown', e => { x0 = e.clientX; swiped = false; });
    box.addEventListener('pointerup', e => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { swiped = true; go(cur + (dx < 0 ? 1 : -1)); }
    });
    box.addEventListener('click', () => { if (!swiped) { auto = false; openLightbox(shots, cur, title, show); } });
    box.addEventListener('pointerenter', () => { hover = true; });
    box.addEventListener('pointerleave', () => { hover = false; });
    state.timers.push(setInterval(() => { if (auto && !hover && !document.hidden && box.isConnected) show(cur + 1); }, 6000));
  } else box.addEventListener('click', () => openLightbox(shots, 0, title, show));
  show(0);
  return parts;
}

// Просмотр на весь экран. onChange — чтобы обложка карточки догнала листание в просмотрщике.
function openLightbox(shots, start, title, onChange) {
  const n = shots.length, back = document.activeElement;
  let cur = start, swiped = false;
  const lb = el('div', 'lightbox');
  lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', title);
  const img = el('img'), count = el('div', 'lightbox__count');
  const btn = (cls, label, ic) => { const b = el('button', 'lightbox__btn ' + cls); b.type = 'button'; b.setAttribute('aria-label', label); b.innerHTML = icon(ic); return b; };
  const close = btn('lightbox__close', t('close'), 'x');
  const show = i => {
    cur = (i + n) % n;
    img.src = shots[cur]; img.alt = t('shot', {title, i: cur + 1, n});
    count.textContent = `${cur + 1} / ${n}`;
    if (n > 1) new Image().src = shots[(cur + 1) % n];
    if (onChange) onChange(cur);
  };
  const onKey = e => {
    if (e.key === 'Escape') shut();
    else if (e.key === 'ArrowRight' && n > 1) show(cur + 1);
    else if (e.key === 'ArrowLeft' && n > 1) show(cur - 1);
  };
  const shut = () => {
    lb.remove(); document.removeEventListener('keydown', onKey);
    document.documentElement.style.overflow = '';
    if (back && back.focus) back.focus({preventScroll: true});
  };
  lb.append(img, close);
  if (n > 1) {
    const prev = btn('lightbox__prev', t('prev'), 'chevron'), next = btn('lightbox__next', t('next'), 'chevron');
    prev.addEventListener('click', e => { e.stopPropagation(); show(cur - 1); });
    next.addEventListener('click', e => { e.stopPropagation(); show(cur + 1); });
    lb.append(prev, next, count);
    let x0 = null;
    lb.addEventListener('pointerdown', e => { x0 = e.clientX; swiped = false; });
    lb.addEventListener('pointerup', e => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { swiped = true; show(cur + (dx < 0 ? 1 : -1)); }
    });
  }
  close.addEventListener('click', shut);
  // Клик по картинке — следующая, мимо картинки — закрыть
  lb.addEventListener('click', e => {
    if (swiped) return;
    if (e.target === img && n > 1) show(cur + 1);
    else if (e.target === lb) shut();
  });
  document.addEventListener('keydown', onKey);
  document.documentElement.style.overflow = 'hidden';
  document.body.append(lb);
  show(start);
  close.focus();
}

function renderFilters() {
  const counts = new Map();
  state.items.forEach(x => counts.set(kindOf(x), (counts.get(kindOf(x)) || 0) + 1));
  const box = document.getElementById('kind-filters');
  const chips = [['all', t('all'), state.items.length], ...Object.keys(KINDS).filter(k => counts.has(k)).map(k => [k, t('kinds')[k][1], counts.get(k)])];
  box.replaceChildren(...chips.map(([value, label, count]) => {
    const b = el('button', 'chip' + (state.kind === value ? ' is-active' : ''), label + ' ');
    b.type = 'button';
    b.append(el('span', 'count', count));
    b.addEventListener('click', () => { state.kind = value; renderFilters(); render(); });
    return b;
  }));
  // Фильтр нужен, только когда есть из чего выбирать
  box.parentElement.hidden = counts.size < 2;
}

function render() {
  const shown = state.items.filter(x => state.kind === 'all' || kindOf(x) === state.kind);
  const grid = document.getElementById('grid');
  grid.replaceChildren(...shown.map(x => state.cards.get(x)));
  grid.hidden = !shown.length;
}

// Вступление: аватарка и ссылки — из настроек сайта, текст — из data/experiments.json
function renderIntro() {
  introLink('intro-donate', (XLang.lang === 'en' && state.donateEn) || siteProfile.donateUrl);   // иностранцам удобнее другой сервис
  const text = list((XLang.pick(state.intro || {})).text);
  document.getElementById('intro').hidden = !text.length;
  document.getElementById('intro-text').replaceChildren(...text.map(s => el('p', '', s)));
}
function introLink(id, url) {
  const a = document.getElementById(id);
  a.hidden = !/^https:/.test(url);
  if (!a.hidden) a.href = url;
}
function setupIntro(config) {
  const ava = document.getElementById('intro-ava'), src = String(config.streamer_avatar_url || '').replace('70x70', '300x300');
  if (/^https:/.test(src)) { ava.src = src; ava.hidden = false; ava.onerror = () => { ava.hidden = true; }; }
  state.donateEn = String(config.streamer_donate_url_en || '').trim();
  introLink('intro-twitch', siteProfile.channel ? siteProfile.twitchUrl : '');
}

// Всё, что зависит от языка. Зовётся при загрузке и при каждом переключении.
function renderAll() {
  state.timers.splice(0).forEach(clearInterval);
  state.cards = new Map(state.items.map(x => [x, buildCard(x)]));
  const n = state.items.length, testing = state.items.filter(x => x.status === 'testing').length;
  const sub = document.getElementById('subtitle');
  sub.replaceChildren(t('subtitle') + ' · ', el('span', 'accent', t('count', n)));
  if (testing) sub.append(` · ${t('testing')} `, el('span', 'accent', testing));
  renderIntro(); renderFilters(); render();
}

// #streamfit — к карточке, #feedback — к форме, #feedback=streamfit — к форме с выбранной программой
function followHash() {
  const id = decodeURIComponent(location.hash.slice(1)), fb = /^feedback(?:=(.*))?$/.exec(id);
  if (fb) XFeedback.open(fb[1]);
  else if (id) document.getElementById(id)?.scrollIntoView({block: 'start'});
}

async function load() {
  const status = document.getElementById('status');
  const say = key => { status.hidden = !key; if (key) { status.dataset.t = key; status.textContent = t(key); } };
  try {
    const [data, config] = await Promise.all([hof.json('data/experiments.json'), hof.config().catch(() => ({})), siteModules.ready]);
    state.items = (data.experiments || []).filter(x => x && x.title);
    state.intro = data.intro;
    XFeedback.start(state.items, config);
    XClicks.start(config);
    setupIntro(config);
    say(state.items.length ? '' : 'empty');
    renderAll();
    XLang.onChange(renderAll);
    followHash();
    window.addEventListener('hashchange', followHash);
  } catch (err) {
    console.warn('Experiments load failed:', err.message);
    status.className = 'error-state';
    say('failed');
  }
}
load();
