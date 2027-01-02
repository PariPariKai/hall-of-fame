// Код страницы admin.html (раздел admin): список вкладок, список записей, редактор, вход.
// Каждый раздел сайта — файл data/<раздел>.json; схема раздела (поля, строка списка, фильтры) — его объект ...Section
// в файле admin-<что>.js рядом. Список, поиск, фильтры и редактор общие; у части разделов есть быстрая панель.
// Файлы админки делят одну область видимости и подключаются в admin.html по порядку: admin-core.js первым, этот последним.
'use strict';

// ===================== список разделов =====================
const SECTIONS = [
  ordersSection({ id: 'movies', list: 'movies', label: 'Фильмы', icon: 'film', page: 'movies.html', one: 'Фильм', statuses: WATCH, year: true, format: true, scheduled: true, tonight: true,
    types: { movie: 'Фильм', youtube: 'YouTube', other: 'Другое' }, urlHint: 'пусто: робот сам найдёт Кинопоиск', urlPh: 'https://www.kinopoisk.ru/film/...' }),
  ordersSection({ id: 'anime', list: 'anime', label: 'Аниме', icon: 'torii', page: 'anime.html', one: 'Аниме', statuses: WATCH, year: true, format: true, scheduled: true, progress: 'episodes',
    urlHint: 'пусто: робот найдёт Кинопоиск или Shikimori' }),
  ordersSection({ id: 'series', list: 'series', label: 'Сериалы', icon: 'tv', page: 'series.html', one: 'Сериал', statuses: WATCH, year: true, format: true, scheduled: true, progress: 'episodes',
    urlHint: 'пусто: робот сам найдёт Кинопоиск' }),
  ordersSection({ id: 'games', list: 'games', label: 'Игры', icon: 'gamepad', page: 'games.html', one: 'Игра', statuses: PLAY, progress: 'percent', doneDate: 'Закрыт',
    urlHint: 'пусто: робот сам найдёт Steam', urlPh: 'https://store.steampowered.com/app/...' }),
  painSection,
  ticketsSection, viewersSection, winnersSection, suggestSection, clicksSection,
  prizesSection, friendsSection, pricesSection, scheduleSection, configSection, modulesSection, wheelsSection,
  templatesSection, screensSection, chatSection, treeSection,
];
const SEC = Object.fromEntries(SECTIONS.map(s => [s.id, s]));
let current = SECTIONS[0];
const views = {}; // id → { filter, sort, q }

// ===================== вкладки =====================
// Страницы со своими настройками (не из data/*.json) — ссылкой рядом с вкладками
const EXTERNAL_TABS = [
  { group: 'Стрим', href: 'cards.html', icon: 'zap', label: 'Рулетка хаоса', title: 'Настройки рулетки хаоса — на отдельной странице' },
  { group: 'Стрим', href: 'masks.html?debug', icon: 'sparkles', label: 'Маски на вебку', title: 'Маски, кадр и ссылка для OBS — на отдельной странице' },
];
function renderTabs() {
  const groups = [...new Set(SECTIONS.map(s => s.group).concat(EXTERNAL_TABS.map(x => x.group)))];
  $('tabs').innerHTML = groups.map(g => `<div class="tabs__group"><span class="tabs__label">${g}</span>${SECTIONS.filter(s => s.group === g)
    .map(s => `<button type="button" class="chip${s === current ? ' is-active' : ''}" data-tab="${s.id}">${icon(s.icon)}${esc(s.label)}</button>`).join('')
    + EXTERNAL_TABS.filter(x => x.group === g)
      .map(x => `<a class="chip" href="${x.href}" target="_blank" rel="noopener" title="${esc(x.title || '')}">${icon(x.icon)}${esc(x.label)}${icon('external')}</a>`).join('')}</div>`).join('');
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) location.hash = b.dataset.tab; });
window.addEventListener('hashchange', () => openTab(location.hash.slice(1)));

async function openTab(id) {
  const sec = SEC[id] || SECTIONS[0];
  current = sec;
  renderTabs();
  const v = views[sec.id] || (views[sec.id] = { filter: 'all', sort: (sec.sorts || [{ id: '' }])[0].id, q: '' });
  $('q').placeholder = sec.search || '';
  $('q').value = v.q;
  const key = sec.data || sec.id; // «Расписание» правит файл раздела «Настройки» — одна копия на оба
  if (!files[key]) {
    $('list').hidden = true; $('panel').hidden = true;
    $('loading').hidden = false; $('loading').textContent = 'Загружаю...';
    try { files[key] = await readFile(sec.path); }
    catch (err) { $('loading').textContent = err.message; return; }
    if (current !== sec) return; // пока грузили, переключились на другую вкладку
    $('loading').hidden = true;
  }
  render();
}

// ===================== список =====================
function render() {
  const sec = current;
  $('page-link').innerHTML = sec.page ? ` · <a href="${sec.page}" style="color:inherit">${esc(sec.label)} на сайте</a>` : '';
  if (sec.panel) { $('panel').hidden = false; sec.panel(sec, $('panel-body')); } else $('panel').hidden = true;
  $('list').hidden = !!sec.form;
  if (sec.form) return;
  const view = views[sec.id];
  const all = items(sec.id);
  $('add-label').textContent = sec.addLabel;
  $('f-status').innerHTML = sec.filters.length > 1 ? sec.filters.map(f => `<button type="button" class="chip${view.filter === f.id ? ' is-active' : ''}" data-v="${f.id}">${esc(f.label)} <span class="count">${all.filter(f.fn).length}</span></button>`).join('') : '';
  $('f-sort').innerHTML = sec.sorts.length > 1 ? sec.sorts.map(f => `<button type="button" class="chip${view.sort === f.id ? ' is-active' : ''}" data-v="${f.id}">${esc(f.label)}</button>`).join('') : '';
  const filter = (sec.filters.find(f => f.id === view.filter) || sec.filters[0]).fn;
  const sortFn = (sec.sorts.find(f => f.id === view.sort) || sec.sorts[0]).fn;
  const q = low(view.q.trim());
  let list = all.filter(filter).filter(it => !q || sec.match(it, q));
  if (sortFn) list = list.slice().sort(sortFn);
  $('count').textContent = (sec.note ? sec.note + ' ' : '') + `Показано ${list.length} из ${all.length}`;
  $('items').innerHTML = list.map(it => {
    const r = sec.row(it);
    return `<li class="item${r.blank ? ' item--blank' : ''}${r.lines ? ' item--lines' : ''}" data-id="${esc(it.id)}" tabindex="0">
      <div class="item__poster${r.shape ? ' item__poster--' + r.shape : ''}"${bg(r.poster)}></div>
      <div><div class="item__title">${esc(r.title)}${r.small ? `<small>${esc(r.small)}</small>` : ''}</div><div class="item__sub">${esc(r.sub || '')}</div></div>
      <div class="item__nick">${r.copy != null ? `<button type="button" class="copy-btn" data-copy>${icon('copy')}Копировать</button>` : esc(r.nick || '')}</div>
      <div class="item__status">${r.tag ? `<span class="tag tag--${r.tag.tone}">${esc(r.tag.label)}</span>` : ''}</div>
      <div class="item__rating">${esc(r.aux || '')}</div>
      <div class="item__date">${r.date || ''}</div></li>`;
  }).join('') || '<li class="empty-state" style="padding:20px">Ничего не нашлось</li>';
}
const view = () => views[current.id];
// Подсказки под полями (suggest-list.js): зрители из базы плюс ники из открытого раздела
SugList(el => {
  if (el.dataset.sug !== 'nicks') return JSON.parse(el.dataset.sug).map(text => ({ text }));
  const nicks = new Set(items('viewers').concat(current.form ? [] : items(current.id)).map(x => x.nick).filter(Boolean));
  // в «Личных фразах» чата не предлагаем тех, кто уже добавлен
  if (el.dataset.gu) chatDraft().greet.users.forEach((u, i) => { if (String(i) !== el.dataset.gu) nicks.forEach(n => { if (low(n) === ChatKit.login(u.nick)) nicks.delete(n); }); });
  return [...nicks].sort((a, b) => a.localeCompare(b)).map(text => ({ text, img: avatarOf(text), letter: true }));
});
$('f-status').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { view().filter = b.dataset.v; render(); } });
$('f-sort').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { view().sort = b.dataset.v; render(); } });
$('q').addEventListener('input', e => { view().q = e.target.value; render(); });
// Кнопка «Копировать» (шаблоны) — текст в буфер, редактор не открываем
async function copyFromList(btn) {
  const it = items(current.id).find(x => x.id === btn.closest('.item').dataset.id);
  const text = it ? current.row(it).copy : '';
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { // без доступа к буферу — через выделение
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { /* не вышло */ }
    ta.remove();
  }
  if (!ok) return toast('Не вышло скопировать — открой шаблон и скопируй вручную.', true);
  btn.classList.add('is-done');
  btn.innerHTML = icon('check') + 'Скопировано';
  setTimeout(() => { btn.classList.remove('is-done'); btn.innerHTML = icon('copy') + 'Копировать'; }, 1500);
}
const openFromList = e => {
  const copyBtn = e.target.closest('[data-copy]');
  if (copyBtn) { if (e.type === 'click') copyFromList(copyBtn); return; }
  const li = e.target.closest('.item');
  if (li && (e.type === 'click' || e.key === 'Enter')) openEditor(current, items(current.id).find(it => it.id === li.dataset.id));
};
$('items').addEventListener('click', openFromList);
$('items').addEventListener('keydown', openFromList);
// Кнопки «Изменить» в панелях
$('panel-body').addEventListener('click', e => {
  const b = e.target.closest('[data-edit]');
  if (b) openEditor(current, items(current.id).find(it => it.id === b.dataset.edit));
});

// ===================== редактор =====================
const ed = $('editor'), form = $('ed-form');
let editing = null;
function openEditor(sec, it) {
  editing = { sec, it: it || null };
  const v = it || sec.defaults();
  $('ed-title').textContent = it ? sec.one : sec.addLabel;
  const links = sec.id === 'viewers' && it && it.nick;
  $('ed-fields').innerHTML = sec.fields.map(f => fieldHTML(f, v[f.k] == null ? '' : v[f.k])).join('') + (links ? '<div class="vl" id="ed-links"></div>' : '');
  $('ed-delete').hidden = !it;
  $('ed-delete').innerHTML = icon('x') + (links ? 'Удалить только карточку' : 'Удалить');
  if (links) viewerLinksBox(it);
  ed.showModal();
  if (!it) { const first = $('ed-fields').querySelector('input,textarea,select'); if (first) first.focus(); }
}
// Превью картинки обновляется при вводе ссылки
$('ed-fields').addEventListener('input', e => {
  const p = $('ed-fields').querySelector(`[data-preview="${e.target.name}"]`);
  if (p) p.setAttribute('style', `background-image:url("${e.target.value.trim().replace(/"/g, '%22')}")`);
});
// Карточка зрителя: удалить одну его запись или зрителя целиком
$('ed-fields').addEventListener('click', e => {
  const one = e.target.closest('[data-vl-del]'), all = e.target.closest('[data-vl-all]');
  if (one) dropLink(editing.it, one.dataset.vlDel, one.dataset.vlId, one);
  if (all) dropViewer(editing.it, all);
});
const closeEditor = () => ed.close();
$('ed-close').addEventListener('click', closeEditor);
$('ed-cancel').addEventListener('click', closeEditor);
form.addEventListener('submit', async e => {
  e.preventDefault();
  const { sec, it } = editing;
  const vals = Object.fromEntries(sec.fields.map(f => [f.k, readField(form, f)]));
  sec.fields.forEach(f => { if (f.type === 'nick' && vals[f.k]) vals[f.k] = canonNick(vals[f.k], sec); });
  if (sec.normalize) sec.normalize(vals, it);
  const name = sec.title(vals);
  const ok = await save(sec, it ? `правка «${name}»` : `новая запись «${name}»`, data => {
    if (it) Object.assign(byId(data, it.id), vals);
    else data.items.push(blankItem(data, vals));
  }, [$('ed-save'), $('ed-delete')]);
  if (ok) closeEditor();
  // Поменяли ник в карточке зрителя — предлагаем перенести на него и заказы
  if (ok && sec.id === 'viewers' && it && it.nick !== vals.nick) renameNick(it.nick, vals.nick, $('ed-save'), 'Ник зрителя сменён. Перенести на новый ник и остальное?\n\n');
});
$('ed-delete').addEventListener('click', async () => {
  const { sec, it } = editing;
  if (!it || !confirm(`Удалить «${sec.title(it)}» насовсем?\nВернуть можно будет только через историю git.`)) return;
  const ok = await save(sec, `удалено «${sec.title(it)}»`, data => {
    byId(data, it.id);
    data.items = data.items.filter(x => x.id !== it.id);
  }, [$('ed-save'), $('ed-delete')]);
  if (ok) closeEditor();
});
$('add').addEventListener('click', () => openEditor(current, null));

// ===================== запуск =====================
async function start() {
  $('loading').hidden = false;
  $('loading').textContent = 'Загружаю...';
  $('auth').hidden = true;
  $('app').hidden = true;
  try {
    // Пускаем только с токеном, у которого есть право записи в этот репозиторий.
    // Любой токен GitHub умеет читать публичный репозиторий, поэтому одного «токен работает» мало.
    if (!(await siteGit.canWrite())) {
      siteGit.setToken('');
      $('loading').hidden = true;
      showAuth('Этот токен не подходит: у него нет права записи в репозиторий ' + siteGit.repo + '.');
      return;
    }
    // Настройки (расписание) и зрители (ники, аватарки) нужны всем вкладкам
    const [cfg, viewers, om, pm, user] = await Promise.all([
      readFile('data/config.json'), readFile('data/viewers.json'),
      fetch('orders-meta.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
      fetch('pain-meta.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
      siteGit.user(),
    ]);
    files.config = cfg; files.viewers = viewers;
    ordersMeta = (om && om.items) || {};
    painMeta = (pm && pm.games) || {};
    $('who').textContent = user.login ? 'Вход: ' + user.login : 'Токен подключён';
    $('loading').hidden = true;
    $('app').hidden = false;
    await openTab(location.hash.slice(1));
  } catch (err) {
    console.error(err);
    $('loading').hidden = true;
    showAuth(err.message);
  }
}
function showAuth(error) {
  $('auth').hidden = false;
  $('app').hidden = true;
  $('auth-error').hidden = !error;
  $('auth-error').textContent = error || '';
}
$('auth-form').addEventListener('submit', e => {
  e.preventDefault();
  siteGit.setToken($('auth-token').value.trim());
  $('auth-token').value = '';
  start();
});
$('logout').addEventListener('click', () => {
  if (!confirm('Убрать токен из этого браузера? Чтобы снова править, понадобится вставить его заново.')) return;
  siteGit.setToken('');
  showAuth();
});
// Дата «сегодня» меняется в полночь — раз в несколько минут перерисовываем панель (если ничего не печатаем)
setInterval(() => {
  if (!files[current.id] || !current.panel || ed.open || (document.activeElement && document.activeElement.closest('#panel'))) return;
  current.panel(current, $('panel-body'));
}, 5 * 60000);

if (siteGit.token) start(); else { $('loading').hidden = true; showAuth(); }
