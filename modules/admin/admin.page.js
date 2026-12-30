// Код страницы admin.html (раздел admin). Подключается из admin.html.
(function () {
'use strict';
// Админка: каждый раздел сайта — файл data/<раздел>.json; схема раздела (поля, строка списка, фильтры) — в SECTIONS ниже.
// Список, поиск, фильтры и редактор общие; у части разделов есть быстрая панель (вечер кино, «+1 серия», выдача билетов).
const { readFile, writeFile } = siteGit;

// ===================== мелочи =====================
const $ = id => document.getElementById(id);
// Имя репозитория в подсказке про токен — то, где лежит этот сайт
document.querySelectorAll('.repo-name').forEach(el => { el.textContent = siteGit.repo.split('/')[1]; });
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
let toastTimer = 0;
function toast(text, err) {
  const t = $('toast');
  t.className = 'toast is-on' + (err ? ' toast--err' : '');
  t.innerHTML = icon(err ? 'alert' : 'check') + '<span>' + esc(text) + '</span>';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), err ? 7000 : 3500);
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
const num = s => { const n = parseFloat(String(s == null ? '' : s).replace(',', '.')); return isFinite(n) ? n : null; };
const fmtNum = n => String(Math.round(n * 10) / 10);
const low = s => String(s || '').toLowerCase();
const truthy = s => /^(true|yes|1|да)$/i.test(String(s || '').trim());

// Даты в данных — по часам стримера: «DD.MM.YYYY» и «DD.MM.YYYY HH:MM»
const today = () => { const p = siteTime.parts(new Date()); return { y: p.y, mo: p.mo, d: p.d, wd: p.wd }; };
const todayStr = () => { const t = today(); return `${pad(t.d)}.${pad(t.mo + 1)}.${t.y}`; };
function splitDate(s) { // → {date: 'YYYY-MM-DD', time: 'HH:MM'} для полей ввода
  const m = String(s || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  return m ? { date: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, time: m[4] ? `${pad(m[4])}:${m[5]}` : '' } : { date: '', time: '' };
}
function joinDate(date, time) {
  const m = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` + (time ? ' ' + time : '') : '';
}
const dayNo = s => { const d = siteTime.parse(s); if (!d) return null; const p = siteTime.parts(d); return Date.UTC(p.y, p.mo, p.d) / 864e5; };
const todayNo = () => { const t = today(); return Date.UTC(t.y, t.mo, t.d) / 864e5; };
const ts = s => { const d = siteTime.parse(s); return d ? d.getTime() : 0; };
function human(s) { // «сегодня в 20:00», «завтра в 20:00», «пт, 24 окт в 20:00»
  const d = siteTime.parse(s);
  if (!d) return s || '';
  const p = siteTime.parts(d);
  const hm = siteTime.hasTime(s) ? ` в ${pad(p.h)}:${pad(p.mi)}` : '';
  const diff = dayNo(s) - todayNo();
  if (diff === 0) return 'сегодня' + hm;
  if (diff === 1) return 'завтра' + hm;
  if (diff === -1) return 'вчера' + hm;
  return `${WEEKDAYS[p.wd]}, ${p.d} ${MONTHS[p.mo]}${p.y !== today().y ? ' ' + p.y : ''}${hm}`;
}
const shortDay = s => { const d = siteTime.parse(s); if (!d) return s || ''; const p = siteTime.parts(d); return `${p.d} ${MONTHS[p.mo]} ${p.y}`; };
const bg = url => url ? ` style="background-image:url(&quot;${esc(String(url).replace(/"/g, '%22'))}&quot;)"` : '';

// ===================== общие данные: файлы разделов, обложки роботов, расписание =====================
const files = {};          // id раздела → { sha, data }
let ordersMeta = {}, painMeta = {};
const metaKey = (list, title) => list + '|' + String(title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru').replace(/ё/g, 'е');
const painKey = name => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru');
const items = id => files[id] ? files[id].data.items : [];

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_NAMES = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const config = () => Object.fromEntries(items('config').map(r => [r.key, r.value]));
const schedule = () => {
  const c = config();
  return {
    days: Object.fromEntries(DAY_KEYS.map(k => [k, ('schedule_' + k) in c ? c['schedule_' + k] : (k === 'sat' ? '' : '1')])),
    movie: /^\d{1,2}:\d{2}$/.test(c.movie_time || '') ? c.movie_time.padStart(5, '0') : '20:00',
  };
};

// Правка файла раздела → коммит → перерисовка
async function save(sec, message, mutate, btn) {
  const btns = btn ? [].concat(btn) : [];
  btns.forEach(b => { b.disabled = true; });
  try {
    files[sec.id] = await writeFile(sec.path, files[sec.id], mutate, `${sec.label}: ${message}`);
    if (sec.id === 'tree') trPush();
    if (sec.id === current.id) render();
    toast('Сохранено. На сайте — примерно через минуту.');
    return true;
  } catch (err) {
    console.error(err);
    toast(err.message, true);
    return false;
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}
const byId = (data, id) => {
  const it = data.items.find(x => x.id === id);
  if (!it) throw new Error('Запись не найдена — возможно, её удалили с другого устройства. Обнови страницу.');
  return it;
};
const blankItem = (data, fields) => Object.assign(Object.fromEntries(data.columns.map(c => [c, ''])), fields, { id: newId() });

// ===================== поля редактора =====================
// type: text | number | url | textarea | select | nick | date | datetime | bool | cover
function fieldHTML(f, v) {
  const lab = `<span>${esc(f.label)}${f.hint ? ` <em class="hint-inline">— ${esc(f.hint)}</em>` : ''}</span>`;
  const basis = f.type === 'textarea' || f.wide ? '100%' : (f.w || '160px');
  const style = ` style="flex:1 1 ${basis}"`;
  const ph = f.ph ? ` placeholder="${esc(f.ph)}"` : '';
  const req = f.required ? ' required' : '';
  const name = ` name="${f.k}"`;
  switch (f.type) {
    case 'textarea':
      return `<label class="field"${style}>${lab}<textarea class="inp"${name} rows="${f.rows || 3}"${ph}${req}>${esc(v)}</textarea></label>`;
    case 'select': {
      const opts = f.options.map(([val, text]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(text)}</option>`).join('');
      const extra = v && !f.options.some(([val]) => val === v) ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '';
      return `<label class="field"${style}>${lab}<select class="inp"${name}>${opts}${extra}</select></label>`;
    }
    case 'bool': {
      const on = String(v).trim() === '' ? !!f.emptyOn : truthy(v);
      return `<div class="field"${style}>${lab}<label class="check-line"><input type="checkbox"${name}${on ? ' checked' : ''}>${esc(f.on || 'Да')}</label></div>`;
    }
    case 'date':
      return `<label class="field"${style}>${lab}<input class="inp" type="date"${name} value="${splitDate(v).date}"></label>`;
    case 'datetime': {
      const d = splitDate(v);
      return `<label class="field"${style}>${lab}<input class="inp" type="date" name="${f.k}__d" value="${d.date}"></label>
        <label class="field"${style}><span>Время</span><input class="inp" type="time" name="${f.k}__t" value="${d.time}"></label>`;
    }
    case 'cover':
      return `<div class="cover-field"><div class="item__poster${f.shape ? ' item__poster--' + f.shape : ''}" data-preview="${f.k}"${bg(v)}></div>
        <label class="field">${lab}<input class="inp" type="url"${name} value="${esc(v)}"${ph}></label></div>`;
    default: {
      const type = f.type === 'number' ? 'number' : f.type === 'url' ? 'url' : 'text';
      // suggest — подсказки из списка, но можно вписать и своё
      const extra = (f.type === 'number' ? ` step="${f.step || 'any'}"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}` : '') +
        (f.type === 'nick' ? ' data-sug="nicks" autocomplete="off"' : f.suggest ? ` data-sug="${esc(JSON.stringify(f.suggest()))}" autocomplete="off"` : '');
      return `<label class="field"${style}>${lab}<input class="inp" type="${type}"${name} value="${esc(v)}"${ph}${req}${extra}></label>`;
    }
  }
}
function readField(form, f) {
  const el = form.elements;
  switch (f.type) {
    case 'bool': return el[f.k].checked ? 'TRUE' : 'FALSE';
    case 'date': return joinDate(el[f.k].value);
    case 'datetime': return joinDate(el[f.k + '__d'].value, el[f.k + '__t'].value);
    case 'number': return el[f.k].value === '' ? '' : fmtNum(Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, num(el[f.k].value))));
    default: return el[f.k].value.trim();
  }
}

// ===================== заказы: фильмы, аниме, сериалы, игры =====================
const WATCH = [
  { id: 'watching', label: 'Смотрим', tone: 'active', active: true },
  { id: 'pending', label: 'В очереди', tone: 'queue' },
  { id: 'paused', label: 'На паузе', tone: 'paused' },
  { id: 'watched', label: 'Просмотрено', tone: 'done', done: true },
];
const PLAY = [
  { id: 'playing', label: 'Играем', tone: 'active', active: true },
  { id: 'pending', label: 'В очереди', tone: 'queue' },
  { id: 'completed', label: 'Пройдено', tone: 'done', done: true },
  { id: 'played', label: 'Сыграно', tone: 'played', done: true },
  { id: 'dropped', label: 'Дропнуто', tone: 'dropped', done: true },
];
const FORMAT = ['format', 'Озвучка', 'select', [['', '—'], ['dub', 'Озвучка (dub)'], ['sub', 'Субтитры (sub)']]];

function ordersSection(o) {
  const STATUS = Object.fromEntries(o.statuses.map(s => [s.id, s]));
  const statusOf = it => STATUS[low(it.status)] ? low(it.status) : 'pending';
  const isDone = it => !!STATUS[statusOf(it)].done;
  const isActive = it => !!STATUS[statusOf(it)].active;
  const isUpcoming = it => it.scheduled_at && !isDone(it) && statusOf(it) !== 'paused' && dayNo(it.scheduled_at) >= todayNo();
  const cover = it => {
    if (it.cover_url) return it.cover_url;
    const m = ordersMeta[metaKey(o.list, it.title)];
    if (m && m.found && m.cover) return m.cover;
    const yt = (it.url || '').match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/)([\w-]{11})/);
    return yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : '';
  };
  const progress = it => o.progress === 'episodes'
    ? (it.episodes_watched || it.episodes_total ? `${it.episodes_watched || 0}/${it.episodes_total || '?'} сер.` : '')
    : [it.progress_percent ? it.progress_percent + '%' : '', num(it.hours_played) ? fmtNum(num(it.hours_played)) + ' ч' : ''].filter(Boolean).join(' · ');
  const added = it => ts(it.date_added);
  const completed = it => ts(it.date_completed || it.scheduled_at);
  const rank = it => isActive(it) ? 0 : isUpcoming(it) ? 1 : statusOf(it) === 'pending' ? (it.title ? 2 : 3) : statusOf(it) === 'paused' ? 4 : 5;

  const fields = [
    { k: 'title', label: 'Название', w: '260px', required: true },
    o.year && { k: 'year', label: 'Год', w: '80px', ph: '2024' },
    { k: 'nick', label: 'Заказчик', type: 'nick', required: true },
    o.types && { k: 'type', label: 'Тип', type: 'select', options: Object.entries(o.types) },
    { k: 'status', label: 'Статус', type: 'select', options: o.statuses.map(s => [s.id, s.label]) },
    { k: 'url', label: 'Ссылка', type: 'url', wide: true, hint: o.urlHint, ph: o.urlPh },
    { k: 'cover_url', label: 'Обложка', type: 'cover', hint: 'пусто: робот подберёт' },
    o.progress === 'episodes' && { k: 'episodes_watched', label: 'Просмотрено серий', type: 'number', min: 0, step: 1 },
    o.progress === 'episodes' && { k: 'episodes_total', label: 'Всего серий', type: 'number', min: 0, step: 1 },
    o.progress === 'percent' && { k: 'progress_percent', label: 'Прогресс, %', type: 'number', min: 0, max: 100, step: 1, hint: 'пусто — без концовки' },
    o.progress === 'percent' && { k: 'hours_played', label: 'Наиграно, ч', type: 'number', min: 0, step: 0.1 },
    o.scheduled && { k: 'scheduled_at', label: 'Показ — дата', type: 'datetime' },
    { k: 'rating', label: 'Оценка (0–10)', type: 'number', min: 0, max: 10, step: 0.1 },
    o.format && { k: 'format', label: 'Озвучка', type: 'select', options: FORMAT[3] },
    { k: 'notes', label: 'Вердикт стримера', type: 'textarea' },
    { k: 'date_added', label: 'Заказан', type: 'date' },
    { k: 'date_completed', label: o.doneDate || 'Досмотрен', type: 'date' },
  ].filter(Boolean);

  const sec = {
    id: o.id, label: o.label, icon: o.icon, group: 'Заказы', path: `data/${o.id}.json`, page: o.page, one: o.one,
    addLabel: 'Новый заказ', search: 'Название или заказчик...', fields,
    title: it => it.title || 'Без названия',
    defaults: () => ({ status: 'pending', type: o.types ? Object.keys(o.types)[0] : '', date_added: todayStr() }),
    normalize: v => { if (STATUS[v.status] && STATUS[v.status].done && !v.date_completed) v.date_completed = todayStr(); },
    row: it => {
      const st = statusOf(it);
      const up = isUpcoming(it) && !isActive(it);
      return {
        poster: cover(it), title: sec.title(it), small: it.year, blank: !it.title,
        sub: [o.types ? o.types[it.type] : '', progress(it), it.notes ? '«' + it.notes + '»' : ''].filter(Boolean).join(' · '),
        nick: it.nick,
        tag: up ? { tone: 'show', label: 'Назначен' } : { tone: STATUS[st].tone, label: STATUS[st].label },
        aux: it.rating ? String(it.rating).replace('.', ',') : '',
        date: isUpcoming(it) ? icon('calendar') + ' ' + esc(human(it.scheduled_at))
          : isDone(it) && (it.date_completed || it.scheduled_at) ? esc(shortDay(it.date_completed || it.scheduled_at))
          : it.date_added ? 'заказан ' + esc(shortDay(it.date_added)) : '',
      };
    },
    filters: [
      { id: 'all', label: 'Все', fn: () => true },
      { id: 'queue', label: 'В очереди', fn: it => it.title && statusOf(it) === 'pending' && !isUpcoming(it) },
      { id: 'now', label: o.scheduled ? 'Сейчас и назначены' : 'Сейчас', fn: it => isActive(it) || isUpcoming(it) },
      ...o.statuses.filter(s => s.id !== 'pending' && !s.active).map(s => ({ id: s.id, label: s.label, fn: it => statusOf(it) === s.id })),
      { id: 'blank', label: 'Без названия', fn: it => !it.title },
    ],
    sorts: [
      // Сначала то, что идёт и назначено, потом очередь по давности заказа, внизу — закрытое (свежие сверху)
      { id: 'smart', label: 'По делу', fn: (a, b) => rank(a) - rank(b) ||
        (rank(a) === 1 ? ts(a.scheduled_at) - ts(b.scheduled_at) : rank(a) === 5 ? completed(b) - completed(a) : added(a) - added(b)) },
      { id: 'added', label: 'Новые', fn: (a, b) => added(b) - added(a) },
      { id: 'rating', label: 'Оценка', fn: (a, b) => (num(b.rating) ?? -1) - (num(a.rating) ?? -1) },
      { id: 'title', label: 'А–Я', fn: (a, b) => sec.title(a).localeCompare(sec.title(b), 'ru') },
    ],
    match: (it, q) => low(it.title).includes(q) || low(it.nick).includes(q),
    // для вечера кино и «сейчас смотрим»
    statusOf, isUpcoming, isActive, isDone, cover, STATUS, o,
  };
  sec.panel = sessionPanel;
  return sec;
}

// Карточка заказа для панелей
function filmBlock(sec, it, extra) {
  const c = sec.cover(it);
  return `<div class="film"><div class="film__poster"${bg(c)}>${c ? '' : icon(sec.icon)}</div>
    <div class="film__body"><div class="film__title">${esc(sec.title(it))}${it.year ? ` <small style="color:var(--dim);font-weight:400">${esc(it.year)}</small>` : ''}</div>
    <div class="film__meta"><span>${icon('user')} ${esc(it.nick)}</span>${extra || ''}</div></div></div>`;
}

// Ближайший стримовый день, на который в разделе ещё ничего не назначено
function nextStreamDay(sec) {
  const from = todayNo(), taken = new Set(), sch = schedule();
  items(sec.id).forEach(it => {
    if (it.scheduled_at && sec.statusOf(it) !== 'paused') taken.add(dayNo(it.scheduled_at));
    if (it.date_completed) taken.add(dayNo(it.date_completed));
  });
  for (let n = from; n < from + 15; n++) {
    const d = new Date(n * 864e5);
    if (sch.days[DAY_KEYS[d.getUTCDay()]] && !taken.has(n)) return d.toISOString().slice(0, 10);
  }
  return new Date((from + 1) * 864e5).toISOString().slice(0, 10);
}
// ----- панель раздела: сейчас (оценка, вердикт, серии/часы) + следующий показ или новая игра -----
const PANEL_WORDS = {
  movies: { title: 'Вечер кино', now: 'Смотрим сейчас', next: 'Следующий фильм', pick: 'Фильм из очереди', done: 'Посмотрели', start: 'Начали смотреть', about: 'о фильме', none: 'фильм' },
  anime:  { title: 'Аниме на стриме', now: 'Смотрим сейчас', next: 'Следующий показ', pick: 'Аниме из очереди', done: 'Досмотрели', start: 'Начали смотреть', about: 'об аниме', none: 'аниме' },
  series: { title: 'Сериалы на стриме', now: 'Смотрим сейчас', next: 'Следующий показ', pick: 'Сериал из очереди', done: 'Досмотрели', start: 'Начали смотреть', about: 'о сериале', none: 'сериал' },
  games:  { title: 'Игры на стриме', now: 'Играем сейчас', next: 'Начать новую игру', pick: 'Игра из очереди', done: 'Пройдено', start: 'Начали играть', about: 'об игре', none: 'игру' },
};
const GAME_ENDS = [['completed', 'Пройдено', 'check'], ['played', 'Сыграно', 'gamepad'], ['dropped', 'Дропнуто', 'x']];
const picked = {}; // раздел → id заказа, выбранного переключателем «сейчас»
function sessionPanel(sec, box) {
  const W = PANEL_WORDS[sec.id];
  const eps = sec.o.progress === 'episodes', game = sec.o.progress === 'percent', afisha = !!sec.o.scheduled;
  $('panel-title').innerHTML = icon(sec.icon) + W.title;
  box.innerHTML = '<div class="tonight"><div class="slot" id="slot-now"></div><div class="slot" id="slot-next"></div></div>';
  const all = items(sec.id);
  // Сейчас: то, что смотрим/играем, и назначенное на сегодня (или просроченное и не отмеченное)
  const active = all.filter(sec.isActive);
  const due = all.filter(it => it.scheduled_at && sec.statusOf(it) === 'pending' && dayNo(it.scheduled_at) <= todayNo())
    .sort((a, b) => ts(b.scheduled_at) - ts(a.scheduled_at));
  const candidates = active.concat(due.filter(it => !active.includes(it)));
  const cur = candidates.find(it => it.id === picked[sec.id]) || candidates[0] || null;

  const now = $('slot-now');
  if (!cur) {
    const seen = all.filter(it => sec.isDone(it) && it.date_completed && dayNo(it.date_completed) === todayNo()).pop();
    const st = seen && sec.STATUS[sec.statusOf(seen)];
    now.innerHTML = `<div class="slot__head">${icon('play')}Сегодня</div>` + (seen
      ? filmBlock(sec, seen, `<span class="tag tag--${st.tone}">${st.label}</span>${seen.rating ? `<span class="tag tag--rating">${icon('star')} ${esc(String(seen.rating).replace('.', ','))}</span>` : ''}`) +
        (seen.notes ? `<p class="empty-slot">«${esc(seen.notes)}»</p>` : '') +
        `<div class="row"><button type="button" class="btn btn--ghost" data-edit="${esc(seen.id)}">${icon('pencil')}Изменить</button></div>`
      : `<p class="empty-slot">${game ? 'Сейчас ни во что не играем. Начни игру справа — она появится на главной в «Продолжаем».'
        : `На сегодня ничего не назначено. Назначь ${W.none} справа — появится в афише на главной.`}</p>`);
  } else {
    const st = sec.statusOf(cur);
    const isAct = sec.isActive(cur);
    const when = cur.scheduled_at && !game ? `<span>${icon('calendar')} ${esc(human(cur.scheduled_at))}</span>` : '';
    const prog = eps ? `<span>${icon('tv')} серия ${esc(cur.episodes_watched || 0)} из ${esc(cur.episodes_total || '?')}</span>`
      : game ? `<span>${icon('clock')} ${esc(fmtNum(num(cur.hours_played) || 0))} ч</span>${cur.progress_percent ? `<span>${esc(cur.progress_percent)}%</span>` : ''}` : '';
    const switcher = candidates.length > 1 ? `<div class="chips">${candidates.map(it =>
      `<button type="button" class="chip${it === cur ? ' is-active' : ''}" data-pick="${esc(it.id)}">${esc(sec.title(it))}</button>`).join('')}</div>` : '';
    const stars = Array.from({ length: 10 }, (_, i) => `<button type="button" class="star-btn" data-r="${i + 1}">${i + 1}</button>`).join('');
    const finish = game
      ? GAME_ENDS.map(([id, label, ic], i) => `<button type="button" class="btn${i ? ' btn--ghost' : ' btn--solid'}" data-end="${id}">${icon(ic)}${label}</button>`).join('')
      : `<button type="button" class="btn btn--solid" data-end="watched">${icon('check')}${W.done}</button>`;
    now.innerHTML = `<div class="slot__head">${icon('play')}${isAct ? W.now : 'Сегодня'}</div>${switcher}
      ${filmBlock(sec, cur, when + prog + `<span class="tag tag--${sec.STATUS[st].tone}">${sec.STATUS[st].label}</span>`)}
      ${eps || game ? `<div class="row">
        <button type="button" class="btn btn--sm" id="plus-btn">${icon('plus')}${eps ? '1 серия' : '1 час'}</button>
        ${game ? `<label class="field" style="flex:0 1 150px"><span>Прогресс, %</span><input class="inp" id="prog-inp" type="number" min="0" max="100" step="1" value="${esc(cur.progress_percent)}" placeholder="без концовки"></label>` : ''}
      </div>` : ''}
      <div class="field"><span>Оценка <b class="rating-out" id="rating-out">—</b></span>
        <div class="stars" id="stars">${stars}<button type="button" class="star-btn star-btn--half" data-half title="Добавить половинку">+½</button></div></div>
      <label class="field"><span>Вердикт <em class="hint-inline">— зрители видят на обороте карточки</em></span>
        <textarea class="inp" id="verdict" rows="3" placeholder="Пара слов ${W.about}...">${esc(cur.notes)}</textarea></label>
      <div class="row">
        ${finish}
        ${!isAct ? `<button type="button" class="btn btn--ghost" id="start-btn">${icon('play')}${W.start}</button>` : ''}
        ${eps || game ? `<button type="button" class="btn btn--ghost" id="keep-btn" title="Сохранить оценку и вердикт, не закрывая заказ">${icon('check')}Сохранить</button>` : ''}
        <button type="button" class="btn btn--ghost" data-edit="${esc(cur.id)}">${icon('pencil')}Изменить</button>
      </div>`;
    let rating = num(cur.rating);
    const paint = () => {
      $('rating-out').textContent = rating == null ? '—' : String(rating).replace('.', ',') + ' / 10';
      now.querySelectorAll('.star-btn[data-r]').forEach(b => b.classList.toggle('is-on', rating != null && +b.dataset.r <= Math.floor(rating)));
      now.querySelector('[data-half]').classList.toggle('is-on', rating != null && rating % 1 !== 0);
    };
    paint();
    $('stars').addEventListener('click', e => {
      const b = e.target.closest('.star-btn');
      if (!b) return;
      if ('half' in b.dataset) { if (rating != null && rating < 10) rating = rating % 1 ? Math.floor(rating) : rating + 0.5; }
      else rating = +b.dataset.r === rating ? null : +b.dataset.r;
      paint();
    });
    now.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => { picked[sec.id] = b.dataset.pick; sessionPanel(sec, box); }));
    // Оценка, вердикт и прогресс игры — из полей панели
    const fromPanel = () => {
      const v = { rating: rating == null ? '' : String(rating), notes: $('verdict').value.trim() };
      if (game) v.progress_percent = $('prog-inp').value === '' ? '' : fmtNum(Math.min(100, Math.max(0, num($('prog-inp').value))));
      return v;
    };
    now.querySelectorAll('[data-end]').forEach(b => b.addEventListener('click', () => {
      if (rating == null && !confirm('Закрыть без оценки?')) return;
      const status = b.dataset.end, v = fromPanel();
      save(sec, `«${sec.title(cur)}» — ${sec.STATUS[status].label.toLowerCase()}${rating != null ? ', ' + rating + '/10' : ''}`, data => {
        const x = byId(data, cur.id);
        Object.assign(x, v, { status, date_completed: todayStr() });
        if (eps && parseInt(x.episodes_total, 10)) x.episodes_watched = x.episodes_total;
        if (game && status === 'completed' && x.progress_percent !== '') x.progress_percent = '100';
      }, b);
    }));
    if ($('keep-btn')) $('keep-btn').addEventListener('click', e => {
      const v = fromPanel();
      save(sec, `«${sec.title(cur)}» — оценка и вердикт`, data => { Object.assign(byId(data, cur.id), v); }, e.currentTarget);
    });
    if ($('start-btn')) $('start-btn').addEventListener('click', e => {
      save(sec, `${W.start.toLowerCase()} «${sec.title(cur)}»`, data => { byId(data, cur.id).status = game ? 'playing' : 'watching'; }, e.currentTarget);
    });
    if ($('plus-btn')) $('plus-btn').addEventListener('click', e => {
      if (eps) {
        const n = (parseInt(cur.episodes_watched, 10) || 0) + 1, total = parseInt(cur.episodes_total, 10) || 0;
        save(sec, `«${sec.title(cur)}» — серия ${n}`, data => {
          const x = byId(data, cur.id);
          x.episodes_watched = String(total ? Math.min(n, total) : n);
          if (sec.statusOf(x) === 'pending') x.status = 'watching';
        }, e.currentTarget).then(ok => { if (ok && total && n >= total) toast(`Это была последняя серия — оцени и нажми «${W.done}».`); });
      } else {
        save(sec, `«${sec.title(cur)}» +1 час`, data => {
          const x = byId(data, cur.id);
          x.hours_played = fmtNum((num(x.hours_played) || 0) + 1);
        }, e.currentTarget);
      }
    });
  }

  const nx = $('slot-next');
  const head = `<div class="slot__head">${icon(game ? 'gamepad' : 'calendar')}${W.next}</div>`;
  // Очередь: заказы в ожидании; у аниме и сериалов — и то, что уже смотрим (назначить следующие серии)
  const queue = () => all.filter(it => it.title && !sec.isDone(it) && !sec.isUpcoming(it) &&
    (['pending', 'paused'].includes(sec.statusOf(it)) || (eps && sec.isActive(it))));
  const picker = () => {
    nx.innerHTML = head + `<div class="field pick"><span>${W.pick}</span>
        <input class="inp" id="pick-q" placeholder="Начни вводить название или ник..." autocomplete="off">
        <ul class="pick__list" id="pick-list" hidden></ul></div>
      ${afisha ? `<div class="row">
        <label class="field"><span>Дата</span><input class="inp" id="pick-date" type="date" value="${nextStreamDay(sec)}"></label>
        <label class="field"><span>Время</span><input class="inp" id="pick-time" type="time" value="${schedule().movie}"></label>
      </div>` : ''}
      <div class="row"><button type="button" class="btn btn--solid" id="pick-btn" disabled>${icon(afisha ? 'calendar' : 'play')}${afisha ? 'Назначить' : W.start}</button>
        <span class="hint-inline" id="pick-hint">${afisha ? `Выбери ${W.none} — появится в афише на главной` : 'Выбери игру — статус станет «Играем»'}</span></div>`;
    bindPicker(sec, queue, (chosen, btn) => {
      if (!afisha) return save(sec, `${W.start.toLowerCase()} «${chosen.title}»`, data => { byId(data, chosen.id).status = 'playing'; }, btn);
      const when = joinDate($('pick-date').value, $('pick-time').value);
      if (!when) return toast('Выбери дату', true);
      save(sec, `«${chosen.title}» на ${when}`, data => {
        const it = byId(data, chosen.id);
        it.scheduled_at = when;
        if (sec.statusOf(it) === 'paused') it.status = 'pending';
      }, btn);
    });
  };
  // Следующий показ в афише — назначенное позже текущего (у игр афиши нет — сразу выбор новой игры)
  const next = afisha ? all.filter(it => it !== cur && sec.isUpcoming(it)).sort((a, b) => ts(a.scheduled_at) - ts(b.scheduled_at))[0] : null;
  if (next) {
    nx.innerHTML = head + filmBlock(sec, next, `<span>${icon('calendar')} ${esc(human(next.scheduled_at))}</span>`) +
      `<div class="row"><button type="button" class="btn btn--ghost" data-edit="${esc(next.id)}">${icon('pencil')}Изменить</button>
       <button type="button" class="btn btn--ghost" id="next-more">${icon('plus')}Назначить ещё</button></div>`;
    $('next-more').addEventListener('click', picker);
  } else picker();
}
// Поиск по очереди с выпадающим списком; action(выбранный заказ, кнопка) — что сделать по кнопке
function bindPicker(sec, queue, action) {
  let chosen = null, hl = 0, shown = [];
  const q = $('pick-q'), list = $('pick-list');
  const draw = () => {
    const s = low(q.value.trim());
    shown = queue().filter(it => !s || low(it.title).includes(s) || low(it.nick).includes(s)).slice(0, 40);
    hl = Math.min(hl, Math.max(shown.length - 1, 0));
    list.innerHTML = shown.length
      ? shown.map((it, i) => `<li data-i="${i}" class="${i === hl ? 'is-hl' : ''}"><span>${esc(it.title)}</span><small>${esc(it.nick)}${sec.statusOf(it) === 'paused' ? ' · на паузе' : sec.isActive(it) ? ' · смотрим' : ''}</small></li>`).join('')
      : '<li class="pick__none">В очереди ничего не нашлось</li>';
    list.hidden = false;
  };
  const choose = it => {
    chosen = it; q.value = it.title; list.hidden = true;
    $('pick-btn').disabled = false;
    $('pick-hint').textContent = 'Заказал ' + it.nick;
  };
  q.addEventListener('focus', draw);
  q.addEventListener('input', () => { chosen = null; $('pick-btn').disabled = true; hl = 0; draw(); });
  q.addEventListener('keydown', e => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, shown.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hl = Math.max(hl - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && shown[hl]) { choose(shown[hl]); e.preventDefault(); }
    else if (e.key === 'Escape') list.hidden = true;
  });
  list.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); choose(shown[+li.dataset.i]); } });
  q.addEventListener('blur', () => { list.hidden = true; });
  $('pick-btn').addEventListener('click', e => { if (chosen) action(chosen, e.currentTarget); });
}

// ===================== «Боль»: пул игр рулетки боли =====================
const painSection = {
  id: 'pain', label: 'Боль', icon: 'flame', group: 'Заказы', path: 'data/pain.json', page: 'pain-games.html', one: 'Игра',
  addLabel: 'Добавить игру', search: 'Название игры...',
  fields: [
    { k: 'name', label: 'Название игры', w: '260px', required: true, hint: 'робот сам найдёт обложку в Steam' },
    { k: 'override', label: 'Steam ID или картинка', w: '260px', hint: 'если робот нашёл не ту игру', ph: '211420 или https://...' },
    { k: 'hours', label: 'Наиграно, ч', type: 'number', min: 0, step: 0.1 },
    { k: 'last_played', label: 'Последний раз', type: 'date' },
    { k: 'quip', label: 'Своя подпись', type: 'textarea', hint: 'пусто — подпись из pain-meta.json (робот или /podpisi)' },
  ],
  title: it => it.name || 'Без названия',
  defaults: () => ({}),
  meta: it => painMeta[painKey(it.name)] || {},
  row: it => {
    const m = painSection.meta(it);
    const dup = items('pain').filter(x => painKey(x.name) === painKey(it.name)).length > 1;
    return {
      poster: m.cover || m.header || (/^https?:/i.test(it.override) ? it.override : ''), title: painSection.title(it), small: m.year,
      sub: [(m.genres || []).join(', '), it.quip || m.quip ? '«' + (it.quip || m.quip) + '»' : ''].filter(Boolean).join(' · '),
      tag: dup ? { tone: 'dropped', label: 'Дубль' } : m.found === false ? { tone: 'paused', label: 'Не найдена' } : !m.name ? { tone: 'queue', label: 'Ждёт робота' } : null,
      aux: num(it.hours) ? fmtNum(num(it.hours)) + ' ч' : '',
      date: it.last_played ? esc(shortDay(it.last_played)) : '',
    };
  },
  filters: [
    { id: 'all', label: 'Все', fn: () => true },
    { id: 'played', label: 'Играли', fn: it => num(it.hours) > 0 },
    { id: 'fresh', label: 'Ещё не страдал', fn: it => !num(it.hours) },
    { id: 'noquip', label: 'Без подписи', fn: it => !it.quip && !painSection.meta(it).quip },
    { id: 'problem', label: 'Дубли и ненайденные', fn: it => painSection.meta(it).found === false || items('pain').filter(x => painKey(x.name) === painKey(it.name)).length > 1 },
  ],
  sorts: [
    { id: 'order', label: 'Как добавлены', fn: null },
    { id: 'title', label: 'А–Я', fn: (a, b) => painSection.title(a).localeCompare(painSection.title(b), 'ru') },
    { id: 'hours', label: 'Наиграно', fn: (a, b) => (num(b.hours) || 0) - (num(a.hours) || 0) },
  ],
  match: (it, q) => low(it.name).includes(q),
  panel: painPanel,
};

// ===================== «Боль»: пульт моста (донаты, крутки, таймер) =====================
// Мост pain-bridge работает на ПК стримера (localhost:3777): ловит донаты #боль/#время, хранит копилки и таймер,
// крутит рулетку (анимация — на /pain?stream в OBS). Здесь только управление; ключи сервисов — на локальной странице моста.
const PAIN_BRIDGE = (() => {
  const b = new URLSearchParams(location.search).get('bridge') || '';
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(b) ? b : 'http://127.0.0.1:3777';
})();
const painLive = { es: null, s: null, at: 0, skew: 0, online: null, donKey: null };
function painApi(path, body) {
  return fetch(PAIN_BRIDGE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pain-Bridge': '1' }, body: JSON.stringify(body || {}) })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Мост ответил ' + r.status); return j; },
      () => { throw new Error('Мост не отвечает. Он запущен?'); });
}
function painListen() {
  if (painLive.es) return;
  const es = painLive.es = new EventSource(PAIN_BRIDGE + '/api/events');
  es.onopen = () => { painLive.online = true; painPaint(); };
  es.onerror = () => { painLive.online = false; painPaint(); };
  es.onmessage = e => {
    const s = JSON.parse(e.data);
    painLive.s = s; painLive.at = performance.now(); painLive.skew = Date.now() - s.now; painLive.online = true;
    painPaint();
  };
}
const painLeft = () => { const s = painLive.s; return s ? Math.max(0, s.timer.remainingMs - (s.timer.running ? performance.now() - painLive.at : 0)) : 0; };
const painRevealing = () => { const s = painLive.s; return !!(s && s.spin && Date.now() - painLive.skew < s.spin.revealAt); };
const painClock = ms => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const painRub = n => Number(n).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
const PAIN_SOURCES = { da: 'DonationAlerts', dx: 'DonateX', manual: 'Вручную' };

function painPanel(sec, box) {
  $('panel-title').innerHTML = icon('flame') + 'Пульт боли';
  if (!box.querySelector('#pl')) {
    box.innerHTML = `<div id="pl">
      <div class="pl-status" id="pl-status"></div>
      <div class="pl-grid">
        <div class="pl-card">
          <div class="pl-head"><span>Копилка боли <b class="pl-tag" id="pl-ptag">#боль</b></span><b id="pl-psum"></b></div>
          <div class="pl-bar"><i id="pl-pbar"></i></div>
          <div class="pl-credits" id="pl-pcred"></div>
          <a class="btn btn--solid pl-spin" id="pl-spin-game" href="pain.html" target="_blank" rel="noopener">${icon('dice')}Открыть рулетку${icon('external')}</a>
          <p class="pl-why" id="pl-why-game"></p>
        </div>
        <div class="pl-card">
          <div class="pl-head"><span>Копилка времени <b class="pl-tag" id="pl-ttag">#время</b></span><b id="pl-tsum"></b></div>
          <div class="pl-bar pl-bar--time"><i id="pl-tbar"></i></div>
          <div class="pl-credits" id="pl-tcred"></div>
          <button type="button" class="btn btn--solid pl-spin" id="pl-spin-time">${icon('hourglass')}Докрутить вручную</button>
          <p class="pl-why" id="pl-why-time"></p>
        </div>
        <div class="pl-card pl-timer" id="pl-timer">
          <div class="pl-head"><span>Таймер</span><span class="pl-state" id="pl-state"></span></div>
          <div class="pl-game" id="pl-game"></div>
          <div class="pl-clock" id="pl-clock">0:00:00</div>
          <div class="row pl-row">
            <button type="button" class="btn" id="pl-toggle">${icon('play')}Старт</button>
            <button type="button" class="btn btn--danger" id="pl-reset">${icon('x')}Сброс</button>
          </div>
          <div class="row pl-row">
            <input class="inp pl-num" id="pl-h" type="number" min="0" max="999" value="0" aria-label="Часы"><span class="pl-unit">ч</span>
            <input class="inp pl-num" id="pl-m" type="number" min="0" max="59" value="0" aria-label="Минуты"><span class="pl-unit">мин</span>
            <button type="button" class="btn btn--sm" id="pl-set">Задать</button>
          </div>
        </div>
      </div>
      <details class="pl-more">
        <summary>Ручная правка и донат мимо сервисов</summary>
        <div class="quick" style="margin-top:12px">
          <label class="field"><span>Копилка боли, ₽</span><input class="inp" id="pl-e-pb" type="number" min="0" step="0.01"></label>
          <label class="field"><span>Крутки игры</span><input class="inp" id="pl-e-pc" type="number" min="0"></label>
          <label class="field"><span>Копилка времени, ₽</span><input class="inp" id="pl-e-tb" type="number" min="0" step="0.01"></label>
          <label class="field"><span>Крутки времени</span><input class="inp" id="pl-e-tc" type="number" min="0"></label>
          <button type="button" class="btn" id="pl-e-fill">Подставить текущие</button>
          <button type="button" class="btn btn--solid" id="pl-e-save">Применить</button>
        </div>
        <div class="quick" style="margin-top:12px">
          <label class="field"><span>Ник</span><input class="inp" id="pl-d-nick" data-sug="nicks" autocomplete="off" placeholder="Вручную"></label>
          <label class="field"><span>Сумма, ₽</span><input class="inp" id="pl-d-sum" type="number" min="1"></label>
          <label class="field"><span>Куда</span><select class="inp" id="pl-d-tag"><option value="pain">Копилка боли</option><option value="time">Копилка времени</option></select></label>
          <button type="button" class="btn btn--solid" id="pl-d-add">${icon('plus')}Добавить донат</button>
        </div>
      </details>
      <details class="pl-more">
        <summary>Последние донаты с метками</summary>
        <div class="pl-dons" id="pl-dons"></div>
      </details>
      <p class="hint-inline pl-foot">Крутки анимируются на <a href="pain.html" target="_blank" rel="noopener">рулетке</a> (в OBS — <code>${PAIN_BRIDGE.replace('http://', '')}/pain?stream</code>),
        «Боль подана» и таймер — на <a href="${PAIN_BRIDGE}/widget" target="_blank" rel="noopener">виджете</a>.
        Ключ DonationAlerts — на <a href="${PAIN_BRIDGE}/admin" target="_blank" rel="noopener">странице моста</a>, на сайт он не попадает.</p>
    </div>`;
    const busy = async (btn, fn, ok) => {
      btn.disabled = true;
      try { await fn(); if (ok) toast(ok); } catch (err) { toast(err.message, true); }
      finally { btn.disabled = false; painPaint(); }
    };
    $('pl-spin-time').addEventListener('click', e => busy(e.currentTarget, () => painApi('/api/spin/time'), 'Крутим время!'));
    $('pl-toggle').addEventListener('click', e => busy(e.currentTarget, () => painApi('/api/timer', { action: painLive.s && painLive.s.timer.running ? 'pause' : 'start' })));
    $('pl-reset').addEventListener('click', e => {
      if (confirm('Сбросить таймер в ноль? Игра будет считаться отыгранной.')) busy(e.currentTarget, () => painApi('/api/timer', { action: 'reset' }), 'Таймер сброшен');
    });
    $('pl-set').addEventListener('click', e => busy(e.currentTarget, () => painApi('/api/timer', { action: 'set', hours: $('pl-h').value || 0, minutes: $('pl-m').value || 0 }), 'Таймер задан, он на паузе'));
    const fill = () => { const s = painLive.s; if (!s) return; $('pl-e-pb').value = s.painBank; $('pl-e-pc').value = s.painCredits; $('pl-e-tb').value = s.timeBank; $('pl-e-tc').value = s.timeCredits; };
    $('pl-e-fill').addEventListener('click', fill);
    box.querySelector('details').addEventListener('toggle', e => { if (e.target.open) fill(); });
    $('pl-e-save').addEventListener('click', e => busy(e.currentTarget, () => painApi('/api/admin/set',
      { painBank: $('pl-e-pb').value, painCredits: $('pl-e-pc').value, timeBank: $('pl-e-tb').value, timeCredits: $('pl-e-tc').value }), 'Применено'));
    $('pl-d-add').addEventListener('click', e => {
      if (!(+$('pl-d-sum').value > 0)) return toast('Впиши сумму', true);
      busy(e.currentTarget, () => painApi('/api/admin/donate', { username: $('pl-d-nick').value, amount: $('pl-d-sum').value, tag: $('pl-d-tag').value })
        .then(() => { $('pl-d-sum').value = ''; }), 'Донат добавлен');
    });
    $('pl-status').addEventListener('click', e => { if (e.target.closest('#pl-reconnect')) busy(e.target.closest('#pl-reconnect'), () => painApi('/api/reconnect'), 'Переподключаю'); });
    painLive.donKey = null;
  }
  painListen();
  painPaint();
}

function painPaint() {
  if (!$('pl')) return;
  const s = painLive.s;
  if (painLive.online === false || !s) {
    $('pl-status').dataset.html = '';
    $('pl-status').innerHTML = painLive.online === false
      ? `<span class="pl-dot is-error"></span><span>Мост не отвечает. Он должен работать на этом ПК (<a href="${PAIN_BRIDGE}/admin" target="_blank" rel="noopener">${PAIN_BRIDGE.replace('http://', '')}</a>) — запусти его и обнови страницу.</span>`
      : '<span>Подключаюсь к мосту...</span>';
    ['pl-spin-time', 'pl-toggle', 'pl-reset', 'pl-set', 'pl-e-save', 'pl-d-add'].forEach(id => { $(id).disabled = true; });
    if (!s) return;
  } else {
    const dot = st => st === 'online' ? 'is-ok' : st === 'connecting' ? 'is-warn' : st === 'error' ? 'is-error' : '';
    // Отключённые сервисы (без ключа в мосте) не показываем — сейчас это DonateX
    const used = ['da', 'dx'].filter(k => s.status[k] && s.status[k].state !== 'disabled');
    const html = [['da', 'DonationAlerts'], ['dx', 'DonateX'], ['sheet', 'Список игр']].filter(([k]) => k === 'sheet' || used.includes(k))
      .map(([k, name]) => `<span class="pl-src" title="${esc(s.status[k].text)}"><span class="pl-dot ${dot(s.status[k].state)}"></span>${name}</span>`).join('') +
      (used.some(k => s.status[k].state !== 'online') ? `<button type="button" class="btn btn--sm btn--ghost" id="pl-reconnect">${icon('refresh')}Переподключить</button>` : '') +
      `<span class="pl-src-text">${esc(used.map(k => s.status[k].state !== 'online' ? s.status[k].text : '').filter(Boolean)[0] || '')}</span>`;
    // Перерисовываем, только если что-то поменялось — иначе кнопка «Переподключить» пересоздаётся под курсором
    if ($('pl-status').dataset.html !== html) { $('pl-status').innerHTML = html; $('pl-status').dataset.html = html; }
    ['pl-set', 'pl-e-save', 'pl-d-add'].forEach(id => { $(id).disabled = false; });
  }
  const c = s.config, hidden = painRevealing(), left = painLeft(), live = painLive.online !== false;
  $('pl-ptag').textContent = c.painTag; $('pl-ttag').textContent = c.timeTag;
  $('pl-psum').textContent = `${painRub(s.painBank)} / ${painRub(c.painPrice)}`;
  $('pl-tsum').textContent = `${painRub(s.timeBank)} / ${painRub(c.timePrice)}`;
  $('pl-pbar').style.width = Math.min(100, s.painBank / c.painPrice * 100) + '%';
  $('pl-tbar').style.width = Math.min(100, s.timeBank / c.timePrice * 100) + '%';
  $('pl-pcred').innerHTML = `Оплачено круток игры: <b class="${s.painCredits ? 'is-on' : ''}">${s.painCredits}</b>`;
  $('pl-tcred').innerHTML = `Оплачено круток времени: <b class="${s.timeCredits ? 'is-on' : ''}">${s.timeCredits}</b>`;
  const whyGame = hidden ? 'Рулетка ещё крутится' : !s.painCredits ? 'Нет оплаченных круток' : left > 0 ? `Сначала доиграй «${s.game ? s.game.name : ''}»` : 'Крутка оплачена — открой рулетку и крути при всех';
  const whyTime = hidden ? 'Рулетка ещё крутится' : !s.timeCredits ? 'Крутится сама, пока идёт таймер' : !s.game ? 'Ещё не выпало ни одной игры'
    : s.timer.running ? 'Сейчас прокрутится сама' : 'Таймер на паузе: прокрутится после «Старт» (или вручную)';
  $('pl-why-game').textContent = whyGame;
  $('pl-spin-time').disabled = !live || hidden || !s.timeCredits || !s.game || s.timer.running; $('pl-why-time').textContent = whyTime;
  $('pl-timer').classList.toggle('is-running', s.timer.running && !hidden);
  $('pl-game').textContent = hidden ? 'Крутим...' : s.game ? s.game.name : 'Игра ещё не выбрана';
  $('pl-clock').textContent = hidden ? '?:??:??' : painClock(left);
  $('pl-state').textContent = hidden || !s.game ? '' : s.timer.running ? 'идёт' : left > 0 ? 'на паузе' : 'отыграно';
  $('pl-toggle').innerHTML = s.timer.running ? icon('pause') + 'Пауза' : icon('play') + 'Старт';
  $('pl-toggle').disabled = !live || hidden || (!s.timer.running && left <= 0);
  $('pl-reset').disabled = !live || hidden;
  const donKey = s.donations.map(d => d.key).join();
  if (donKey !== painLive.donKey) {
    painLive.donKey = donKey;
    $('pl-dons').innerHTML = s.donations.length ? '<table><tbody>' + s.donations.slice(0, 15).map(d => {
      const result = [d.painCredits && `+${d.painCredits} крутка игры`, d.overflow && `остаток ${painRub(d.overflow)} во время`,
        d.timeCredits && `+${d.timeCredits} крутка времени`].filter(Boolean).join(', ') || 'в копилку';
      return `<tr title="${esc(d.message || '')}"><td>${esc(new Date(d.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</td>
        <td>${esc(PAIN_SOURCES[d.source] || d.source)}</td><td>${esc(d.username)}</td>
        <td class="pl-don-${d.tag}">${esc(painRub(d.rub))} ${esc(d.tag === 'pain' ? c.painTag : c.timeTag)}</td><td>${esc(result)}</td></tr>`;
    }).join('') + '</tbody></table>' : '<p class="hint-inline">Пока ни одного доната с меткой.</p>';
  }
}
setInterval(() => { if (current === painSection && painLive.s) painPaint(); }, 500);

// ===================== билеты =====================
const ticketsSection = {
  id: 'tickets', label: 'Билеты', icon: 'ticket', group: 'Зрители', path: 'data/tickets.json', page: 'tickets.html', one: 'Билеты зрителя',
  addLabel: 'Добавить зрителя', search: 'Ник...',
  fields: [
    { k: 'nick', label: 'Ник', type: 'nick', required: true, w: '220px' },
    { k: 'silver', label: 'Серебряные', type: 'number', min: 0, step: 1 },
    { k: 'gold', label: 'Золотые', type: 'number', min: 0, step: 1 },
  ],
  title: it => it.nick,
  defaults: () => ({ silver: '1', gold: '' }),
  row: it => ({
    poster: avatarOf(it.nick), shape: 'round', title: it.nick,
    sub: 'шанс ×' + ((parseInt(it.gold, 10) || 0) * 5 + (parseInt(it.silver, 10) || 0)),
    tag: null,
    aux: '', date: `${parseInt(it.silver, 10) ? `<span class="tickets-pill tickets-pill--silver">${icon('ticket')}${parseInt(it.silver, 10)}</span> ` : ''}${parseInt(it.gold, 10) ? `<span class="tickets-pill tickets-pill--gold">${icon('ticket')}${parseInt(it.gold, 10)}</span>` : ''}`,
  }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }, { id: 'gold', label: 'С золотыми', fn: it => parseInt(it.gold, 10) > 0 }],
  sorts: [
    { id: 'score', label: 'Больше шансов', fn: (a, b) => score(b) - score(a) },
    { id: 'title', label: 'А–Я', fn: (a, b) => a.nick.localeCompare(b.nick) },
  ],
  match: (it, q) => low(it.nick).includes(q),
  panel: ticketsPanel,
};
const score = it => (parseInt(it.gold, 10) || 0) * 5 + (parseInt(it.silver, 10) || 0);
function ticketsPanel(sec, box) {
  $('panel-title').innerHTML = icon('ticket') + 'Выдать билет';
  const total = items('tickets').reduce((a, it) => a + (parseInt(it.silver, 10) || 0) + (parseInt(it.gold, 10) || 0), 0);
  box.innerHTML = `<div class="quick">
      <label class="field"><span>Ник зрителя</span><input class="inp" id="t-nick" data-sug="nicks" autocomplete="off" placeholder="Начни вводить ник..."></label>
      <button type="button" class="btn" data-give="silver">${icon('plus')}Серебряный</button>
      <button type="button" class="btn" data-give="gold">${icon('plus')}Золотой</button>
      <button type="button" class="btn btn--danger" id="t-reset"${total ? '' : ' disabled'}>${icon('x')}Обнулить все</button>
    </div>
    <p class="hint-inline" style="margin-top:10px">Золотой билет = 5 серебряных по шансу. Новый ник добавится сам. Всего билетов: ${total}.</p>`;
  box.querySelectorAll('[data-give]').forEach(b => b.addEventListener('click', () => {
    const nick = $('t-nick').value.trim();
    if (!nick) return toast('Впиши ник зрителя', true);
    const kind = b.dataset.give;
    save(sec, `${nick} +1 ${kind === 'gold' ? 'золотой' : 'серебряный'}`, data => {
      let it = data.items.find(x => low(x.nick) === low(nick));
      if (!it) { it = blankItem(data, { nick, silver: '0', gold: '0' }); data.items.push(it); }
      it[kind] = String((parseInt(it[kind], 10) || 0) + 1);
    }, b);
  }));
  $('t-reset').addEventListener('click', e => {
    if (!confirm('Обнулить билеты у всех зрителей? Например, после розыгрыша.\nВернуть можно только через историю git.')) return;
    save(sec, 'обнулены все билеты', data => { data.items = []; }, e.currentTarget);
  });
}

// ===================== зрители =====================
const avatarOf = nick => { const v = items('viewers').find(x => low(x.nick) === low(nick)); return v ? v.avatar_url : ''; };
const viewersSection = {
  id: 'viewers', label: 'Зрители', icon: 'user', group: 'Зрители', path: 'data/viewers.json', one: 'Зритель',
  addLabel: 'Добавить зрителя', search: 'Ник...',
  fields: [
    { k: 'nick', label: 'Ник', required: true, w: '220px', hint: 'как в Twitch' },
    { k: 'twitch_url', label: 'Ссылка на Twitch', type: 'url', w: '260px', hint: 'пусто — по нику' },
    { k: 'avatar_url', label: 'Аватарка', type: 'cover', shape: 'round', hint: 'ссылка на картинку (ПКМ по аватарке в Twitch → копировать адрес)' },
    { k: 'steam_nick', label: 'Ник в Steam', w: '200px' },
  ],
  title: it => it.nick,
  defaults: () => ({}),
  row: it => ({ poster: it.avatar_url, shape: 'round', title: it.nick, sub: [it.twitch_url, it.steam_nick && 'Steam: ' + it.steam_nick].filter(Boolean).join(' · '), tag: null, aux: '', date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }, { id: 'noava', label: 'Без аватарки', fn: it => !it.avatar_url }],
  sorts: [{ id: 'title', label: 'А–Я', fn: (a, b) => a.nick.localeCompare(b.nick) }, { id: 'order', label: 'Как добавлены', fn: null }],
  match: (it, q) => low(it.nick).includes(q) || low(it.steam_nick).includes(q),
  panel: renamePanel,
};

// ===================== смена ника =====================
// Зритель сменил ник на Twitch (или ник вписали с опечаткой) — переносим всё на новый:
// заказы, победы, билеты, приговоры и карточку зрителя. Если новый ник уже есть — сливаем в одного.
const NICK_FILES = [
  ['movies', 'data/movies.json', 'Фильмы'], ['anime', 'data/anime.json', 'Аниме'], ['series', 'data/series.json', 'Сериалы'],
  ['games', 'data/games.json', 'Игры'], ['winners', 'data/winners.json', 'Зал славы'], ['tickets', 'data/tickets.json', 'Билеты'],
  ['punishments', 'data/punishments.json', 'Приговоры'], ['viewers', 'data/viewers.json', 'Зрители'],
];
// Несколько записей одного ника после слияния → одна: у зрителя пустые поля берём у дубля, билеты складываем
function mergeDupes(id, data, nick) {
  const same = data.items.filter(x => low(x.nick) === low(nick));
  if (same.length < 2 || (id !== 'viewers' && id !== 'tickets')) return;
  const keep = same[0];
  same.slice(1).forEach(x => {
    if (id === 'tickets') ['silver', 'gold'].forEach(k => { keep[k] = String((parseInt(keep[k], 10) || 0) + (parseInt(x[k], 10) || 0)); });
    else Object.keys(x).forEach(k => { if (k !== 'id' && !String(keep[k] || '').trim() && String(x[k] || '').trim()) keep[k] = x[k]; });
  });
  data.items = data.items.filter(x => x === keep || !same.includes(x));
}
async function renameNick(from, to, btn, intro) { // intro — из карточки зрителя: молча, если переносить нечего
  from = from.trim(); to = to.trim();
  if (!from || !to) return toast('Впиши старый и новый ник', true);
  if (from === to) return toast('Ники одинаковые, менять нечего', true);
  const hit = x => low(x.nick) === low(from) && x.nick !== to;
  btn.disabled = true;
  try {
    for (const [id, path] of NICK_FILES) if (!files[id]) files[id] = await readFile(path);
    const found = NICK_FILES.map(([id, path, label]) => ({ id, path, label, n: items(id).filter(hit).length })).filter(f => f.n);
    if (!found.length) return intro ? null : toast(`Ник «${from}» нигде не найден`, true);
    if (!confirm(`${intro || ''}«${from}» → «${to}»\n\n${found.map(f => `${f.label}: ${f.n}`).join('\n')}\n\nЕсли «${to}» уже есть, всё сольётся в одного зрителя. Переименовать?`)) return;
    for (const f of found) {
      files[f.id] = await writeFile(f.path, files[f.id], data => {
        data.items.forEach(x => { if (hit(x)) x.nick = to; });
        mergeDupes(f.id, data, to);
      }, `${f.label}: ник «${from}» → «${to}»`);
    }
    render();
    toast(`Готово: «${from}» теперь «${to}». На сайте примерно через минуту.`);
  } catch (err) {
    console.error(err);
    toast(err.message + ' Часть файлов могла уже переименоваться: запусти ещё раз, доделает остальное.', true);
  } finally {
    btn.disabled = false;
  }
}
function renamePanel(sec, box) {
  $('panel-title').innerHTML = icon('pencil') + 'Сменить ник';
  const keep = id => esc((box.querySelector('#rn-' + id) || {}).value || ''); // панель перерисовывается при поиске — не теряем введённое
  box.innerHTML = `<div class="quick">
      <label class="field"><span>Старый ник</span><input class="inp" id="rn-from" data-sug="nicks" autocomplete="off" value="${keep('from')}" placeholder="Как записан сейчас"></label>
      <label class="field"><span>Новый ник</span><input class="inp" id="rn-to" data-sug="nicks" autocomplete="off" value="${keep('to')}" placeholder="Как теперь на Twitch"></label>
      <button type="button" class="btn btn--solid" id="rn-go">${icon('check')}Переименовать везде</button>
    </div>
    <p class="hint-inline" style="margin-top:10px">Заказы, победы, билеты, приговоры и карточка зрителя переедут на новый ник. Если новый ник уже есть, всё сольётся в одного. Регистр букв не важен.</p>`;
  $('rn-go').addEventListener('click', e => renameNick($('rn-from').value, $('rn-to').value, e.currentTarget));
}
// Ник с другим регистром букв (SI_ve / Si_ve) → как уже записан у зрителя или в разделе, чтобы не плодить дублей
function canonNick(nick, sec) {
  const pool = items('viewers').concat(items(sec.id));
  const known = pool.find(x => x.nick === nick) || pool.find(x => x.nick && low(x.nick) === low(nick));
  return known ? known.nick : nick;
}

// ===================== всё про зрителя =====================
// В карточке зрителя — его заказы, победы, билеты, приговоры и шарики на ёлке.
// Можно убрать что-то одно или удалить зрителя целиком вместе со всем этим.
const VIEWER_FILES = NICK_FILES.filter(([id]) => id !== 'viewers').concat([['tree', 'data/tree.json', 'Ёлка']]);
const ofNick = nick => x => x.nick && low(x.nick) === low(nick);
function linkTitle(id, x) {
  if (id === 'tickets') return `Билеты: ${x.silver || 0} серебр., ${x.gold || 0} зол.`;
  if (id === 'punishments') return x.rule_title || x.rule || 'Приговор';
  if (id === 'tree') return 'Шарик на ёлке';
  return SEC[id] ? SEC[id].title(x) : x.title || 'Запись';
}
function linkSub(id, x) {
  if (id === 'punishments') return [x.outcome, x.at].filter(Boolean).join(' · ');
  if (id === 'tree') return x.date ? 'повешен ' + x.date : '';
  if (id === 'tickets' || !SEC[id]) return '';
  const r = SEC[id].row(x);
  return [r.tag && r.tag.label, x.date_added || x.date].filter(Boolean).join(' · ');
}
const viewerLinks = nick => VIEWER_FILES
  .map(([id, path, label]) => ({ id, path, label, list: items(id).filter(ofNick(nick)) }))
  .filter(g => g.list.length);

async function viewerLinksBox(it) {
  const box = $('ed-links');
  if (!box) return;
  box.innerHTML = '<p class="hint-inline">Ищу заказы и всё остальное...</p>';
  try { for (const [id, path] of VIEWER_FILES) if (!files[id]) files[id] = await readFile(path); }
  catch (err) { box.innerHTML = `<p class="hint-inline">${esc(err.message)}</p>`; return; }
  if (!box.isConnected) return; // карточку уже закрыли или открыли другую
  const groups = viewerLinks(it.nick);
  box.innerHTML = `<div class="vl__head">Всё от «${esc(it.nick)}»</div>` + (groups.length
    ? `<div class="vl__list">${groups.map(g => `<div class="vl__group"><div class="vl__label">${esc(g.label)} <span class="count">${g.list.length}</span></div>
        ${g.list.map(x => `<div class="vl__row"><div class="vl__text"><div class="vl__title">${esc(linkTitle(g.id, x))}</div><div class="vl__sub">${esc(linkSub(g.id, x))}</div></div>
          <button type="button" class="btn btn--ghost vl__del" data-vl-del="${g.id}" data-vl-id="${esc(x.id)}" title="Удалить только это">${icon('x')}</button></div>`).join('')}</div>`).join('')}</div>
      <button type="button" class="btn btn--danger" data-vl-all>${icon('x')}Удалить зрителя и всё это</button>`
    : '<p class="hint-inline">Ни заказов, ни побед, ни билетов. Можно просто удалить карточку.</p>');
}

// Убрать одну запись зрителя из раздела, сам зритель остаётся
async function dropLink(it, id, xid, btn) {
  const [, path, label] = VIEWER_FILES.find(f => f[0] === id);
  const x = items(id).find(y => y.id === xid);
  if (!x || !confirm(`${label}: удалить «${linkTitle(id, x)}» у ${it.nick}?\nСам зритель останется. Вернуть можно только через историю git.`)) return;
  btn.disabled = true;
  try {
    files[id] = await writeFile(path, files[id], data => { data.items = data.items.filter(y => y.id !== xid); },
      `${label}: удалено «${linkTitle(id, x)}» от ${it.nick}`);
    if (id === 'tree') trPush();
    toast('Удалено. На сайте примерно через минуту.');
    viewerLinksBox(it);
  } catch (err) {
    console.error(err);
    toast(err.message, true);
    btn.disabled = false;
  }
}

// Удалить зрителя насовсем: карточку и всё с его ником во всех разделах
async function dropViewer(it, btn) {
  const nick = it.nick;
  const groups = viewerLinks(nick);
  const lines = groups.map(g => `${g.label}: ${g.list.length}`).join('\n');
  if (!confirm(`Удалить зрителя «${nick}» насовсем вместе со всем:\n\n${lines}\n\nВернуть можно только через историю git.`)) return;
  const btns = [btn, $('ed-save'), $('ed-delete')];
  btns.forEach(b => { b.disabled = true; });
  try {
    for (const g of groups) {
      files[g.id] = await writeFile(g.path, files[g.id], data => { data.items = data.items.filter(x => !ofNick(nick)(x)); },
        `${g.label}: удалено всё от ${nick} (зритель удалён)`);
      if (g.id === 'tree') trPush();
    }
    files.viewers = await writeFile('data/viewers.json', files.viewers, data => { data.items = data.items.filter(x => !ofNick(nick)(x)); },
      `Зрители: удалён ${nick} со всеми заказами`);
    closeEditor();
    render();
    toast(`«${nick}» удалён вместе со всем. На сайте примерно через минуту.`);
  } catch (err) {
    console.error(err);
    toast(err.message + ' Часть могла уже удалиться: запусти ещё раз, доделает остальное.', true);
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}

// ===================== зал славы и призы =====================
const RANKS = [['artifact', 'Артефакт'], ['legendary', 'Легендарный'], ['epic', 'Эпический']];
const RANK_TONE = { artifact: 'active', legendary: 'show', epic: 'sub' };
const winnersSection = {
  id: 'winners', label: 'Зал славы', icon: 'trophy', group: 'Зрители', path: 'data/winners.json', page: 'hall.html', one: 'Победа',
  addLabel: 'Добавить победу', search: 'Приз или ник...',
  fields: [
    { k: 'nick', label: 'Победитель', type: 'nick', required: true, w: '200px' },
    { k: 'prize', label: 'Приз', required: true, w: '280px' },
    { k: 'rank', label: 'Редкость', type: 'select', options: RANKS, hint: 'эпические на сайте не показываются' },
    { k: 'chance', label: 'Шанс', w: '100px', ph: '2%' },
    { k: 'date', label: 'Дата', type: 'date' },
    { k: 'unique', label: 'Уникальный приз', type: 'bool', on: 'Карточка-перевёртыш' },
    { k: 'quote', label: 'Цитата / комментарий', type: 'textarea', rows: 2 },
    { k: 'prize_image_url', label: 'Картинка приза', type: 'cover', hint: 'для уникальных' },
  ],
  title: it => it.prize || 'Без приза',
  defaults: () => ({ rank: 'artifact', date: todayStr(), unique: 'FALSE' }),
  row: it => ({
    poster: it.prize_image_url || avatarOf(it.nick), shape: it.prize_image_url ? '' : 'round', title: winnersSection.title(it),
    small: truthy(it.unique) ? 'уникальный' : '', sub: it.quote ? '«' + it.quote + '»' : '', nick: it.nick,
    tag: { tone: RANK_TONE[low(it.rank)] || 'queue', label: (RANKS.find(r => r[0] === low(it.rank)) || [0, it.rank || '—'])[1] },
    aux: it.chance, date: it.date ? esc(shortDay(it.date)) : '',
  }),
  filters: [
    { id: 'all', label: 'Все', fn: () => true },
    ...RANKS.map(([id, label]) => ({ id, label, fn: it => low(it.rank) === id })),
    { id: 'unique', label: 'Уникальные', fn: it => truthy(it.unique) },
  ],
  sorts: [
    { id: 'new', label: 'Новые', fn: (a, b) => ts(b.date) - ts(a.date) },
    { id: 'nick', label: 'По нику', fn: (a, b) => a.nick.localeCompare(b.nick) },
  ],
  match: (it, q) => low(it.prize).includes(q) || low(it.nick).includes(q),
};
const prizesSection = {
  id: 'prizes', label: 'Призы', icon: 'gem', group: 'Сайт', path: 'data/prizes.json', page: 'hall.html', one: 'Баннер приза',
  addLabel: 'Добавить баннер', search: 'Название...',
  note: 'Баннеры «Текущие призы» над залом славы. Без картинки баннер не показывается.',
  fields: [
    { k: 'title', label: 'Подпись', w: '260px' },
    { k: 'link', label: 'Ссылка по клику', type: 'url', w: '260px' },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на сайте' },
    { k: 'image_url', label: 'Картинка баннера', type: 'cover', shape: 'wide' },
  ],
  title: it => it.title || it.link || 'Баннер',
  defaults: () => ({ active: 'TRUE' }),
  row: it => ({ poster: it.image_url, shape: 'wide', title: prizesSection.title(it), sub: it.link, tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: '', date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.title).includes(q) || low(it.link).includes(q),
};
const isOn = it => String(it.active || '').trim() === '' || truthy(it.active);
// Прайс-лист (prices.html): что можно заказать за донат
const PRICE_ICONS = [['film', 'Фильм'], ['tv', 'Сериал'], ['torii', 'Аниме'], ['gamepad', 'Игра'], ['flame', 'Боль'], ['mic', 'Голос'],
  ['star', 'Звезда'], ['crown', 'Корона'], ['gem', 'Камень'], ['coins', 'Монеты'], ['ticket', 'Билет'], ['sparkles', 'Искры'], ['swords', 'Мечи'], ['hand', 'Ладонь'], ['volume', 'Звук']];
const PRICE_SCHEMES = [['', 'Нет'], ['movie', 'Фильм: вечер кино до и после старта'], ['outbid', 'Перебить: лесенка x2 со смайлами'],
  ['series', 'Сериал: что влезает в вечер'],
  ['game', 'Игра: подарок в зачёт тарифа (нужны тарифы)'],
  ['mute', 'Мут: ползунок-калькулятор (тарифы «10 минут», «1 час», последний без минут = до конца стрима)']];
const pricesSection = {
  id: 'prices', label: 'Прайс-лист', icon: 'coins', group: 'Сайт', path: 'data/prices.json', page: 'prices.html', one: 'Товар',
  addLabel: 'Добавить товар', search: 'Название...',
  note: 'Что можно заказать за донат. На сайте товары свёрнуты, по клику раскрываются. Порядок как в списке.',
  fields: [
    { k: 'title', label: 'Название', required: true, w: '260px' },
    { k: 'price', label: 'Цена', w: '120px', hint: 'число = ₽, или текст: x2, от 1200' },
    { k: 'icon', label: 'Иконка', type: 'select', options: PRICE_ICONS },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на сайте' },
    { k: 'tagline', label: 'Одной строкой', w: '420px', hint: 'под названием' },
    { k: 'perks', label: 'Плюсы', type: 'textarea', rows: 4, hint: 'строка = плюс; «Заголовок: пояснение»' },
    { k: 'how', label: 'Как заказать', w: '420px', hint: 'рядом с кнопкой «Задонатить»' },
    { k: 'donate_url', label: 'Ссылка кнопки «Задонатить»', type: 'url', w: '420px', hint: 'пусто: ссылка на донат из настроек' },
    { k: 'tiers', label: 'Тарифы', type: 'textarea', rows: 3, hint: 'строка = тариф «Название: цена: подпись»; *Название = «Выгоднее всего», !Название = красный «тяжёлый»; пусто = без тарифов' },
    { k: 'details', label: 'Все условия', type: 'textarea', rows: 7, hint: 'строка = пункт; спрятаны под кнопкой' },
    { k: 'addon_to', label: 'Дополнение к', w: '160px', hint: 'id товара (movie01): плашка прилепится под него; пусто = сама по себе' },
    { k: 'look', label: 'Оформление', type: 'select', options: [['', 'Обычное'], ['ny', 'Новогодний ивент: гирлянда, красный с золотом']] },
    { k: 'scheme', label: 'Схема', type: 'select', options: PRICE_SCHEMES, hint: 'картинка-пояснение; цены считает от цены фильма' },
  ],
  title: it => it.title || 'Товар',
  defaults: () => ({ active: 'TRUE', icon: 'coins' }),
  normalize: vals => { ['perks', 'tiers', 'details'].forEach(k => { vals[k] = String(vals[k] || '').replace(/\r\n/g, '\n'); }); },
  row: it => ({ poster: '', shape: 'none', title: it.title || 'Товар', sub: it.tagline || '',
    tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: /^\d+$/.test(String(it.price || '').trim()) ? it.price + ' ₽' : (it.price || ''), date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.title).includes(q) || low(it.tagline).includes(q),
};
const friendsSection = {
  id: 'friends', label: 'Рекомендую', icon: 'sparkles', group: 'Сайт', path: 'data/friends.json', page: 'index.html', one: 'Друг-стример',
  addLabel: 'Добавить стримера', search: 'Ник...',
  note: 'Баннеры друзей-стримеров на главной. Робот сам сожмёт картинку и положит копию на сайт.',
  fields: [
    { k: 'nick', label: 'Ник', required: true, w: '200px' },
    { k: 'url', label: 'Ссылка', type: 'url', w: '260px', hint: 'пусто — Twitch по нику' },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на главной' },
    { k: 'image_url', label: 'Баннер 5:1', type: 'cover', shape: 'wide' },
  ],
  title: it => it.nick,
  defaults: () => ({ active: 'TRUE' }),
  row: it => ({ poster: it.image_url, shape: 'wide', title: it.nick, sub: it.url, tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: '', date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.nick).includes(q),
};

// ===================== шаблоны: пасты для рейдов, стили титров =====================
// Вкладка на templates.html = значение tab: вписал новое имя — появилась новая вкладка
const TPL_TABS = ['Паста', 'Титры'];
const tplTabs = () => [...new Set(TPL_TABS.concat(items('templates').map(it => it.tab).filter(Boolean)))];
const tplTitle = it => it.title || String(it.text || '').trim().split('\n')[0].slice(0, 60) || 'Без текста';
const templatesSection = {
  id: 'templates', label: 'Шаблоны', icon: 'copy', group: 'Стрим', path: 'data/templates.json', page: 'templates.html', one: 'Шаблон',
  addLabel: 'Добавить шаблон', search: 'Текст или название...',
  note: 'Пасты для рейдов, стили титров и прочие тексты под копирование.',
  fields: [
    { k: 'tab', label: 'Вкладка', required: true, w: '200px', suggest: tplTabs, hint: 'новое имя — новая вкладка' },
    { k: 'title', label: 'Название', w: '300px', hint: 'необязательно' },
    { k: 'text', label: 'Текст', type: 'textarea', rows: 8, required: true },
  ],
  title: tplTitle,
  defaults: () => ({ tab: (views.templates && views.templates.filter !== 'all' && views.templates.filter) || TPL_TABS[0] }),
  normalize: vals => { vals.text = vals.text.replace(/\r\n/g, '\n'); },
  row: it => {
    const n = [...String(it.text || '')].length;
    return { // паста длиннее 500 символов не влезет в одно сообщение Twitch
      poster: '', shape: 'none', title: tplTitle(it), sub: it.title ? String(it.text || '').replace(/\s+/g, ' ').slice(0, 140) : '',
      tag: it.tab === 'Паста' && n > 500 ? { tone: 'dropped', label: 'Длиннее 500' } : { tone: 'queue', label: it.tab || '—' },
      aux: '', date: n + ' симв.', copy: String(it.text || ''),
    };
  },
  get filters() {
    return [{ id: 'all', label: 'Все', fn: () => true }].concat(tplTabs().map(t => ({ id: t, label: t, fn: it => it.tab === t })));
  },
  sorts: [
    { id: 'order', label: 'Как на сайте', fn: null },
    { id: 'title', label: 'А–Я', fn: (a, b) => tplTitle(a).localeCompare(tplTitle(b), 'ru') },
  ],
  match: (it, q) => low(it.title).includes(q) || low(it.text).includes(q),
};

// ===================== заставки для OBS (screen.html) =====================
// Фразы — data/screens.json (screen: start | brb | end | all), настройки экранов — data/config.json, ключи screen_*.
// Значения по умолчанию те же, что в screen.html (DEFAULTS, COMMON).
const SCREENS = [['start', 'Начало стрима'], ['brb', 'Отошёл'], ['end', 'Конец стрима']];
const SCREEN_NAME = Object.fromEntries(SCREENS.concat([['all', 'Все экраны']]));
const SCREEN_DEFAULTS = {
  start: { title: 'Стрим начинается', sub: '', timer: '5', timer_done: 'Вот-вот начнём', chat: 'TRUE', every: '35', pos: 'top', bg: 'video' },
  brb: { title: 'Скоро вернусь', sub: '', timer: '0', timer_done: 'Уже иду', chat: 'TRUE', every: '40', pos: 'top', bg: 'pixel' },
  end: { title: 'Стрим окончен', sub: 'Спасибо, что были сегодня', timer: '0', timer_done: '', chat: 'TRUE', every: '45', pos: 'top', bg: 'video' },
};
const SCREEN_BGS = [['video', 'Прозрачный: видео в OBS под ним'], ['pixel', 'Пиксельный ночной город']];
const SCREEN_COMMON = { life: '10', max: '7', ignore: 'nightbot, streamelements, moobot, fossabot, wizebot, streamlabs, soundalerts, sery_bot, commanderroot' };
// Переносы строк сохраняем (шутки-диалоги), лишние пробелы внутри строк схлопываем
const phraseTitle = it => String(it.text || '').trim().split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 300) || 'Без текста';
const screensSection = {
  id: 'screens', label: 'Заставки', icon: 'video', group: 'Стрим', path: 'data/screens.json', one: 'Фраза',
  addLabel: 'Добавить фразу', search: 'Текст фразы...',
  note: 'Фразы всплывают облачками на заставке между сообщениями чата.',
  fields: [
    { k: 'screen', label: 'Экран', type: 'select', options: SCREENS.concat([['all', 'Все экраны']]) },
    { k: 'label', label: 'Подпись сверху', w: '200px', hint: 'необязательно', ph: 'Факт, Новость...' },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Включена' },
    { k: 'text', label: 'Текст', type: 'textarea', rows: 3, required: true },
  ],
  title: phraseTitle,
  normalize: vals => { vals.text = vals.text.replace(/\r\n/g, '\n'); },
  defaults: () => ({ screen: SCREEN_NAME[views.screens && views.screens.filter] && views.screens.filter !== 'all' ? views.screens.filter : 'start', active: 'TRUE' }),
  row: it => ({
    poster: '', shape: 'none', title: phraseTitle(it), sub: '', lines: true,
    tag: isOn(it) ? { tone: it.screen === 'all' ? 'show' : 'queue', label: SCREEN_NAME[it.screen] || it.screen || '—' } : { tone: 'paused', label: 'Выключена' },
    aux: '', date: esc(it.label || ''),
  }),
  filters: [
    { id: 'all', label: 'Все', fn: () => true },
    ...SCREENS.map(([id, label]) => ({ id, label, fn: it => it.screen === id || it.screen === 'all' })),
    { id: 'off', label: 'Выключенные', fn: it => !isOn(it) },
  ],
  sorts: [{ id: 'order', label: 'Как добавлены', fn: null }, { id: 'title', label: 'А–Я', fn: (a, b) => phraseTitle(a).localeCompare(phraseTitle(b), 'ru') }],
  match: (it, q) => low(it.text).includes(q) || low(it.label).includes(q),
  panel: screensPanel,
};
function screensPanel(sec, box) {
  $('panel-title').innerHTML = icon('video') + 'Заставки для OBS';
  const c = config();
  const scr = SCREEN_DEFAULTS[views.screens.filter] ? views.screens.filter : 'start';
  const val = (k, d) => (k in c ? c[k] : d);
  const s = k => val(`screen_${scr}_${k}`, SCREEN_DEFAULTS[scr][k]);
  const g = k => val('screen_' + k, SCREEN_COMMON[k]) || SCREEN_COMMON[k];
  const url = new URL(`screen.html?s=${scr}`, location.href).href;
  const inp = (k, label, w, extra) => `<label class="field" style="flex:1 1 ${w}"><span>${label}</span><input class="inp" data-k="${k}" value="${esc(k.startsWith('screen_' + scr) ? s(k.slice(8 + scr.length)) : g(k.slice(7)))}"${extra || ''}></label>`;
  box.innerHTML = `
    <div class="chips" style="margin-bottom:16px">${SCREENS.map(([id, label]) =>
      `<button type="button" class="chip${id === scr ? ' is-active' : ''}" data-scr="${id}">${esc(label)}</button>`).join('')}</div>
    <div class="cfg-group"><h3>Источник для OBS</h3>
      <div class="quick">
        <label class="field"><span>Browser source, 1920×1080 <em class="hint-inline">— ${s('bg') === 'pixel' ? 'фон рисуется сам, видео не нужно' : 'поставь поверх видео заставки'}</em></span><input class="inp" id="scr-url" value="${esc(url)}" readonly></label>
        <button type="button" class="btn" id="scr-copy">${icon('copy')}Копировать</button>
        <a class="btn btn--ghost" href="${esc(url)}&demo" target="_blank" rel="noopener">${icon('play')}Предпросмотр</a>
      </div>
      <p class="hint-inline" style="margin-top:8px">Отсчёт начинается, когда сцена становится активной в OBS. Правки ниже оверлей подхватывает сам примерно за минуту.</p>
    </div>
    <div class="cfg-group"><h3>${esc(SCREEN_NAME[scr])}</h3><div class="row">
      ${inp(`screen_${scr}_title`, 'Надпись', '260px')}
      ${inp(`screen_${scr}_sub`, 'Строка под надписью <em class="hint-inline">— необязательно</em>', '260px')}
      <label class="field" style="flex:1 1 160px"><span>Где надпись</span><select class="inp" data-k="screen_${scr}_pos">${[['top', 'Сверху'], ['center', 'По центру'], ['bottom', 'Снизу']]
        .map(([v, t]) => `<option value="${v}"${s('pos') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field" style="flex:1 1 240px"><span>Фон</span><select class="inp" data-k="screen_${scr}_bg">${SCREEN_BGS
        .map(([v, t]) => `<option value="${v}"${s('bg') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </div><div class="row" style="margin-top:12px">
      ${inp(`screen_${scr}_timer`, 'Отсчёт, мин <em class="hint-inline">— 0: без отсчёта</em>', '160px', ' type="number" min="0" max="120" step="0.5"')}
      ${inp(`screen_${scr}_timer_done`, 'Когда отсчёт кончился', '220px')}
      ${inp(`screen_${scr}_every`, 'Фраза раз в, сек <em class="hint-inline">— 0: без фраз</em>', '160px', ' type="number" min="0" max="600" step="5"')}
      <div class="field" style="flex:1 1 160px"><span>Чат</span><label class="check-line"><input type="checkbox" data-k="screen_${scr}_chat"${truthy(s('chat')) ? ' checked' : ''}>Сообщения пузырями</label></div>
    </div></div>
    <div class="cfg-group"><h3>Пузыри — для всех экранов</h3><div class="row">
      ${inp('screen_life', 'Живёт, сек', '120px', ' type="number" min="3" max="60" step="1"')}
      ${inp('screen_max', 'Не больше на экране', '140px', ' type="number" min="1" max="20" step="1"')}
      ${inp('screen_ignore', 'Не показывать ники <em class="hint-inline">— боты, через запятую</em>', '360px')}
    </div><p class="hint-inline" style="margin-top:8px">Команды с «!» и сообщения со ссылками не показываются. Удалённые модератором сообщения пропадают с экрана.</p></div>
    <div class="row"><button type="button" class="btn btn--solid" id="scr-save">${icon('check')}Сохранить «${esc(SCREEN_NAME[scr])}»</button></div>`;

  box.querySelectorAll('[data-scr]').forEach(b => b.addEventListener('click', () => { views.screens.filter = b.dataset.scr; render(); }));
  $('scr-copy').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText(url); } catch (err) { $('scr-url').select(); document.execCommand('copy'); }
    e.currentTarget.innerHTML = icon('check') + 'Скопировано';
  });
  $('scr-save').addEventListener('click', async e => {
    const vals = {};
    box.querySelectorAll('[data-k]').forEach(el => { vals[el.dataset.k] = el.type === 'checkbox' ? (el.checked ? 'TRUE' : 'FALSE') : el.value.trim(); });
    if (!vals[`screen_${scr}_title`]) return toast('Впиши надпись', true);
    // Без изменений против того, что сейчас видит оверлей (с учётом значений по умолчанию), — не коммитим
    const now = k => k.startsWith(`screen_${scr}_`) ? s(k.slice(8 + scr.length)) : g(k.slice(7));
    const changed = Object.keys(vals).filter(k => String(now(k)) !== vals[k]);
    if (!changed.length) return toast('Ничего не поменялось');
    const ok = await save({ ...sec, id: 'config', path: 'data/config.json' }, `«${SCREEN_NAME[scr]}» — ${changed.join(', ')}`, data => {
      changed.forEach(k => {
        const row = data.items.find(r => r.key === k);
        if (row) row.value = vals[k]; else data.items.push({ key: k, value: vals[k] });
      });
    }, e.currentTarget);
    if (ok && current === sec) render();
  });
}

// ===================== чат-оверлей (chat.html) =====================
// data/chat.json: оверлеи (kind 'overlay', каждый — свой источник OBS chat.html?o=<id>) и события (kind 'event').
// Значения по умолчанию и описание полей — в chat-kit.js (их же берёт оверлей). Правки сразу видны в предпросмотре,
// в OBS — после «Сохранить» примерно через минуту.
const chatSection = { id: 'chat', label: 'Чат', icon: 'message', group: 'Стрим', path: 'data/chat.json', form: true, panel: chatPanel };
const ck = { draft: null, base: null, sel: null, dirty: false, bg: 'busy', root: null, frame: null, sendQ: 0,
  sounds: [], blobs: {} }; // свои звуки из sounds/chat/ и только что загруженные (blob, пока сайт не обновился)
const CK_SND_DIR = 'sounds/chat/';
const CK_SND_EXT = /\.(wav|mp3|ogg|m4a|webm)$/i;

function chatDraft() {
  if (!ck.draft || ck.base !== files.chat) {
    const r = ChatKit.read(files.chat.data);
    if (!r.overlays.length) r.overlays.push(Object.assign(ChatKit.overlay({}), { id: 'main', name: 'Чат' }));
    ck.draft = r;
    ck.base = files.chat;
    ck.dirty = false;
    if (!r.overlays.some(o => o.id === ck.sel)) ck.sel = r.overlays[0].id;
  }
  return ck.draft;
}
const ckCur = () => chatDraft().overlays.find(o => o.id === ck.sel);
function ckSendNow() {
  const w = ck.frame && ck.frame.contentWindow;
  if (w) w.postMessage({ type: 'chatkit:set', overlay: ckCur(), events: chatDraft().events, greet: chatDraft().greet, sounds: ck.blobs }, location.origin);
}
function ckSend() {
  cancelAnimationFrame(ck.sendQ);
  ck.sendQ = requestAnimationFrame(ckSendNow);
}
function ckDirty() {
  ck.dirty = true;
  const d = ck.root && ck.root.querySelector('.ck-dirty');
  if (d) d.hidden = false;
}
window.addEventListener('beforeunload', e => { if (ck.dirty) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !ck.frame || e.source !== ck.frame.contentWindow) return;
  if (e.data.type === 'chatkit:ready') ckSend();
  if (e.data.type === 'chatkit:area') {
    const o = ckCur();
    Object.assign(o, e.data.area);
    ['x', 'y', 'w', 'h'].forEach(k => { const el = ck.root.querySelector(`[data-ck="${k}"]`); if (el) el.value = o[k]; });
    ckDirty();
  }
});

function chatPanel(sec, box) {
  $('panel-title').innerHTML = icon('message') + 'Чат на экране';
  chatDraft();
  // Каркас с предпросмотром строим один раз: iframe при перестройке перезагрузился бы
  if (!box.querySelector('#ck-root')) {
    box.innerHTML = `<div id="ck-root">
      <div class="ck-top" id="ck-tabs"></div>
      <div class="ck-grid">
        <div id="ck-form"></div>
        <div class="ck-main">
          <div class="ck-stage" id="ck-stage"><iframe id="ck-frame" title="Предпросмотр чата" allow="autoplay"></iframe></div>
          <div class="ck-tools"><span class="tabs__label">Проверить</span>${ChatKit.EVENTS.map(e =>
            `<button type="button" class="chip" data-ck-test="${e.id}">${esc(e.short)}</button>`).join('')}</div>
          <div class="ck-tools"><span class="tabs__label">Приветствия</span>${ChatKit.GREET_ROLES.map(r =>
            `<button type="button" class="chip" data-gr-test="${r.id}">${esc(r.label)}</button>`).join('')}</div>
          <label class="check-line"><input type="checkbox" id="ck-live"${localStorage.getItem(CK_LIVE) !== '0' ? ' checked' : ''}>Показывать тесты сразу в OBS, со звуком</label>
          <div class="ck-tools"><span class="tabs__label">Фон</span>${[['busy', 'Пёстрый'], ['dark', 'Тёмный'], ['light', 'Светлый']].map(([id, l]) =>
            `<button type="button" class="chip${ck.bg === id ? ' is-active' : ''}" data-ck-bg="${id}">${l}</button>`).join('')}
            <button type="button" class="chip" id="ck-clear">${icon('refresh')}Очистить</button></div>
          <div class="quick" id="ck-obs"></div>
          <p class="hint-inline">В предпросмотре чат ненастоящий. Рамку можно тащить мышкой и тянуть за углы. В OBS: Browser source 1920×1080 на весь экран.</p>
        </div>
      </div>
      <div class="cfg-group" style="margin-top:26px"><h3>Приветствия <em class="hint-inline" style="text-transform:none;letter-spacing:0">— плашка на первое сообщение за стрим</em></h3>
        <div id="ck-greet"></div></div>
      <div class="cfg-group" style="margin-top:26px"><h3>События чата <em class="hint-inline" style="text-transform:none;letter-spacing:0">— общие для всех оверлеев</em></h3>
        <div class="ck-events" id="ck-events"></div></div>
      <div class="ck-save">
        <button type="button" class="btn btn--solid" id="ck-save">${icon('check')}Сохранить</button>
        <span class="ck-dirty" hidden>Есть несохранённые правки</span>
        <span class="hint-inline">В OBS подхватится примерно через минуту после сохранения.</span>
      </div></div>`;
    ck.root = box.querySelector('#ck-root');
    ck.frame = box.querySelector('#ck-frame');
    ck.frame.src = 'chat.html?embed&bg=' + ck.bg;
    siteGit.listDir(CK_SND_DIR).then(list => {
      ck.sounds = list.filter(f => CK_SND_EXT.test(f.name)).map(f => ({ path: f.path, name: f.name.replace(CK_SND_EXT, '') }));
      if (ck.sounds.length) { ckEvents(); ckGreet(); }
    }).catch(() => { /* список не пришёл: выбранные звуки всё равно видны */ });
    const stage = box.querySelector('#ck-stage');
    new ResizeObserver(() => { ck.frame.style.transform = `scale(${stage.clientWidth / 1920})`; }).observe(stage);
    ckBind(sec, box);
  }
  ck.root.querySelector('.ck-dirty').hidden = !ck.dirty;
  ckTabs();
  ckForm();
  ckEvents();
  ckGreet();
  ckObs();
  ckSend();
}

function ckTabs() {
  const d = chatDraft();
  ck.root.querySelector('#ck-tabs').innerHTML = d.overlays.map(o =>
    `<button type="button" class="chip${o.id === ck.sel ? ' is-active' : ''}" data-ck-sel="${esc(o.id)}">${esc(o.name || 'Без названия')}</button>`).join('') +
    `<button type="button" class="chip" id="ck-add">${icon('plus')}Ещё оверлей</button>`;
}

function ckObs() {
  const o = ckCur();
  const saved = ChatKit.read(files.chat.data).overlays.some(x => x.id === o.id);
  const url = new URL('chat.html?o=' + encodeURIComponent(o.id), location.href).href;
  ck.root.querySelector('#ck-obs').innerHTML = saved
    ? `<label class="field"><span>Ссылка для OBS</span><input class="inp" id="ck-url" value="${esc(url)}" readonly></label>
       <button type="button" class="btn" id="ck-copy">${icon('copy')}Копировать</button>`
    : '<p class="hint-inline">Ссылка для OBS появится после сохранения.</p>';
}

// Поле настройки по описанию из ChatKit.GROUPS
function ckField(f, v) {
  const k = `data-ck="${f.k}"`;
  const label = `<span>${esc(f.label)}${f.hint ? ` <em>· ${esc(f.hint)}</em>` : ''}</span>`;
  const out = val => (f.zero && Number(val) === 0 ? f.zero : val + ' ' + (f.unit || ''));
  switch (f.type) {
    case 'range': return `<label class="ck-f">${label}<input type="range" ${k} min="${f.min}" max="${f.max}" step="${f.step}" value="${esc(v)}"><output>${esc(out(v))}</output></label>`;
    case 'select': return `<label class="ck-f">${label}<select class="inp" ${k}>${f.opts.map(([id, t]) =>
      `<option value="${esc(id)}"${String(id) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    case 'bool': return `<div class="ck-f">${label}<label class="check-line"><input type="checkbox" ${k}${v ? ' checked' : ''}>${esc(f.on || '')}</label></div>`;
    case 'color': return `<label class="ck-f">${label}<input type="color" class="ck-color" ${k} value="${esc(v)}"><em>${esc(v)}</em></label>`;
    default: return `<label class="ck-f"${f.wide ? ' style="flex-wrap:wrap"' : ''}>${label}<input class="inp" ${k} value="${esc(v)}" placeholder="${esc(f.ph || '')}"${f.wide ? ' style="flex-basis:100%"' : ''}></label>`;
  }
}

function ckForm() {
  const o = ckCur();
  const d = chatDraft();
  const showIn = x => !x.modes || x.modes.includes(o.mode);
  const groups = ChatKit.GROUPS.filter(showIn).map(g => {
    if (g.area) {
      return `<div class="ck-group"><h3>${esc(g.title)}, % экрана</h3><div class="ck-area">${g.fields.map(f =>
        `<label class="field"><span>${esc(f.label)}</span><input class="inp" type="number" data-ck="${f.k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${esc(o[f.k])}"></label>`).join('')}</div></div>`;
    }
    const fields = g.fields.filter(showIn);
    return fields.length ? `<div class="ck-group"><h3>${esc(g.title)}</h3>${fields.map(f => ckField(f, o[f.k])).join('')}</div>` : '';
  }).join('');
  const others = d.overlays.filter(x => x.id !== o.id && x.alerts).map(x => x.name);
  ck.root.querySelector('#ck-form').innerHTML = `
    <div class="ck-group"><label class="field"><span>Название оверлея</span><input class="inp" data-ck="name" value="${esc(o.name)}" placeholder="Чат сбоку, Новости..."></label></div>
    <div class="ck-modes">${ChatKit.MODES.map(([id, label, hint]) =>
      `<button type="button" class="ck-mode${o.mode === id ? ' is-active' : ''}" data-ck-mode="${id}"><b>${esc(label)}</b><span>${esc(hint)}</span></button>`).join('')}</div>
    ${groups}
    ${o.alerts && others.length ? `<p class="hint-inline" style="margin:-6px 0 12px">Алерты включены и в «${esc(others.join('», «'))}». Дважды не покажутся: алерт рисует тот оверлей, что сейчас в эфире.</p>` : ''}
    <div class="row">
      <button type="button" class="btn btn--ghost" id="ck-dup">${icon('copy')}Копия</button>
      ${d.overlays.length > 1 ? `<button type="button" class="btn btn--danger" id="ck-del">${icon('x')}Удалить оверлей</button>` : ''}
    </div>`;
}

const ckOpt = (list, v) => list.map(([id, t]) => `<option value="${id}"${id === v ? ' selected' : ''}>${esc(t)}</option>`).join('');
// Звуки: встроенные, свои и «Загрузить свой...»
function ckSndOpts(cur) {
  const own = ck.sounds.slice();
  if (String(cur).includes('/') && !own.some(x => x.path === cur)) own.push({ path: cur, name: cur.split('/').pop().replace(CK_SND_EXT, '') });
  return ckOpt(ChatKit.SOUNDS, cur) +
    (own.length ? `<optgroup label="Свои">${own.map(x => `<option value="${esc(x.path)}"${x.path === cur ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>` : '') +
    '<option value="__upload">Загрузить свой...</option>';
}

// Громкость отдельного звука, 0–200 %. attr — к чему относится (data-ev / data-gr / data-gu)
const ckVol = (attr, v, off) => `<label class="ck-vol${off ? ' is-off' : ''}" title="Громкость этого звука. 100 % = как есть"><svg class="ic" viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg><input type="range" ${attr} data-k="vol" min="0" max="200" step="5" value="${esc(v)}"${off ? ' disabled' : ''} aria-label="Громкость звука"><output>${esc(v)} %</output></label>`;
function ckVolSync(el, v, k) {
  if (k === 'vol') el.parentElement.querySelector('output').textContent = v.vol + ' %';
}

// Приветствия: общее (data-gg), роли (data-gr), личные фразы и звуки (data-gu — номер строки)
function ckGreet() {
  const g = chatDraft().greet;
  const num = (k, label, max, unit) => `<label class="ck-f"><span>${label}</span><input class="inp" type="number" data-gg="${k}" value="${esc(g[k])}" min="0" max="${max}" step="1"><em>${unit}</em></label>`;
  ck.root.querySelector('#ck-greet').innerHTML = `
    <div class="ck-greet${g.on ? '' : ' is-off'}">
      <label class="check-line"><input type="checkbox" data-gg="on"${g.on ? ' checked' : ''}>Здороваться с теми, кто написал первый раз за стрим</label>
      <div class="ck-greet__set">
        <label class="ck-f"><span>Где плашка</span><select class="inp" data-gg="pos">${ckOpt(ChatKit.GREET_POS, g.pos)}</select></label>
        <label class="ck-f"><span>Размер</span><input type="range" data-gg="scale" min="50" max="200" step="5" value="${esc(g.scale)}"><output>${esc(g.scale)} %</output></label>
        ${num('gap', 'Новый стрим после тишины', 48, 'часов')}
        ${num('raidMute', 'Тишина после рейда', 30, 'минут, кроме сабов, VIP и модеров')}
        <label class="ck-f" style="flex-wrap:wrap;grid-column:1/-1"><span>Стоп-слова</span><em>· через запятую, хватит начала слова. Текст с ними на плашку не попадёт, ник с ними не покажем вообще</em>
          <input class="inp" data-gg="stop" value="${esc(g.stop)}" style="flex-basis:100%"></label>
      </div>
      <div class="ck-events">${ChatKit.GREET_ROLES.map(r => {
        const v = g.roles[r.id], a = `data-gr="${r.id}"`;
        return `<div class="ck-ev${v.on ? '' : ' is-off'}" style="--evc:${esc(v.color)}">
          <div class="ck-ev__head"><label class="check-line"><input type="checkbox" ${a} data-k="on"${v.on ? ' checked' : ''}>${esc(r.label)}</label>
            <button type="button" class="chip" data-gr-test="${r.id}">${icon('play')}Тест</button></div>
          <div class="ck-ev__grid"><label class="field"><span>Над ником</span><input class="inp" ${a} data-k="cap" value="${esc(v.cap)}"></label>
            <label class="field"><span>Фраза под ником</span><input class="inp" ${a} data-k="phrase" value="${esc(v.phrase)}"></label></div>
          <div class="ck-ev__row">
            <label class="check-line"><input type="checkbox" ${a} data-k="msg"${v.msg ? ' checked' : ''}>Показать сообщение</label>
            <label class="check-line"><input type="checkbox" ${a} data-k="confetti"${v.confetti ? ' checked' : ''}>Конфетти</label>
          </div>
          <div class="ck-ev__row">
            <input type="color" class="ck-color" ${a} data-k="color" value="${esc(v.color)}" title="Цвет">
            <select class="inp" ${a} data-k="sound" style="width:auto;max-width:190px" title="Звук">${ckSndOpts(v.sound)}</select>
            ${ckVol(a, v.vol)}
            <label class="ck-f" style="border:0;min-height:0;padding:0;gap:6px"><input class="inp" type="number" ${a} data-k="dur" value="${esc(v.dur)}" min="2" max="30" step="1" style="width:62px" title="Сколько секунд"><em>сек</em></label>
          </div></div>`;
      }).join('')}</div>
      <div class="ck-ev__vars">Можно вставить: {nick}, у сабов ещё {n} (сколько месяцев)</div>
      <h4>Личные фразы и звуки</h4>
      <p class="hint-inline">Выбери зрителя из списка или впиши любой ник, потом фразу и звук. Пустая фраза или «Как у роли» = общие настройки роли. Свой звук доиграет до конца, плашка провисит столько же, но не дольше 30 секунд. Громкость выровняется сама, а ползунком можно сделать тише или громче.</p>
      <div class="ck-users">${g.users.map((u, i) => `<div class="ck-user">
        <input class="inp" data-gu="${i}" data-k="nick" data-sug="nicks" autocomplete="off" value="${esc(u.nick)}" placeholder="Ник на Twitch" aria-label="Ник">
        <input class="inp" data-gu="${i}" data-k="phrase" value="${esc(u.phrase)}" placeholder="Барин прибыл" maxlength="80" aria-label="Фраза">
        <select class="inp" data-gu="${i}" data-k="sound" aria-label="Звук"><option value="">Как у роли</option>${ckSndOpts(u.sound)}</select>
        ${ckVol(`data-gu="${i}"`, u.vol, !u.sound)}
        <button type="button" class="chip" data-gu-test="${i}">${icon('play')}Тест</button>
        <button type="button" class="chip" data-gu-del="${i}" title="Убрать" aria-label="Убрать">${icon('x')}</button></div>`).join('')}</div>
      <div class="row"><button type="button" class="btn btn--ghost" id="gu-add">${icon('plus')}Добавить человека</button>
        <button type="button" class="btn btn--ghost" id="gr-reset" title="Все снова получат плашку на следующее сообщение">${icon('refresh')}Забыть, кто уже писал</button></div>
    </div>`;
}
// Кнопка «Тест»: через мост в OBS и, для вида, в предпросмотр. Звук один: в OBS, а если туда не дошло — здесь.
// msg — что показать в предпросмотре, live — то же для OBS вместе с несохранёнными настройками
const CK_LIVE = 'hof-chat-test-live';
async function ckTest(msg, live) {
  let sent = 0, why = '';
  if (localStorage.getItem(CK_LIVE) !== '0') {
    const raw = {}; // только что загруженный звук: сайт его ещё не выложил, в репозитории он уже есть
    Object.keys(ck.blobs).forEach(p => { raw[p] = `https://raw.githubusercontent.com/${siteGit.repo}/main/${encodeURI(p)}`; });
    try { sent = (await painApi('/api/chat/test', Object.assign({ sounds: raw }, live))).clients || 0; if (!sent) why = 'Оверлей чата в OBS не на связи'; }
    catch (err) { why = err.message === 'Not found' ? 'Мост старый, перезапусти его' : err.message; }
  }
  ckSendNow(); // только что сдвинутая громкость должна успеть
  ck.frame.contentWindow.postMessage(Object.assign({ mute: sent > 0 }, msg), location.origin);
  if (sent) toast('Тест ушёл в OBS');
  else if (why) toast(why.replace(/[.?]$/, '') + (/\?$/.test(why) ? '?' : '.') + ' Показал только в предпросмотре', true);
}
function ckGreetTest(role, user) {
  if (!ckCur().alerts) return toast('В этом оверлее выключены алерты, включи их в настройках «События»', true);
  if (user) user = Object.assign({}, user, { nick: /twitch\.tv/i.test(user.nick) ? ChatKit.login(user.nick) : user.nick.trim().replace(/^@/, '') });
  ckTest({ type: 'chatkit:greet', role, user }, { role, user, settings: chatDraft().greet.roles[role] });
}

const ckEventTest = id => ckTest({ type: 'chatkit:test', event: id }, { event: id, settings: chatDraft().events[id] });

function ckEvents() {
  const d = chatDraft();
  const opt = ckOpt, sndOpts = ckSndOpts;
  ck.root.querySelector('#ck-events').innerHTML = ChatKit.EVENTS.map(e => {
    const v = d.events[e.id];
    const a = `data-ev="${e.id}"`;
    const inp = (k, label, extra) => `<label class="field"><span>${label}</span><input class="inp" ${a} data-k="${k}" value="${esc(v[k])}"${extra || ''}></label>`;
    return `<div class="ck-ev${v.on ? '' : ' is-off'}" style="--evc:${esc(v.color)}">
      <div class="ck-ev__head"><label class="check-line"><input type="checkbox" ${a} data-k="on"${v.on ? ' checked' : ''}>${esc(e.label)}</label>
        <button type="button" class="chip" data-ck-test="${e.id}">${icon('play')}Тест</button></div>
      <div class="ck-ev__row">
        <label class="check-line"><input type="checkbox" ${a} data-k="hl"${v.hl ? ' checked' : ''}>Выделить в чате</label>
        <label class="check-line"><input type="checkbox" ${a} data-k="alert"${v.alert ? ' checked' : ''}>Алерт на экране</label>
      </div>
      ${inp('cap', 'Метка у сообщения')}
      <div class="ck-ev__grid">${inp('text', 'Алерт: крупно')}${inp('sub', 'Алерт: строка ниже')}</div>
      <div class="ck-ev__row">
        <input type="color" class="ck-color" ${a} data-k="color" value="${esc(v.color)}" title="Цвет">
        <select class="inp" ${a} data-k="anim" style="width:auto" title="Анимация">${opt(ChatKit.ANIMS, v.anim)}</select>
        <select class="inp" ${a} data-k="sound" style="width:auto;max-width:190px" title="Звук">${sndOpts(v.sound)}</select>
        ${ckVol(a, v.vol)}
        <label class="ck-f" style="border:0;min-height:0;padding:0;gap:6px"><input class="inp" type="number" ${a} data-k="dur" value="${esc(v.dur)}" min="2" max="30" step="1" style="width:62px" title="Сколько секунд"><em>сек</em></label>
      </div>
      ${e.minLabel ? `<label class="ck-f" style="border:0;min-height:0;padding:0"><span>${esc(e.minLabel)}</span><input class="inp" type="number" ${a} data-k="min" value="${esc(v.min)}" min="0" step="1" style="flex:0 0 90px"><em>ниже: как обычное сообщение</em></label>` : ''}
      <div class="ck-ev__vars">Можно вставить: ${esc(e.vars)}</div>
    </div>`;
  }).join('');
}

// Тип значения берём из умолчаний: число, флажок или строка
function ckValue(def, el) {
  if (el.type === 'checkbox') return el.checked;
  if (typeof def === 'number') { const n = parseFloat(el.value); return isFinite(n) ? n : def; }
  return el.value;
}

// Свой звук: файл уходит в репозиторий (sounds/chat/). target: { set(path), test() } — куда поставить и как проверить
async function ckUpload(file, target) {
  const ext = (CK_SND_EXT.exec(file.name) || [])[1];
  if (!ext) return toast('Нужен звуковой файл: wav, mp3 или ogg', true);
  if (file.size > 3 * 1024 * 1024) return toast('Файл больше 3 МБ. Для алерта хватит пары секунд звука', true);
  const base = file.name.replace(CK_SND_EXT, '').toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'sound';
  const path = CK_SND_DIR + base + '.' + ext.toLowerCase();
  toast('Загружаю звук...');
  try { await siteGit.putFile(path, await file.arrayBuffer(), 'Чат: звук ' + base); }
  catch (err) { return toast(err.message, true); }
  if (ck.blobs[path]) URL.revokeObjectURL(ck.blobs[path]);
  ck.blobs[path] = URL.createObjectURL(file);
  if (!ck.sounds.some(x => x.path === path)) ck.sounds.push({ path, name: base });
  target.set(path);
  ckEvents(); ckGreet(); ckDirty();
  ckSendNow();
  target.test();
  toast('Звук загружен. Чтобы он играл в OBS, нажми «Сохранить»');
}

function ckBind(sec, box) {
  const root = ck.root;
  const sndIn = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,.wav,.mp3,.ogg', hidden: true });
  let sndTarget = null;
  const askSound = target => { sndTarget = target; sndIn.value = ''; sndIn.click(); };
  sndIn.addEventListener('change', () => { if (sndIn.files[0] && sndTarget) ckUpload(sndIn.files[0], sndTarget); });
  root.appendChild(sndIn);
  root.addEventListener('input', e => {
    const el = e.target;
    if (el.id === 'ck-live') return localStorage.setItem(CK_LIVE, el.checked ? '1' : '0');
    if (el.dataset.ck) {
      const o = ckCur(), k = el.dataset.ck;
      o[k] = ckValue(k === 'name' ? '' : ChatKit.OVERLAY[k], el);
      if (['x', 'y', 'w', 'h'].includes(k)) {
        const lim = { x: [0, 100 - o.w], y: [0, 100 - o.h], w: [3, 100], h: [3, 100] }[k];
        o[k] = Math.max(lim[0], Math.min(lim[1], o[k]));
      }
      const f = ChatKit.GROUPS.flatMap(g => g.fields).find(x => x.k === k);
      const out = el.parentElement.querySelector('output');
      if (out && f) out.textContent = f.zero && Number(o[k]) === 0 ? f.zero : o[k] + ' ' + (f.unit || '');
      const em = el.type === 'color' && el.parentElement.querySelector('em');
      if (em) em.textContent = el.value;
      if (k === 'name') { const tab = root.querySelector(`[data-ck-sel="${CSS.escape(o.id)}"]`); if (tab) tab.textContent = o.name || 'Без названия'; }
      ckDirty(); ckSend();
    } else if (el.dataset.ev) {
      const v = chatDraft().events[el.dataset.ev], k = el.dataset.k;
      if (k === 'sound' && el.value === '__upload') { // выбор файла, звук пока прежний
        el.value = v.sound;
        const id = el.dataset.ev;
        askSound({ set: p => { chatDraft().events[id].sound = p; },
          test: () => ckEventTest(id) });
        return;
      }
      v[k] = ckValue(ChatKit.EVENT[el.dataset.ev].d[k], el);
      ckVolSync(el, v, k);
      const card = el.closest('.ck-ev');
      if (k === 'on') card.classList.toggle('is-off', !v.on);
      if (k === 'color') card.style.setProperty('--evc', v.color);
      ckDirty(); ckSend();
    } else if (el.dataset.gg) {
      const g = chatDraft().greet, k = el.dataset.gg;
      g[k] = ckValue(ChatKit.GREET[k], el);
      if (k === 'scale') el.parentElement.querySelector('output').textContent = g.scale + ' %';
      if (k === 'on') el.closest('.ck-greet').classList.toggle('is-off', !g.on);
      ckDirty(); ckSend();
    } else if (el.dataset.gr || el.dataset.gu) {
      const g = chatDraft().greet, role = el.dataset.gr, k = el.dataset.k;
      const v = role ? g.roles[role] : g.users[el.dataset.gu];
      if (k === 'sound' && el.value === '__upload') {
        el.value = v.sound;
        askSound({ set: p => { v.sound = p; }, test: () => ckGreetTest(role || 'vip', role ? null : v) });
        return;
      }
      v[k] = ckValue((role ? ChatKit.GREET_ROLE[role].d : ChatKit.GREET_USER)[k], el);
      ckVolSync(el, v, k);
      if (!role && k === 'sound') { // без своего звука громкость берётся у роли
        const box = el.parentElement.querySelector('.ck-vol');
        box.classList.toggle('is-off', !v.sound);
        box.querySelector('input').disabled = !v.sound;
      }
      const card = el.closest('.ck-ev');
      if (k === 'on') card.classList.toggle('is-off', !v.on);
      if (k === 'color') card.style.setProperty('--evc', v.color);
      ckDirty(); ckSend();
    }
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = chatDraft();
    if (b.dataset.ckSel) { ck.sel = b.dataset.ckSel; ckTabs(); ckForm(); ckObs(); ckSend(); }
    else if (b.dataset.ckMode) {
      const o = ckCur();
      if (o.mode === b.dataset.ckMode) return;
      o.mode = b.dataset.ckMode;
      Object.assign(o, ChatKit.AREAS[o.mode]); // у каждого режима своё место на экране — дальше можно подвинуть
      ckForm(); ckDirty(); ckSend();
    } else if (b.dataset.ckTest) {
      ckEventTest(b.dataset.ckTest);
    } else if (b.dataset.grTest) {
      ckGreetTest(b.dataset.grTest);
    } else if (b.dataset.guTest) {
      ckGreetTest('vip', d.greet.users[b.dataset.guTest]);
    } else if (b.dataset.guDel) {
      d.greet.users.splice(Number(b.dataset.guDel), 1);
      ckGreet(); ckDirty(); ckSend();
    } else if (b.id === 'gu-add') {
      d.greet.users.push(Object.assign({}, ChatKit.GREET_USER));
      ckGreet(); ckDirty();
      root.querySelector(`[data-gu="${d.greet.users.length - 1}"]`).focus();
    } else if (b.id === 'gr-reset') {
      d.greet.resetAt = new Date().toISOString();
      ckDirty();
      toast('Нажми «Сохранить», и через минуту оверлей со всеми поздоровается заново');
    } else if (b.dataset.ckBg) {
      ck.bg = b.dataset.ckBg;
      root.querySelectorAll('[data-ck-bg]').forEach(x => x.classList.toggle('is-active', x === b));
      ck.frame.src = 'chat.html?embed&bg=' + ck.bg;
    } else if (b.id === 'ck-clear') {
      ck.frame.contentWindow.postMessage({ type: 'chatkit:clear' }, location.origin);
    } else if (b.id === 'ck-add' || b.id === 'ck-dup') {
      const base = b.id === 'ck-dup' ? ckCur() : {};
      const o = Object.assign(ChatKit.overlay(base), base, { id: newId() });
      o.name = b.id === 'ck-dup' ? (ckCur().name || 'Оверлей') + ' (копия)' : 'Оверлей ' + (d.overlays.length + 1);
      d.overlays.push(o);
      ck.sel = o.id;
      ckTabs(); ckForm(); ckObs(); ckDirty(); ckSend();
    } else if (b.id === 'ck-del') {
      const o = ckCur();
      if (!confirm(`Удалить оверлей «${o.name}»?\nЕсли он стоит в OBS, там останется вид по умолчанию. Удаление случится после «Сохранить».`)) return;
      d.overlays = d.overlays.filter(x => x !== o);
      ck.sel = d.overlays[0].id;
      ckTabs(); ckForm(); ckObs(); ckDirty(); ckSend();
    } else if (b.id === 'ck-copy') {
      const url = root.querySelector('#ck-url');
      try { await navigator.clipboard.writeText(url.value); } catch (err) { url.select(); document.execCommand('copy'); }
      b.innerHTML = icon('check') + 'Скопировано';
    } else if (b.id === 'ck-save') {
      if (!ck.dirty) return toast('Ничего не поменялось');
      const items = d.overlays.map(o => {
        const row = { id: o.id, kind: 'overlay' };
        Object.keys(ChatKit.OVERLAY).concat(['x', 'y', 'w', 'h']).forEach(k => { row[k] = o[k]; });
        return row;
      }).concat(ChatKit.EVENTS.map(e => Object.assign({ id: 'ev-' + e.id, kind: 'event', event: e.id }, d.events[e.id]))).concat(ChatKit.greetRows(d.greet));
      const names = d.overlays.map(o => o.name).join(', ');
      const ok = await save(sec, 'настройки (' + names + ')', data => {
        data.columns = ['id', 'kind', 'name', 'event'];
        data.items = items;
      }, b);
      if (ok) { ck.dirty = false; ck.root.querySelector('.ck-dirty').hidden = true; }
    }
  });
}

// ===================== настройки рулеток (data/config.json, ключи wheel_* и picker_*) =====================
// Значения по умолчанию — в wheel-kit.js (WheelKit.DEFAULTS): их же берут сами рулетки,
// если поле пустое. Колёса читают настройки при открытии страницы.
const WHEEL_LINKS = [
  ['picker.html', 'dice', 'Рулетка заказов'],
  ['chat-wheel.html', 'message', 'Чат-рулетка'],
  ['wheel.html', 'ticket', 'Рулетка билетов'],
  ['cards.html', 'sliders', 'Админка-рулетка'],
  ['cards.html?stream', 'zap', 'Хаос-рулетка'],
];
const WHEEL_SOURCES = [['anime', 'Аниме'], ['movies', 'Фильмы'], ['series', 'Сериалы'], ['games', 'Игры']];
const WHEEL_STATUSES = [['pending', 'Ещё не смотрели'], ['watching', 'Сейчас смотрим'], ['watched', 'Уже посмотрели']];
const WHEEL_SOUNDS = [['wood', 'Дерево'], ['soft', 'Мягкий'], ['ball', 'Шарик'], ['off', 'Без звука']];

function wheelSettingsHTML(c) {
  const D = WheelKit.DEFAULTS;
  const v = k => (c[k] != null && String(c[k]).trim() !== '' ? String(c[k]).trim() : String(D[k]));
  const num = (k, unit, w, attrs) => `<span class="wh-num"><input class="inp" type="number" data-w="${k}" value="${esc(v(k))}" placeholder="${esc(D[k])}" style="width:${w || 78}px"${attrs || ' min="0" step="0.5"'}>${unit ? `<em>${unit}</em>` : ''}</span>`;
  const checks = (k, opts) => {
    const on = v(k).split(',').map(x => x.trim());
    return opts.map(([id, label]) => `<label class="check-line"><input type="checkbox" data-wlist="${k}" value="${id}"${on.includes(id) ? ' checked' : ''}>${esc(label)}</label>`).join('');
  };
  const classic = v('wheel_final_mode') === 'classic';
  return `
    <div class="wh">
      <div class="cfg-group"><h3>Открыть</h3>
        <div class="quick">${WHEEL_LINKS.map(([href, ic, label]) =>
          `<a class="btn btn--ghost" href="${href}" target="_blank" rel="noopener">${icon(ic)}${label}</a>`).join('')}</div>
        <p class="hint-inline" style="margin-top:8px">Рулетка заказов и чат-рулетка берут настройки ниже при открытии: после сохранения подожди минуту и обнови страницу рулетки.</p>
      </div>

      <div class="cfg-group"><h3>Авто-выбывание</h3>
        <div class="wh-row"><span class="sch-name">Много вариантов</span>
          <span class="wh-lab">крутка</span>${num('wheel_auto_spin_many', 'с')}<span class="wh-lab">пауза перед</span>${num('wheel_auto_pause_many', 'с')}</div>
        <div class="wh-row"><span class="sch-name">Осталось ${num('wheel_auto_mid_from', '', 64, ' min="4" step="1"')} и меньше</span>
          <span class="wh-lab">крутка</span>${num('wheel_auto_spin_mid', 'с')}<span class="wh-lab">пауза перед</span>${num('wheel_auto_pause_mid', 'с')}</div>
        <div class="wh-row"><span class="sch-name">Осталось ${num('wheel_auto_late_from', '', 64, ' min="3" step="1"')} и меньше</span>
          <span class="wh-lab">крутка</span>${num('wheel_auto_spin_late', 'с')}<span class="wh-lab">пауза перед</span>${num('wheel_auto_pause_late', 'с')}</div>
        <div class="wh-row"><span class="sch-name">Финал — двое</span>
          <select class="inp" data-w="wheel_final_mode" style="width:auto">
            <option value="surprise"${classic ? '' : ' selected'}>Без замедления, резкий тормоз</option>
            <option value="classic"${classic ? ' selected' : ''}>Обычная крутка</option>
          </select>
          <span class="wh-classic"${classic ? '' : ' hidden'}><span class="wh-lab">крутка</span>${num('wheel_final_classic_spin', 'с')}</span>
          <span class="wh-lab">пауза перед</span>${num('wheel_auto_pause_final', 'с')}</div>
        <p class="hint-inline" style="margin-top:8px">Темп выбирается по тому, сколько вариантов осталось перед круткой. Пауза — перед круткой, после вылета предыдущего.</p>
      </div>

      <div class="cfg-group wh-final"${classic ? ' hidden' : ''}><h3>Финал без замедления</h3>
        <div class="wh-row"><span class="sch-name">Тормоз</span>
          <span class="wh-lab">в случайный момент между</span>${num('wheel_final_brake_from', 'с', 78, ' min="3" step="1"')}<span class="wh-lab">и</span>${num('wheel_final_brake_to', 'с', 78, ' min="3" step="1"')}</div>
        <div class="wh-row"><span class="sch-name">Скорость</span>${num('wheel_final_speed', 'оборота в секунду', 78, ' min="0.2" max="3" step="0.1"')}</div>
        <div class="wh-row"><span class="sch-name">Проскальзывание</span>
          <span class="wh-lab">шанс</span>${num('wheel_final_slip_chance', '%', 70, ' min="0" max="100" step="5"')}<span class="wh-lab">через</span>${num('wheel_final_slip_after', 'с после остановки', 70, ' min="0" step="1"')}</div>
        <div class="wh-row"><span class="sch-name"></span>
          <label class="check-line"><input type="checkbox" data-wbool="wheel_final_manual"${truthy(v('wheel_final_manual')) ? ' checked' : ''}>Такой же финал и в ручном выбывании</label></div>
        <p class="hint-inline" style="margin-top:8px">Кто окажется под стрелкой, решается заранее и честно, 50 на 50. Проскальзывание меняет только то, на ком колесо встанет сначала: шанс 0% — выключить.</p>
      </div>

      <div class="cfg-group"><h3>Вид и звук</h3>
        <div class="wh-row"><span class="sch-name">Блёстки вокруг колеса</span>${num('wheel_glitter', 'штук · 0 — без блёсток', 90, ' min="0" max="1500" step="20"')}</div>
        <div class="wh-row"><span class="sch-name">Звук щелчка</span>
          <select class="inp" data-w="wheel_sound_default" style="width:auto">${WHEEL_SOUNDS.map(([id, label]) =>
            `<option value="${id}"${v('wheel_sound_default') === id ? ' selected' : ''}>${label}</option>`).join('')}</select>
          <span class="hint-inline">— по умолчанию; кто выбрал звук на самой рулетке, у того остаётся свой</span></div>
      </div>

      <div class="cfg-group"><h3>Рулетка заказов</h3>
        <div class="wh-row"><span class="sch-name">Источники при открытии</span>${checks('picker_sources', WHEEL_SOURCES)}</div>
        <div class="wh-row"><span class="sch-name">Статусы при открытии</span>${checks('picker_statuses', WHEEL_STATUSES)}</div>
        <div class="wh-row"><span class="sch-name">Слово для сбора из чата</span>
          <input class="inp" data-w="picker_join_words" value="${esc(v('picker_join_words'))}" placeholder="${esc(D.picker_join_words)}" style="width:160px">
          <span class="hint-inline">— через запятую; засчитывается, если стоит первым в сообщении</span></div>
      </div>

      <div class="row">
        <button type="button" class="btn btn--solid" id="wh-save">${icon('check')}Сохранить рулетки</button>
        <button type="button" class="btn btn--ghost" id="wh-reset">Вернуть как было по умолчанию</button>
      </div>
    </div>`;
}

function wheelSettingsBind(sec, box, c) {
  const D = WheelKit.DEFAULTS;
  const root = box.querySelector('.wh');
  const mode = root.querySelector('[data-w="wheel_final_mode"]');
  const syncMode = () => {
    const classic = mode.value === 'classic';
    root.querySelector('.wh-classic').hidden = !classic;
    root.querySelector('.wh-final').hidden = classic;
  };
  mode.addEventListener('change', syncMode);

  $('wh-reset').addEventListener('click', () => {
    root.querySelectorAll('[data-w]').forEach(el => { el.value = String(D[el.dataset.w]); });
    root.querySelectorAll('[data-wbool]').forEach(el => { el.checked = truthy(D[el.dataset.wbool]); });
    root.querySelectorAll('[data-wlist]').forEach(el => { el.checked = String(D[el.dataset.wlist]).split(',').includes(el.value); });
    syncMode();
    toast('Вернул значения по умолчанию — нажми «Сохранить рулетки»');
  });

  $('wh-save').addEventListener('click', async e => {
    const vals = {};
    root.querySelectorAll('[data-w]').forEach(el => { vals[el.dataset.w] = el.value.trim(); });
    root.querySelectorAll('[data-wbool]').forEach(el => { vals[el.dataset.wbool] = el.checked ? 'TRUE' : 'FALSE'; });
    const lists = {};
    root.querySelectorAll('[data-wlist]').forEach(el => { (lists[el.dataset.wlist] = lists[el.dataset.wlist] || []); if (el.checked) lists[el.dataset.wlist].push(el.value); });
    Object.entries(lists).forEach(([k, arr]) => { vals[k] = arr.join(','); });

    if (!vals.picker_sources) return toast('Рулетка заказов: включи хотя бы один источник', true);
    if (!vals.picker_statuses) return toast('Рулетка заказов: включи хотя бы один статус', true);
    if (!vals.picker_join_words) return toast('Впиши слово для сбора из чата', true);
    const n = k => parseFloat(String(vals[k]).replace(',', '.'));
    if (n('wheel_auto_late_from') >= n('wheel_auto_mid_from')) return toast('Авто-выбывание: второй порог должен быть меньше первого', true);
    if (n('wheel_final_brake_to') < n('wheel_final_brake_from')) return toast('Финал: «между … и …» — второе число не может быть меньше первого', true);

    // Сравниваем с тем, что сейчас видят рулетки (пустое поле = по умолчанию)
    const now = k => (c[k] != null && String(c[k]).trim() !== '' ? String(c[k]).trim() : String(D[k]));
    const changed = Object.keys(vals).filter(k => now(k) !== vals[k]);
    if (!changed.length) return toast('Ничего не поменялось');
    const ok = await save({ ...sec, id: 'config' }, changed.join(', '), data => {
      changed.forEach(k => {
        const row = data.items.find(r => r.key === k);
        if (row) row.value = vals[k]; else data.items.push({ key: k, value: vals[k] });
      });
    }, e.currentTarget);
    if (ok && current.id === sec.id) render();
  });
}

// ===================== разделы сайта (data/modules.json) =====================
// Включить/выключить раздел, переименовать в меню, разложить по группам (выпадающие списки меню) перетаскиванием. Меню на сайте строит site.js.
// Выключенный раздел пропадает из меню, ссылки на него прячутся, а страница показывает «Раздел закрыт».
const LOCKED_MODULES = ['admin'];   // админку не выключить, иначе сюда не попасть
// Разделитель — строка без страницы с id «sep-…»: в выпадающем списке меню рисуется чертой с маленькой подписью
const modulesSection = {
  id: 'modules', label: 'Разделы', icon: 'sliders', group: 'Сайт', path: 'data/modules.json', form: true,
  panel(sec, box) {
    $('panel-title').innerHTML = icon('sliders') + 'Разделы сайта';
    // Список разделов собран в блоки: группа (выпадающий список в меню, name — её название)
    // или отдельные ссылки (name === null). Блоки идут в том же порядке, что и в меню сайта.
    let blocks = [];
    items('modules').forEach(src => {
      const m = Object.assign({}, src, { group: src.group || '' });
      if (m.group) {
        const g = blocks.find(b => b.name === m.group);
        if (g) g.items.push(m); else blocks.push({ name: m.group, items: [m] });
      } else {
        const last = blocks[blocks.length - 1];
        if (last && last.name === null) last.items.push(m); else blocks.push({ name: null, items: [m] });
      }
    });
    // Группа «только для меня» (priv): в меню её видит только браузер, где стример вошёл. В файле это колонка private у каждого раздела группы.
    blocks.forEach(b => { b.priv = b.name !== null && b.items.some(m => siteModules.isPrivate(m)); });
    // Пустые «отдельные ссылки» убираем, соседние склеиваем. Пустые группы остаются, пока не сохранили.
    const normalize = () => {
      blocks = blocks.filter(b => b.name !== null || b.items.length).reduce((out, b) => {
        const last = out[out.length - 1];
        if (b.name === null && last && last.name === null) last.items.push(...b.items); else out.push(b);
        return out;
      }, []);
    };
    const flat = () => blocks.flatMap(b => b.items.map(m => Object.assign(m, { group: b.name || '', private: b.name !== null && b.priv ? 'TRUE' : '' })));
    // Переложить раздел: из блока fb (место fr) в блок tb на место tr. tb === 'gap:k' — новой отдельной ссылкой перед блоком k.
    const moveRow = (fb, fr, tb, tr) => {
      const [m] = blocks[fb].items.splice(fr, 1);
      let target = tb;
      if (typeof tb === 'string') { target = { name: null, items: [] }; blocks.splice(+tb.slice(4), 0, target); tr = 0; }
      else target = blocks[tb];
      target.items.splice(Math.min(tr, target.items.length), 0, m);
      normalize();
    };

    const removed = new Set();   // удалённые разделители: при сохранении их не возвращаем
    const root = document.createElement('div');
    box.replaceChildren(root);
    const moveBtns = (b, r, last) => `<span class="mods__move"><button type="button" class="btn btn--sm" data-move="-1" title="Выше"${b || r ? '' : ' disabled'}>↑</button><button type="button" class="btn btn--sm" data-move="1" title="Ниже"${last ? ' disabled' : ''}>↓</button></span>`;
    // Сроки раздела: from и until. «Каждый год» хранит их без года (ММ-ДД), см. siteModules.offSeason
    const yearly = new Set(blocks.flatMap(b => b.items).filter(m => /^\d\d-\d\d$/.test(m.from || m.until || '')).map(m => m.id));
    const switchedOn = m => siteModules.isOn(Object.assign({}, m, { from: '', until: '' }));   // галочка раздела, без оглядки на сроки
    // Ежегодную дату показываем с годом: ближайший срок, который ещё не прошёл
    const seasonDates = m => {
      if (!yearly.has(m.id)) return [m.from || '', m.until || ''];
      const now = siteModules.today(), y = +now.slice(0, 4), from = m.from || '', until = m.until || '';
      const end = y + (until && until < now.slice(5) ? 1 : 0);
      return [from && (end - (until && from > until ? 1 : 0)) + '-' + from, until && end + '-' + until];
    };
    const seasonNote = m => !switchedOn(m) || !siteModules.offSeason(m) ? '' : m.from && (yearly.has(m.id) || m.from > siteModules.today())
      ? 'Сейчас закрыт, откроется сам ' + new Date(seasonDates(m)[0] + 'T12:00').toLocaleDateString('ru', { day: 'numeric', month: 'long' }) : 'Срок вышел, раздел закрыт';
    const seasonHtml = m => {
      if (!m.from && !m.until && siteModules.inMenu(m)) return '';
      const [from, until] = seasonDates(m);
      return `<div class="mods__season" title="Первый и последний день раздела. Пусто: открыт, пока не выключишь">
        <label>Открыт с <input type="date" class="inp" data-f="from" value="${esc(from)}"></label>
        <label>по <input type="date" class="inp" data-f="until" value="${esc(until)}"></label>
        <label class="check-line"><input type="checkbox" data-f="yearly"${yearly.has(m.id) ? ' checked' : ''}>Каждый год</label>
        <span class="mods__season-note">${seasonNote(m)}</span></div>`;
    };
    const rowHtml = (m, b, r, last) => {
      if (siteModules.isSeparator(m)) return `<div class="mods__row mods__row--sep" data-b="${b}" data-r="${r}">
        <span class="mods__grip" draggable="true" title="Перетащить разделитель"></span>
        <span class="mods__sep-label">Разделитель</span>
        <input class="inp" data-f="title" value="${esc(m.title)}" placeholder="Подпись над чертой, можно пусто" aria-label="Подпись разделителя">
        <span class="mods__page"><button type="button" class="btn btn--sm" data-del-sep title="Убрать разделитель">${icon('x')}Убрать</button></span>
        ${moveBtns(b, r, last)}
      </div>`;
      const locked = LOCKED_MODULES.includes(m.id);
      const on = switchedOn(m);
      return `<div class="mods__row${on ? '' : ' is-off'}" data-b="${b}" data-r="${r}">
        <span class="mods__grip" draggable="true" title="Перетащить раздел"></span>
        <label class="check-line" title="${locked ? 'Админку не выключить' : 'Раздел на сайте'}"><input type="checkbox" data-f="on"${on ? ' checked' : ''}${locked ? ' disabled' : ''}>${on ? 'Включён' : 'Выключен'}</label>
        <input class="inp" data-f="title" value="${esc(m.title)}" aria-label="Название в меню">
        <span class="mods__page">${on ? `<a href="${esc(m.page)}" target="_blank" rel="noopener">${esc(m.page)}</a>` : esc(m.page)}${blocks[b].name === null
          ? `<label class="mods__hot" title="Кнопка в меню с золотой мерцающей рамкой"><input type="checkbox" data-f="hot"${truthy(m.hot) ? ' checked' : ''}>Золотая рамка</label>` : ''}${siteModules.inMenu(m) ? '' : '<span class="hint-inline">нет в меню, вход с главной</span>'}</span>
        ${moveBtns(b, r, last)}${seasonHtml(m)}
      </div>`;
    };
    const gap = k => `<div class="mods__gap" data-gap="${k}"></div>`;
    const draw = () => {
      root.innerHTML = `<p class="hint-inline" style="margin-bottom:14px">Выключенный раздел пропадает из меню и со всех страниц, а по прямой ссылке показывает «Раздел закрыт». Данные раздела не удаляются: включишь обратно, и всё на месте.<br>
        Группа на сайте превращается в выпадающий список меню. Разделы перетаскивай за точки слева, группу за точки в её заголовке. Пустая группа не сохраняется.<br>
        «Разделитель» отделяет часть выпадающего списка чертой с маленькой подписью, например рулетки от остального. Его тоже можно перетаскивать.<br>
        «Только для меня»: посетители не видят группу в меню. Ты видишь её в браузере, где входил в админку или вводил код рулеток. На новом устройстве зажми своё имя в левом углу меню на секунду, откроется админка.</p>
        <div class="mods">${blocks.map((b, k) => gap(k) + (b.name === null
          ? `<section class="mods__group mods__group--loose" data-b="${k}"><div class="mods__head"><span class="mods__label">Отдельные ссылки в меню</span></div>`
          : `<section class="mods__group" data-b="${k}"><div class="mods__head">
              <span class="mods__grip" draggable="true" data-group-grip title="Перетащить группу"></span>
              <input class="inp mods__name" data-name="${k}" value="${esc(b.name)}" placeholder="Название группы" aria-label="Название группы">
              <span class="mods__label">выпадающий список</span>
              <label class="check-line mods__priv" title="Посетители не видят эту группу в меню"><input type="checkbox" data-priv="${k}"${b.priv ? ' checked' : ''}>Только для меня</label>
              <button type="button" class="btn btn--sm" data-add-sep="${k}" title="Черта с подписью внутри списка">${icon('plus')}Разделитель</button>
              <button type="button" class="btn btn--sm" data-ungroup="${k}" title="Разделы станут отдельными ссылками в меню">${icon('x')}Убрать группу</button>
            </div>`)
          + `<div class="mods__rows" data-b="${k}">${b.items.length
            ? b.items.map((m, r) => rowHtml(m, k, r, k === blocks.length - 1 && r === b.items.length - 1)).join('')
            : '<div class="mods__empty">Перетащи сюда разделы</div>'}</div></section>`).join('') + gap(blocks.length)}</div>
        <div class="row" style="margin-top:14px">
          <button type="button" class="btn" id="mods-group">${icon('plus')}Новая группа</button>
          <button type="button" class="btn btn--solid" id="mods-save">${icon('check')}Сохранить разделы</button>
          <span class="hint-inline">Зрители увидят изменения примерно через минуту.</span></div>`;
    };
    draw();

    const edit = e => {
      if (e.target.dataset.name !== undefined) { blocks[+e.target.dataset.name].name = e.target.value.trim(); return; }
      if (e.target.dataset.priv !== undefined) { blocks[+e.target.dataset.priv].priv = e.target.checked; return; }
      const row = e.target.closest('[data-r]'); const f = e.target.dataset.f;
      if (!row || !f) return;
      const m = blocks[+row.dataset.b].items[+row.dataset.r];
      if (f === 'on') { if (e.type === 'change') { m.on = e.target.checked ? 'TRUE' : 'FALSE'; draw(); } }
      else if (f === 'hot') { if (e.type === 'change') m.hot = e.target.checked ? 'TRUE' : ''; }
      else if (f === 'yearly') {
        if (e.type !== 'change') return;
        const [from, until] = seasonDates(m);
        if (e.target.checked) { yearly.add(m.id); m.from = from.slice(5); m.until = until.slice(5); }
        else { yearly.delete(m.id); m.from = from; m.until = until; }
        draw();
      } else if (f === 'from' || f === 'until') {
        m[f] = yearly.has(m.id) ? e.target.value.slice(5) : e.target.value;
        row.querySelector('.mods__season-note').textContent = seasonNote(m);
      } else m[f] = e.target.value.trim();
    };
    root.addEventListener('input', edit);
    root.addEventListener('change', edit);

    // ---------- перетаскивание ----------
    let drag = null;   // { row: [b, r] } или { group: b }
    const clearMarks = () => root.querySelectorAll('.drop-before,.drop-after,.drop-into,.drop-gap')
      .forEach(el => el.classList.remove('drop-before', 'drop-after', 'drop-into', 'drop-gap'));
    // Куда упадёт то, что тащим, если отпустить над этим элементом
    const dropTarget = e => {
      const g = e.target.closest('.mods__gap');
      if (g) {
        const k = +g.dataset.gap;
        if (drag.group !== undefined && (k === drag.group || k === drag.group + 1)) return null;   // группа и так здесь
        return { el: g, cls: 'drop-gap', gap: k };
      }
      if (!drag.row) return null;   // группу кладём только между блоками
      const row = e.target.closest('.mods__row');
      if (row) {
        const rect = row.getBoundingClientRect(), after = e.clientY > rect.top + rect.height / 2;
        return { el: row, cls: after ? 'drop-after' : 'drop-before', b: +row.dataset.b, r: +row.dataset.r + (after ? 1 : 0) };
      }
      const grp = e.target.closest('.mods__group');
      if (grp) { const b = +grp.dataset.b; return { el: grp, cls: 'drop-into', b, r: blocks[b].items.length }; }
      return null;
    };
    root.addEventListener('dragstart', e => {
      const grip = e.target.closest && e.target.closest('.mods__grip');
      if (!grip) return;
      const row = grip.closest('.mods__row');
      const holder = row || grip.closest('.mods__group');
      drag = row ? { row: [+row.dataset.b, +row.dataset.r] } : { group: +holder.dataset.b };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
      e.dataTransfer.setDragImage(holder, 20, 20);
      holder.classList.add('is-dragged');
      // Зоны «между блоками» раскрываем после старта: правка разметки прямо в dragstart обрывает перетаскивание
      setTimeout(() => root.querySelector('.mods').classList.add(row ? 'is-drag-row' : 'is-drag-group'), 0);
    });
    root.addEventListener('dragover', e => {
      if (!drag) return;
      const t = dropTarget(e);
      clearMarks();
      if (!t) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      t.el.classList.add(t.cls);
    });
    root.addEventListener('drop', e => {
      if (!drag) return;
      const t = dropTarget(e);
      if (!t) return;
      e.preventDefault();
      if (drag.row) {
        const [fb, fr] = drag.row;
        if (t.gap !== undefined) moveRow(fb, fr, 'gap:' + t.gap);
        else moveRow(fb, fr, t.b, t.b === fb && t.r > fr ? t.r - 1 : t.r);   // своё место в том же блоке сдвигается на один
      } else {
        const [g] = blocks.splice(drag.group, 1);
        blocks.splice(t.gap > drag.group ? t.gap - 1 : t.gap, 0, g);
        normalize();
      }
      drag = null;
      draw();
    });
    root.addEventListener('dragend', () => {
      drag = null;
      clearMarks();
      const list = root.querySelector('.mods');
      if (list) list.classList.remove('is-drag-row', 'is-drag-group');
      root.querySelectorAll('.is-dragged').forEach(el => el.classList.remove('is-dragged'));
    });

    root.addEventListener('click', e => {
      // ↑↓ для телефона: на краю группы раздел переходит в соседний блок
      const mv = e.target.closest('[data-move]');
      if (mv) {
        const row = mv.closest('[data-r]'), b = +row.dataset.b, r = +row.dataset.r, d = +mv.dataset.move;
        const items_ = blocks[b].items, j = r + d;
        if (j >= 0 && j < items_.length) [items_[r], items_[j]] = [items_[j], items_[r]];
        else if (d < 0 && b > 0) moveRow(b, r, b - 1, blocks[b - 1].items.length);
        else if (d > 0 && b < blocks.length - 1) moveRow(b, r, b + 1, 0);
        return draw();
      }
      const addSep = e.target.closest('[data-add-sep]');
      if (addSep) {
        let id;
        do id = 'sep-' + Math.random().toString(16).slice(2, 8); while (blocks.some(b => b.items.some(m => m.id === id)));
        const k = +addSep.dataset.addSep;
        blocks[k].items.push({ id, title: '', page: '', group: blocks[k].name, on: 'TRUE' });
        draw();
        const inps = root.querySelectorAll(`.mods__rows[data-b="${k}"] .mods__row--sep [data-f="title"]`);
        if (inps.length) inps[inps.length - 1].focus();
        return;
      }
      if (e.target.closest('[data-del-sep]')) {
        const row = e.target.closest('[data-r]');
        const [m] = blocks[+row.dataset.b].items.splice(+row.dataset.r, 1);
        removed.add(m.id);
        normalize();
        return draw();
      }
      const un = e.target.closest('[data-ungroup]');
      if (un) { blocks[+un.dataset.ungroup].name = null; normalize(); return draw(); }
      if (e.target.closest('#mods-group')) {
        let name = 'Новая группа', n = 2;
        while (blocks.some(b => b.name === name)) name = 'Новая группа ' + n++;
        blocks.push({ name, items: [], priv: false });
        draw();
        const inp = root.querySelector(`[data-name="${blocks.length - 1}"]`);
        inp.focus(); inp.select();
        return;
      }
      if (!e.target.closest('#mods-save')) return;
      const named = blocks.filter(b => b.name !== null && b.items.length);
      if (named.some(b => !b.name)) return toast('У группы должно быть название', true);
      if (new Set(named.map(b => b.name)).size < named.length) return toast('Две группы с одинаковым названием: переименуй одну', true);
      const list = flat();
      if (list.some(m => !m.title && !siteModules.isSeparator(m))) return toast('У каждого раздела должно быть название', true);
      const half = list.find(m => yearly.has(m.id) && !m.from !== !m.until);
      if (half) return toast(`«${half.title}»: для «Каждый год» нужны обе даты`, true);
      const before = items('modules');
      const changed = list.map(m => {
        const was = before.find(x => x.id === m.id);
        if (!was) return 'добавлен разделитель';
        if (was.on !== m.on) return (switchedOn(m) ? 'включён ' : 'выключен ') + m.title;
        if (was.title !== m.title || (was.group || '') !== m.group || (was.private || '') !== m.private || (was.hot || '') !== (m.hot || '') || (was.from || '') !== (m.from || '') || (was.until || '') !== (m.until || '')) return 'изменён ' + (m.title || 'разделитель');
        return '';
      }).filter(Boolean).concat(before.some(x => removed.has(x.id)) ? ['убран разделитель'] : []);
      const moved = list.map(m => m.id).join() !== before.map(m => m.id).join();
      if (!changed.length && !moved) return toast('Ничего не поменялось');
      save(sec, changed.concat(moved ? ['порядок'] : []).join(', '), data => {
        // Порядок и значения — как в редакторе; разделы, которых тут нет (добавлены с другого устройства), — в конец
        if (!data.columns.includes('private')) data.columns.push('private');
        if (!data.columns.includes('hot')) data.columns.push('hot');
        if (!data.columns.includes('from')) data.columns.push('from');
        if (!data.columns.includes('until')) data.columns.push('until');
        const fresh = list.map(m => Object.assign(data.items.find(x => x.id === m.id) || {}, m));
        data.items = fresh.concat(data.items.filter(x => !list.some(m => m.id === x.id) && !removed.has(x.id)));
      }, e.target.closest('#mods-save'));
    });
  },
};

// ===================== настройки сайта (config) =====================
// Часовые пояса на выбор (ключ streamer_timezone); нужного нет — впиши его в data/config.json, админка его покажет
const TIMEZONES = [['Asia/Jerusalem', 'Израиль'], ['Europe/Moscow', 'Москва'], ['Europe/Kyiv', 'Киев'], ['Europe/Minsk', 'Минск'],
  ['Europe/Berlin', 'Берлин'], ['Europe/London', 'Лондон'], ['Asia/Almaty', 'Алматы'], ['Asia/Yekaterinburg', 'Екатеринбург'],
  ['Asia/Novosibirsk', 'Новосибирск'], ['Asia/Vladivostok', 'Владивосток'], ['America/New_York', 'Нью-Йорк'], ['UTC', 'UTC']];
const CONFIG_GROUPS = [
  ['Стример', [['streamer_name', 'Имя (в меню и на главной)'], ['streamer_twitch_url', 'Ссылка на Twitch (канал для чата и рулеток)', 'url'], ['streamer_avatar_url', 'Аватарка', 'url'],
    ['streamer_timezone', 'Часовой пояс (время на сайте)', 'select', TIMEZONES], ['streamer_donate_url', 'Ссылка на донат', 'url'], ['streamer_steam_id', 'SteamID64 (часы в играх)'], ['streamer_intro', 'Приветствие на главной', 'textarea']]],
  ['Оформление', [['site_season', 'Сезонная тема', 'select', [['winter-auto', 'Зима каждый год, сама по датам'], ['winter', 'Зима всегда'], ['', 'Без сезона']]],
    ['site_season_on', 'Зима включается', 'monthday', '12-01'], ['site_season_off', 'Зима выключается', 'monthday', '03-01']]],
  // На сайт уходит только SHA-256 хэш кода; пустое поле — код не меняется
  ['Доступ к рулеткам', [['streamer_code_hash', 'Новый код для рулеток, карточек и «Боли»', 'code']]],
  ['Розыгрыш', [['raffle_active', 'Розыгрыш идёт', 'bool'], ['raffle_title', 'Подпись таймера'], ['raffle_date', 'Дата розыгрыша', 'raffle'], ['tickets_banner_url', 'Баннер над билетами', 'url']]],
];
const configSection = {
  id: 'config', label: 'Настройки', icon: 'sliders', group: 'Сайт', path: 'data/config.json', page: 'index.html', form: true,
  panel(sec, box) {
    $('panel-title').innerHTML = icon('sliders') + 'Настройки сайта';
    const c = config();
    // Расписание, рулетка и кино — на своей вкладке «Расписание»
    const known = new Set(CONFIG_GROUPS.flatMap(g => g[1].map(x => x[0])).concat(DAY_KEYS.map(k => 'schedule_' + k), ['picker_time', 'movie_time'],
      Object.keys(c).filter(k => k.startsWith('screen_')), // заставки — на своей вкладке
      Object.keys(WheelKit.DEFAULTS))); // рулетки — своим блоком ниже
    const input = ([k, label, type, options]) => {
      const v = c[k] || '';
      if (type === 'select') {
        const opts = options.some(o => o[0] === v) ? options : options.concat([[v, v]]);
        return `<label class="field" style="flex:1 1 240px"><span>${esc(label)}</span><select class="inp" data-k="${k}">${opts.map(([val, text]) => `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`;
      }
      if (type === 'code') return `<label class="field" style="flex:1 1 300px"><span>${esc(label)}</span><input class="inp" type="password" data-k="${k}" data-code="1" autocomplete="new-password" placeholder="${v ? 'код задан, впиши новый, чтобы сменить' : 'код не задан: вход только по токену'}"></label>
        <p class="hint-inline" style="flex:1 1 100%">Верный код помнится в браузере. Сменишь код, и все браузеры и OBS спросят новый.</p>`;
      if (type === 'textarea') return `<label class="field" style="flex:1 1 100%"><span>${esc(label)}</span><textarea class="inp" data-k="${k}" rows="3">${esc(v)}</textarea></label>`;
      if (type === 'bool') return `<div class="field" style="flex:1 1 160px"><span>${esc(label)}</span><label class="check-line"><input type="checkbox" data-k="${k}"${truthy(v) ? ' checked' : ''}>Да</label></div>`;
      if (type === 'monthday') { // день без года, «ММ-ДД»; options — значение, если в файле пусто
        const [mo, d] = (/^\d\d-\d\d$/.test(v) ? v : options).split('-');
        const opts = (n, cur, text) => Array.from({ length: n }, (_, i) => `<option value="${pad(i + 1)}"${+cur === i + 1 ? ' selected' : ''}>${text(i)}</option>`).join('');
        const month = i => new Date(2000, i, 1).toLocaleDateString('ru', { day: 'numeric', month: 'long' }).replace(/^\S+\s/, '');   // «декабря»
        return `<div class="field" style="flex:0 1 240px" data-monthday><span>${esc(label)}</span><span class="cfg-md">
          <select class="inp" data-k="${k}" data-part="md" aria-label="${esc(label)}: день">${opts(31, d, i => i + 1)}</select><select class="inp" data-md-month="${k}" aria-label="${esc(label)}: месяц">${opts(12, mo, month)}</select></span></div>`;
      }
      if (type === 'raffle') { // в Config дата розыгрыша — «YYYY-MM-DD HH:MM»
        const m = v.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/) || [];
        return `<label class="field" style="flex:1 1 160px"><span>${esc(label)}</span><input class="inp" type="date" data-k="${k}" data-part="d" value="${m[1] || ''}"></label>
          <label class="field" style="flex:1 1 120px"><span>Время</span><input class="inp" type="time" data-k="${k}" data-part="t" value="${m[2] ? m[2].padStart(5, '0') : ''}"></label>`;
      }
      return `<label class="field" style="flex:1 1 ${type === 'time' ? '120px' : '240px'}"><span>${esc(label)}</span><input class="inp" type="${type || 'text'}" data-k="${k}" value="${esc(v)}"></label>`;
    };
    box.innerHTML = CONFIG_GROUPS.map(([title, keys], i) => `<div class="cfg-group"><h3>${title}</h3><div class="row">${keys.map(input).join('')}</div></div>` + (i === 0
      ? `<div class="cfg-group"><h3>Расписание стримов</h3><p class="hint-inline">Дни, рулетка и кино — на вкладке <a href="#schedule" style="color:var(--gold)">«Расписание»</a>.</p></div>` : '')).join('') +
      (Object.keys(c).some(k => !known.has(k)) ? `<div class="cfg-group"><h3>Прочее</h3><div class="row">${Object.keys(c).filter(k => !known.has(k)).map(k => input([k, k])).join('')}</div></div>` : '') +
      `<div class="cfg-group"><h3>Рулетки</h3><p class="hint-inline">Настройки всех рулеток — на вкладке <a href="#wheels" style="color:var(--gold)">«Рулетки»</a>.</p></div>` +
      `<div class="row"><button type="button" class="btn btn--solid" id="cfg-save">${icon('check')}Сохранить настройки</button></div>`;
    // Даты зимы нужны, только когда она включается сама
    const theme = box.querySelector('[data-k="site_season"]');
    const showDates = () => box.querySelectorAll('[data-monthday]').forEach(el => { el.hidden = theme.value !== 'winter-auto'; });
    theme.addEventListener('change', showDates);
    showDates();
    $('cfg-save').addEventListener('click', async e => {
      const btn = e.currentTarget;
      const vals = {};
      for (const el of box.querySelectorAll('[data-code]')) {
        const code = el.value.trim();
        if (!code) continue;
        if (code.length < 4) return toast('Код для рулеток: хотя бы 4 символа', true);
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
        vals[el.dataset.k] = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
      box.querySelectorAll('[data-k]').forEach(el => {
        const k = el.dataset.k;
        if (el.dataset.code) return;
        if (el.type === 'checkbox') vals[k] = el.checked ? 'TRUE' : 'FALSE';
        else if (el.dataset.part === 'md') vals[k] = box.querySelector(`[data-md-month="${k}"]`).value + '-' + el.value;
        else if (el.dataset.part === 'd') vals[k] = el.value ? el.value + (box.querySelector(`[data-k="${k}"][data-part="t"]`).value ? ' ' + box.querySelector(`[data-k="${k}"][data-part="t"]`).value : '') : '';
        else if (el.dataset.part !== 't') vals[k] = el.value.trim();
      });
      const changed = Object.keys(vals).filter(k => (c[k] || '') !== vals[k]);
      if (!changed.length) return toast('Ничего не поменялось');
      save(sec, 'изменено ' + changed.join(', '), data => {
        changed.forEach(k => {
          const row = data.items.find(r => r.key === k);
          if (row) row.value = vals[k]; else data.items.push({ key: k, value: vals[k] });
        });
      }, btn);
    });
  },
};

// ===================== расписание стримов (data/config.json) =====================
// Время — по часам стримера (siteTime.streamer, пояс из «Настроек»). Рядом с каждым днём — как это видят по Москве:
// в РФ нет перехода на зимнее время, поэтому после перевода часов у стримера всё сдвигают на час кнопкой «−1 ч» / «+1 ч».
// Кино «сразу после рулетки» хранится как movie_time = picker_time — так его понимают и главная, и быстрые панели.
const MSK = 'Europe/Moscow';
const scheduleSection = {
  id: 'schedule', data: 'config', label: 'Расписание', icon: 'calendar', group: 'Сайт', path: 'data/config.json', page: 'index.html', form: true,
  panel(sec, box) {
    $('panel-title').innerHTML = icon('calendar') + 'Расписание стримов';
    const c = config();
    const range = v => (String(v || '').match(/(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})/) || []).slice(1).map(t => t.padStart(5, '0'));
    const picker = /^\d{1,2}:\d{2}$/.test(c.picker_time || '') ? c.picker_time.padStart(5, '0') : '19:00';
    const movie = /^\d{1,2}:\d{2}$/.test(c.movie_time || '') ? c.movie_time.padStart(5, '0') : '20:00';
    const offs = tz => siteTime.offsetLabel(siteTime.offset(tz));
    const NOTICE_PRESETS = ['Болею', 'Отдых', 'Много работы, сорян', 'Уехал', 'Отпуск'];
    const noticeUntil = /^\d{4}-\d{2}-\d{2}$/.test(c.schedule_notice_until || '') ? c.schedule_notice_until : '';
    box.innerHTML = `
      <div class="cfg-group"><h3>Объявление поверх расписания</h3>
        <div class="sch-notice">
          <input class="inp" id="sch-notice" value="${esc(c.schedule_notice || '')}" maxlength="40" placeholder="Пусто: объявления нет" aria-label="Текст объявления">
          <span class="sch-notice__presets">${NOTICE_PRESETS.map(t => `<button type="button" class="btn btn--sm btn--ghost" data-notice="${esc(t)}">${esc(t)}</button>`).join('')}</span>
        </div>
        <div class="sch-day">
          <span class="sch-name">Последний день</span>
          <input class="inp" type="date" id="sch-notice-until" value="${noticeUntil}" aria-label="Последний день объявления">
          <button type="button" class="btn btn--sm" id="sch-notice-clear">${icon('x')}Убрать объявление</button>
        </div>
        <p class="hint-inline" style="margin-top:8px">На главной дни станут бледными, а сверху повиснет плашка с этим текстом. С датой плашка сама пропадёт на следующий день после неё, без даты висит, пока не уберёшь.</p>
      </div>
      <div class="cfg-group"><h3>Дни <em class="hint-inline" style="text-transform:none;letter-spacing:0">— время по часам стримера (${offs(siteTime.streamer)}), справа — по Москве (${offs(MSK)})</em></h3>
        <div class="sch-days">${[1, 2, 3, 4, 5, 6, 0].map(d => {
          const [from, to] = range(c['schedule_' + DAY_KEYS[d]]);
          return `<div class="sch-day${from ? '' : ' is-off'}" data-day="${d}">
            <label class="check-line"><input type="checkbox" data-on${from ? ' checked' : ''}>${DAY_NAMES[d]}</label>
            <input class="inp" type="time" data-from value="${from || '17:00'}" aria-label="${DAY_NAMES[d]}: начало">
            <span class="sch-dash">до</span>
            <input class="inp" type="time" data-to value="${to || '22:00'}" aria-label="${DAY_NAMES[d]}: конец">
            <span class="sch-msk" data-msk></span></div>`;
        }).join('')}</div></div>
      <div class="cfg-group"><h3>Рулетка и кино</h3>
        <div class="sch-day" data-day="picker">
          <span class="sch-name">Рулетка заказов</span>
          <input class="inp" type="time" id="sch-picker" value="${picker}"><span class="sch-msk" data-msk></span></div>
        <div class="sch-day" data-day="movie">
          <span class="sch-name">Кино</span>
          <label class="check-line"><input type="checkbox" id="sch-after"${movie === picker ? ' checked' : ''}>Сразу после рулетки</label>
          <input class="inp" type="time" id="sch-movie" value="${movie}"${movie === picker ? ' disabled' : ''}><span class="sch-msk" data-msk></span></div>
      </div>
      <div class="cfg-group"><h3>Переход на зимнее / летнее время</h3>
        <div class="sch-shift">
          <button type="button" class="btn btn--ghost" data-shift="-60">−1 ч</button>
          <button type="button" class="btn btn--ghost" data-shift="60">+1 ч</button>
          <span class="hint-inline">Сдвигает всё сразу: дни, рулетку, кино. У тебя перевели часы на зимнее время — «−1 ч», и у зрителей из РФ
            всё останется как было; весной, на летнее, — «+1 ч». Уже назначенные показы не меняются.</span>
        </div>
      </div>
      <div class="row"><button type="button" class="btn btn--solid" id="sch-save">${icon('check')}Сохранить расписание</button></div>`;

    // Как время стримера выглядит по Москве (на ближайший такой день недели — с учётом перевода часов)
    const msk = (hm, wd) => {
      const t = today();
      const d = siteTime.at(t.y, t.mo, t.d + (wd == null ? 0 : (wd - t.wd + 7) % 7), +hm.slice(0, 2), +hm.slice(3, 5));
      const p = siteTime.parts(d, MSK);
      const shift = wd == null ? 0 : (p.wd - wd + 7) % 7;
      return `${pad(p.h)}:${pad(p.mi)}${shift ? ` (${DAY_NAMES[p.wd].toLowerCase()})` : ''}`;
    };
    const after = $('sch-after');
    const refresh = () => {
      box.querySelectorAll('.sch-days .sch-day').forEach(row => {
        const on = row.querySelector('[data-on]').checked, wd = +row.dataset.day;
        row.classList.toggle('is-off', !on);
        row.querySelectorAll('input[type=time]').forEach(i => { i.disabled = !on; });
        row.querySelector('[data-msk]').textContent = on ? `МСК ${msk(row.querySelector('[data-from]').value, wd)}–${msk(row.querySelector('[data-to]').value, wd)}` : 'выходной';
      });
      if (after.checked) $('sch-movie').value = $('sch-picker').value;
      $('sch-movie').disabled = after.checked;
      box.querySelector('[data-day="picker"] [data-msk]').textContent = `МСК ${msk($('sch-picker').value)}`;
      box.querySelector('[data-day="movie"] [data-msk]').textContent = after.checked ? '' : `МСК ${msk($('sch-movie').value)}`;
    };
    box.addEventListener('input', refresh);
    box.addEventListener('change', refresh);
    refresh();
    box.querySelectorAll('[data-notice]').forEach(b => b.addEventListener('click', () => { $('sch-notice').value = b.dataset.notice; }));
    $('sch-notice-clear').addEventListener('click', () => { $('sch-notice').value = ''; $('sch-notice-until').value = ''; toast('Объявление убрано, нажми «Сохранить»'); });

    // −1 ч / +1 ч: сдвигаем все поля времени (сохраняется кнопкой «Сохранить»)
    box.querySelectorAll('[data-shift]').forEach(b => b.addEventListener('click', () => {
      const by = +b.dataset.shift;
      box.querySelectorAll('input[type=time]').forEach(i => {
        if (!i.value) return;
        const m = ((+i.value.slice(0, 2) * 60 + +i.value.slice(3, 5) + by) % 1440 + 1440) % 1440;
        i.value = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      });
      refresh();
      toast(`Сдвинуто на ${by > 0 ? '+' : '−'}1 ч — проверь и нажми «Сохранить»`);
    }));

    $('sch-save').addEventListener('click', async e => {
      const vals = {};
      for (const row of box.querySelectorAll('.sch-days .sch-day')) {
        const on = row.querySelector('[data-on]').checked;
        const from = row.querySelector('[data-from]').value, to = row.querySelector('[data-to]').value;
        if (on && (!from || !to)) return toast(`${DAY_NAMES[+row.dataset.day]}: укажи начало и конец стрима`, true);
        vals['schedule_' + DAY_KEYS[+row.dataset.day]] = on ? `${from}-${to}` : '';
      }
      if (!$('sch-picker').value) return toast('Укажи время рулетки', true);
      vals.picker_time = $('sch-picker').value;
      vals.movie_time = after.checked ? vals.picker_time : $('sch-movie').value || vals.picker_time;
      vals.schedule_notice = $('sch-notice').value.trim();
      vals.schedule_notice_until = vals.schedule_notice ? $('sch-notice-until').value : '';
      const changed = Object.keys(vals).filter(k => (c[k] || '') !== vals[k]);
      if (!changed.length) return toast('Ничего не поменялось');
      const ok = await save({ ...sec, id: 'config' }, 'изменено ' + changed.join(', '), data => {
        changed.forEach(k => {
          const row = data.items.find(r => r.key === k);
          if (row) row.value = vals[k]; else data.items.push({ key: k, value: vals[k] });
        });
      }, e.currentTarget);
      if (ok && current === sec) render();
    });
  },
};

// ===================== ёлка (tree.html) =====================
// data/tree.json: строка kind 'settings' и шарики kind 'ball'. Шарик добавляется и убирается сразу (коммитом),
// настройки — черновиком с живым предпросмотром, в OBS после «Сохранить». Умолчания и поля — kits/tree-kit.js.
const treeSection = { id: 'tree', label: 'Ёлка', icon: 'tree', group: 'Стрим', path: 'data/tree.json', form: true, panel: treePanel };
const tr = { draft: null, base: null, dirty: false, bg: 'dark', demo: 0, root: null, frame: null, sendQ: 0, bridge: null, pushQ: 0, synced: false };
const TR_POS = ['anchor', 'x', 'y', 'scale']; // место на экране уходит в OBS через мост сразу, ещё до «Сохранить»

// Мост (как у модификаторов): ёлка целиком — сохранённые настройки и шарики, место на экране — из черновика.
// Без моста OBS возьмёт ёлку с сайта примерно через минуту.
function trPushNow() {
  if (!files.tree) return;
  const saved = TreeKit.read(files.tree.data);
  const draft = treeDraft().settings;
  TR_POS.forEach(k => { saved.settings[k] = draft[k]; });
  fetch(PAIN_BRIDGE + '/api/tree', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pain-Bridge': '1' },
    body: JSON.stringify({ settings: saved.settings, balls: saved.balls.filter(b => TreeKit.alive(b)), updatedAt: Date.now() }) })
    .then(r => { tr.bridge = r.ok; }, () => { tr.bridge = false; })
    .then(trBridgeStat);
}
function trPush(delay) { clearTimeout(tr.pushQ); tr.pushQ = setTimeout(trPushNow, delay || 0); }

// Закрепить места висящих шариков в файле: снятый или упавший шарик оставляет дырку, соседи не перескакивают
function trFreeze(data) {
  ['until', 'slot', 'sum'].forEach(c => { if (data.columns && !data.columns.includes(c)) data.columns.push(c); });
  const r = TreeKit.read(data);
  TreeKit.place(r.balls, r.settings).placed.forEach(p => { const it = data.items.find(x => x.id === p.ball.id); if (it) it.slot = p.slot; });
}
const trUntil = ms => (Number(ms) ? Date.now() + Number(ms) : '');
const trDurOpts = (label) => `<option value="" selected>${esc(label)}</option>` +
  TreeKit.DURATIONS.map(([ms, t]) => `<option value="${ms}">${ms ? 'Ещё ' + esc(t.toLowerCase()) : 'Висит всегда'}</option>`).join('');
function trBridgeStat() {
  const el = tr.root && tr.root.querySelector('#tr-bridge');
  if (!el) return;
  el.className = 'tr-bridge' + (tr.bridge ? ' is-on' : tr.bridge === false ? ' is-off' : '');
  el.textContent = tr.bridge ? 'Мост на связи: шарики и место ёлки в OBS меняются сразу.'
    : tr.bridge === false ? 'Мост не отвечает: OBS возьмёт ёлку с сайта примерно через минуту после сохранения. Запусти мост или перезапусти, если он старой версии.'
    : 'Проверяю мост...';
}

function treeDraft() {
  if (!tr.draft || tr.base !== files.tree) {
    const keepDirty = tr.dirty && tr.draft;
    const r = TreeKit.read(files.tree.data);
    tr.draft = { settings: keepDirty ? tr.draft.settings : r.settings, balls: r.balls }; // несохранённые настройки не теряем при добавлении шарика
    tr.base = files.tree;
    if (!keepDirty) tr.dirty = false;
  }
  return tr.draft;
}
function trBalls() {
  const d = treeDraft();
  const alive = d.balls.filter(b => TreeKit.alive(b)).length;
  if (tr.demo <= alive) return d.balls;
  const fake = ['Snegovik', 'kotik_42', 'MrsClaus', 'Elka_Palka', 'Mandarin', 'GrinchTV', 'olivie', 'Ded_Moroz', 'shampusik', 'Varezhka'];
  const viewers = items('viewers').filter(v => v.avatar_url);
  return d.balls.concat(Array.from({ length: tr.demo - alive }, (_, i) => {
    const v = viewers[i % Math.max(1, viewers.length)];
    return { id: 'demo-' + i, nick: v ? v.nick : fake[i % fake.length], avatar: v ? v.avatar_url : '', reason: 'donate', color: '' };
  }));
}
function trSendNow() {
  const w = tr.frame && tr.frame.contentWindow;
  if (w) w.postMessage({ type: 'tree:set', settings: treeDraft().settings, balls: trBalls() }, location.origin);
}
function trSend() { cancelAnimationFrame(tr.sendQ); tr.sendQ = requestAnimationFrame(trSendNow); }
function trDirty() {
  tr.dirty = true;
  const d = tr.root && tr.root.querySelector('.ck-dirty');
  if (d) d.hidden = false;
}
window.addEventListener('beforeunload', e => { if (tr.dirty) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || !tr.frame || e.source !== tr.frame.contentWindow) return;
  if (e.data.type === 'tree:ready') trSendNow();
  if (e.data.type === 'tree:pos') {
    const s = treeDraft().settings;
    s.x = e.data.x; s.y = e.data.y;
    ['x', 'y'].forEach(k => {
      const el = tr.root.querySelector(`[data-tr="${k}"]`);
      if (el) { el.value = s[k]; el.nextElementSibling.textContent = s[k] + ' %'; }
    });
    trDirty();
    trPush(150);
  }
});

// Аватарка: из «Зрителей», иначе с Twitch (decapi.me отдаёт ссылку на картинку профиля по нику)
async function trAvatar(nick) {
  const v = items('viewers').find(x => low(x.nick) === low(nick));
  if (v && v.avatar_url) return v.avatar_url;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch('https://decapi.me/twitch/avatar/' + encodeURIComponent(nick.replace(/^@/, '')), { signal: ctl.signal });
    clearTimeout(t);
    const url = (await res.text()).trim();
    return /^https:\/\/\S+$/.test(url) ? url : '';
  } catch (e) { return ''; }
}

function treePanel(sec, box) {
  $('panel-title').innerHTML = icon('tree') + 'Ёлка на стриме';
  treeDraft();
  if (!box.querySelector('#tr-root')) {
    box.innerHTML = `<div id="tr-root">
      <div class="tr-add">
        <label class="field" style="flex:1 1 200px"><span>Ник</span><input class="inp" id="tr-nick" data-sug="nicks" placeholder="ник зрителя" autocomplete="off"></label>
        <label class="field" style="flex:0 1 210px"><span>За что</span><select class="inp" id="tr-reason">${TreeKit.REASONS.map(([id, t]) => `<option value="${id}">${esc(t)}</option>`).join('')}</select></label>
        <label class="field" style="flex:0 1 120px"><span>Донат, ₽</span><input class="inp" id="tr-sum" type="number" min="0" step="1" inputmode="numeric" placeholder="сумма"></label>
        <label class="field" style="flex:0 1 150px"><span>Сколько висит</span><select class="inp" id="tr-dur">${TreeKit.DURATIONS.map(([ms, t]) =>
          `<option value="${ms}"${String(ms) === (localStorage.getItem('hof-tree-dur') || '0') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <div class="field" style="flex:0 1 auto"><span>Цвет шарика</span><div class="tr-colors" id="tr-colors"></div></div>
        <button type="button" class="btn btn--solid" id="tr-hang">${icon('plus')}Повесить шарик</button>
      </div>
      <p class="tr-price" id="tr-price"></p>
      <p class="hint-inline" id="tr-stat" style="margin:4px 0 18px"></p>
      <div class="ck-grid">
        <div id="tr-form"></div>
        <div class="ck-main">
          <div class="ck-stage" id="tr-stage"><iframe id="tr-frame" title="Предпросмотр ёлки"></iframe></div>
          <div class="ck-tools"><span class="tabs__label">Проверить</span>
            <button type="button" class="chip" id="tr-test">${icon('sparkles')}Новый шарик</button>
            <span class="tabs__label" style="margin-left:8px">Как будет</span>${[0, 4, 12, 25, 50].map(n =>
              `<button type="button" class="chip${tr.demo === n ? ' is-active' : ''}" data-tr-demo="${n}">${n ? n : 'Сейчас'}</button>`).join('')}</div>
          <div class="ck-tools"><span class="tabs__label">Фон</span>${[['dark', 'Тёмный'], ['light', 'Светлый'], ['check', 'Шахматка']].map(([id, l]) =>
            `<button type="button" class="chip${tr.bg === id ? ' is-active' : ''}" data-tr-bg="${id}">${l}</button>`).join('')}</div>
          <div class="quick"><label class="field"><span>Ссылка для OBS</span><input class="inp" id="tr-url" value="${esc(new URL('tree.html', location.href).href)}" readonly></label>
            <button type="button" class="btn" id="tr-copy">${icon('copy')}Копировать</button></div>
          <p class="tr-bridge" id="tr-bridge"></p>
          <p class="hint-inline">Ёлку в предпросмотре можно тащить мышкой. В OBS: Browser source 1920×1080 на весь экран. «Как будет» показывает ненастоящие шарики, в OBS их нет.</p>
        </div>
      </div>
      <div class="cfg-group" style="margin-top:26px"><h3>Шарики на ёлке</h3><div class="tr-list" id="tr-list"></div></div>
      <div class="cfg-group" id="tr-fallen-box" style="margin-top:18px" hidden><h3>Упали с ёлки</h3>
        <p class="hint-inline" style="margin:-4px 0 10px">Срок вышел, на стриме они разбились. Можно повесить снова: выбери срок.</p><div class="tr-list" id="tr-fallen"></div></div>
      <div class="cfg-group tr-panel" style="margin-top:18px"><h3>Плашка под стрим</h3>
        <p class="hint-inline" style="margin:-4px 0 12px">Картинка для панели на Twitch. Цены берутся из настроек ёлки (группа «Цены»), тексты правь справа. Не забудь «Сохранить настройки», потом скачай картинку и загрузи в «Изменить панели» под стримом.</p>
        <div class="tr-panel__row"><canvas id="tr-panel" width="640" height="720"></canvas>
          <div class="tr-panel__side">
            <label class="field"><span>Заголовок</span><input class="inp" data-trp="panelTitle" maxlength="40"></label>
            <label class="field"><span>Под заголовком</span><input class="inp" data-trp="panelSub" maxlength="60"></label>
            <label class="field"><span>Как заказать</span><input class="inp" data-trp="panelHow" maxlength="50"></label>
            <button type="button" class="btn btn--solid" id="tr-panel-dl">${icon('download')}Скачать картинку</button>
            <label class="field"><span>Текст под картинкой</span><textarea class="inp" id="tr-panel-text" data-trp="panelText" rows="8"></textarea></label>
            <p class="hint-inline" id="tr-panel-auto"></p>
            <div class="tr-panel__btns"><button type="button" class="btn" id="tr-panel-copy">${icon('copy')}Копировать текст</button>
              <button type="button" class="btn btn--ghost" id="tr-panel-reset">${icon('refresh')}Собрать заново из цен</button></div>
            <label class="field"><span>Ссылка с картинки</span><input class="inp" id="tr-panel-url" value="https://www.donationalerts.com/r/pariparikai" readonly></label>
          </div></div>
      </div>
      <div class="ck-save">
        <button type="button" class="btn btn--solid" id="tr-save">${icon('check')}Сохранить настройки</button>
        <span class="ck-dirty" hidden>Есть несохранённые правки</span>
        <span class="hint-inline">Шарики сохраняются сразу. В OBS всё подхватится примерно через минуту.</span>
      </div></div>`;
    tr.root = box.querySelector('#tr-root');
    tr.frame = box.querySelector('#tr-frame');
    tr.frame.src = 'tree.html?embed&bg=' + tr.bg;
    const stage = box.querySelector('#tr-stage');
    new ResizeObserver(() => { tr.frame.style.transform = `scale(${stage.clientWidth / 1920})`; }).observe(stage);
    tr.color = '';
    trBind(sec);
  }
  if (!tr.synced) { tr.synced = true; trPush(); } // мост мог пропустить правки с другого устройства
  trBridgeStat();
  tr.root.querySelector('.ck-dirty').hidden = !tr.dirty;
  trColors();
  trForm();
  trList();
  trPrice();
  trPanel();
  trSend();
}

function trColors() {
  tr.root.querySelector('#tr-colors').innerHTML = `<button type="button" class="tr-sw tr-sw--auto${tr.color ? '' : ' is-active'}" data-tr-color="" title="По нику">A</button>` +
    TreeKit.COLORS.map(([id, name, hex]) => `<button type="button" class="tr-sw${tr.color === id ? ' is-active' : ''}" data-tr-color="${id}" title="${esc(name)}" style="--c:${hex}"></button>`).join('');
}

function trField(f, v) {
  const k = `data-tr="${f.k}"`;
  const label = `<span>${esc(f.label)}${f.hint ? ` <em>· ${esc(f.hint)}</em>` : ''}</span>`;
  const out = val => (f.zero && Number(val) === 0 ? f.zero : val + ' ' + (f.unit || ''));
  switch (f.type) {
    case 'range': return `<label class="ck-f">${label}<input type="range" ${k} min="${f.min}" max="${f.max}" step="${f.step}" value="${esc(v)}"><output>${esc(out(v))}</output></label>`;
    case 'select': return `<label class="ck-f">${label}<select class="inp" ${k}>${f.opts.map(([id, t]) =>
      `<option value="${esc(id)}"${String(id) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    case 'bool': return `<div class="ck-f">${label}<label class="check-line"><input type="checkbox" ${k}${v ? ' checked' : ''}>${esc(f.on || '')}</label></div>`;
    case 'chips': return `<div class="ck-f">${label}<div class="tr-chips">${f.opts.map(([id, t]) =>
      `<button type="button" class="chip${String(id) === String(v) ? ' is-active' : ''}" data-tr-chip="${f.k}" data-v="${esc(id)}">${esc(t)}</button>`).join('')}</div></div>`;
    case 'num': return `<label class="ck-f">${label}<input class="inp" type="number" min="0" step="1" ${k} value="${esc(v)}"><output>${esc(f.unit || '')}</output></label>`;
    case 'date': return `<label class="ck-f">${label}<input class="inp" type="date" ${k} value="${esc(v)}"></label>`;
    default: return `<label class="ck-f">${label}<input class="inp" ${k} value="${esc(v)}" placeholder="${esc(f.ph || '')}"></label>`;
  }
}
function trForm() {
  const s = treeDraft().settings;
  tr.root.querySelector('#tr-form').innerHTML = TreeKit.GROUPS.map(g =>
    `<div class="ck-group"><h3>${esc(g.title)}</h3>${g.fields.map(f => trField(f, s[f.k])).join('')}</div>`).join('');
}

function trStat() {
  const n = treeDraft().balls.filter(b => TreeKit.alive(b)).length;
  const size = TreeKit.sizeFor(n, treeDraft().settings);
  const next = TreeKit.SIZES[TreeKit.SIZES.indexOf(size) + 1];
  let t = `Шариков: ${n}. Сейчас ёлка «${size.name}», на ней до ${size.cap}.`;
  if (n > size.cap) t += ` Не влезают ${n - size.cap}: ${treeDraft().settings.size === 'auto' ? 'больше шариков ёлка не держит' : 'выбери ёлку побольше или «Сама растёт»'}.`;
  else if (treeDraft().settings.size === 'auto' && next) t += ` С ${size.cap + 1}-го вырастет в «${next.name}».`;
  tr.root.querySelector('#tr-stat').textContent = t;
}

function trList() {
  trStat();
  const now = Date.now();
  const all = treeDraft().balls;
  const balls = all.filter(b => TreeKit.alive(b, now)), fallen = all.filter(b => !TreeKit.alive(b, now));
  const row = (b, i) => {
    const c = TreeKit.colorOf(b);
    const reason = (TreeKit.REASONS.find(r => r[0] === b.reason) || [])[1] || '';
    const left = b.until ? (b.until > now ? TreeKit.leftText(b.until, now) : 'упал ' + new Date(b.until).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : 'висит всегда';
    const down = b.until && b.until <= now;
    return `<div class="tr-ball${down ? ' is-fallen' : ''}" data-id="${esc(b.id)}">
      <span class="tr-ball__n">${i == null ? '' : i + 1}</span>
      <span class="tr-ball__ava" style="--c:${c}"${b.avatar ? ` ><img src="${esc(b.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `>${esc(b.nick.slice(0, 2).toUpperCase())}`}</span>
      <span class="tr-ball__txt"><b>${esc(b.nick)}</b><small>${esc([reason + (b.sum ? ' ' + b.sum.toLocaleString('ru-RU') + ' ₽' : ''), shortDay(b.date)].filter(Boolean).join(' · '))}</small></span>
      <select class="inp tr-ball__color${b.until && !down && b.until - now < 3600e3 ? ' is-soon' : ''}" data-tr-until title="Сколько ещё висит">${trDurOpts(left)}</select>
      ${down ? '' : `<select class="inp tr-ball__color" data-tr-recolor title="Цвет шарика"><option value="">По нику</option>${TreeKit.COLORS.map(([id, name]) => `<option value="${id}"${b.color === id ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>
      <button type="button" class="btn btn--ghost btn--sm" data-tr-ava title="Взять аватарку с Twitch заново">${icon('refresh')}</button>`}
      <button type="button" class="btn btn--danger btn--sm" data-tr-del title="${down ? 'Убрать из списка' : 'Снять шарик: на стриме он упадёт и разобьётся'}">${icon('x')}</button>
    </div>`;
  };
  tr.root.querySelector('#tr-list').innerHTML = balls.length ? balls.map(row).join('') : '<p class="hint-inline">Пока ни одного. Впиши ник сверху и жми «Повесить шарик».</p>';
  tr.root.querySelector('#tr-fallen-box').hidden = !fallen.length;
  tr.root.querySelector('#tr-fallen').innerHTML = fallen.sort((a, b) => b.until - a.until).map(b => row(b, null)).join('');
}
// «ещё 3 ч» тикает, упавшие переезжают в свой список
setInterval(() => {
  if (!tr.root || !tr.root.isConnected || current.id !== 'tree') return;
  const a = document.activeElement;
  if (a && tr.root.contains(a) && a.tagName === 'SELECT') return;
  trList();
}, 30e3);

// Донат в поле «Донат, ₽»: 0 — поле пустое или денег не хватило даже на час
function trSum() {
  const n = Math.floor(Number(tr.root.querySelector('#tr-sum').value) || 0);
  return n > 0 && TreeKit.forSum(n, treeDraft().settings) ? n : 0;
}
const trWhen = t => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// Подсказка под формой: цены, а с суммой — сколько провисит и когда упадёт
function trPrice() {
  const s = treeDraft().settings;
  const el = tr.root.querySelector('#tr-price');
  const raw = tr.root.querySelector('#tr-sum').value;
  const sum = Math.floor(Number(raw) || 0);
  const dur = tr.root.querySelector('#tr-dur');
  dur.disabled = !!raw;
  dur.title = raw ? 'Срок считается по донату. Сотри сумму, чтобы выбрать срок вручную' : '';
  el.classList.remove('is-ok', 'is-bad');
  if (!raw) {
    const rows = TreeKit.priceRows(s);
    el.innerHTML = rows.length ? 'Цены: ' + rows.map(r => `${esc(r.name.toLowerCase())} <b>${r.price.toLocaleString('ru-RU')} ₽</b>`).join(', ') + '. Впиши сумму доната, срок посчитается сам.' : 'Цены не заданы: группа «Цены» в настройках.';
    return;
  }
  const r = TreeKit.forSum(sum, s);
  if (!r) { el.classList.add('is-bad'); el.textContent = `Маловато: час стоит ${s.priceHour} ₽.`; return; }
  el.classList.add('is-ok');
  el.innerHTML = `<b>${sum.toLocaleString('ru-RU')} ₽</b> = ${esc(r.text)}. Упадёт ${esc(trWhen(r.until))}.`;
}

// ===== Плашка с ценами для панели Twitch: canvas 640 в ширину (Twitch показывает панель в 320, на чётких экранах будет резко) =====
function trPanelText(s) {
  if (String(s.panelText || '').trim()) return s.panelText;
  const rows = TreeKit.priceRows(s);
  const how = String(s.panelHow || '').trim();
  return `Повесь свой шарик на ёлку! Твоя аватарка в стеклянном шарике висит на ёлке прямо на стриме.\n\n` +
    rows.map(r => `${r.name}: ${r.price} ₽`).join('\n') +
    `\n\n${how ? how.replace(/[.!]?$/, '. ') : ''}Цены складываются: ${s.priceDay + s.priceHour * 3} ₽ = день и 3 часа. Срок вышел, шарик падает и разбивается.`;
}
function trPanel() {
  const cv = tr.root && tr.root.querySelector('#tr-panel');
  if (!cv) return;
  const s = treeDraft().settings;
  const rows = TreeKit.priceRows(s);
  const W = 320, rowH = 50, gap = 8;
  const how = String(s.panelHow || '').trim();
  const H = 214 + rows.length * (rowH + gap) + (how ? 28 : -4); // без строки «как заказать» карточка кончается сразу под ценами
  cv.width = W * 2; cv.height = H * 2;
  cv.style.aspectRatio = `${W} / ${H}`;
  const c = cv.getContext('2d');
  c.setTransform(2, 0, 0, 2, 0, 0);
  const font = getComputedStyle(document.body).fontFamily;
  const F = (w, px) => `${w} ${px}px ${font}`;
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  // фон
  c.clearRect(0, 0, W, H);
  rr(1, 1, W - 2, H - 2, 16);
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a2138'); bg.addColorStop(1, '#0a0e1a');
  c.fillStyle = bg; c.fill();
  c.save(); c.clip();
  const glow = c.createRadialGradient(W / 2, 70, 10, W / 2, 70, 190);
  glow.addColorStop(0, 'rgba(250,199,117,0.18)'); glow.addColorStop(1, 'rgba(250,199,117,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, 260);
  // гирлянда-нитка поперёк и шарики на ней
  c.strokeStyle = 'rgba(250,199,117,0.55)'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(-10, 14); c.quadraticCurveTo(W / 2, 46, W + 10, 14); c.stroke();
  const threadY = x => { const t = (x + 10) / (W + 20); return (1 - t) * (1 - t) * 14 + 2 * (1 - t) * t * 46 + t * t * 14; };
  const lamp = ['#ff5a5a', '#ffd166', '#6ee7b7', '#7cc4ff', '#f497da'];
  for (let i = 0; i < 13; i++) {
    const x = 8 + i * 25, y = threadY(x) + 3;
    c.fillStyle = lamp[i % lamp.length]; c.shadowColor = lamp[i % lamp.length]; c.shadowBlur = 8;
    c.beginPath(); c.ellipse(x, y + 3, 2.6, 4, 0, 0, Math.PI * 2); c.fill();
  }
  c.shadowBlur = 0;
  const ball = (x, len, r, col, face) => {
    const top = threadY(x), cy = top + len + r;
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, top); c.lineTo(x, cy - r - 5); c.stroke();
    c.fillStyle = '#d9b25a'; rr(x - r * 0.28, cy - r - 6, r * 0.56, 7, 2); c.fill();
    const g = c.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, col); g.addColorStop(1, 'rgba(0,0,0,0.85)');
    c.fillStyle = g; c.beginPath(); c.arc(x, cy, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = col; c.globalAlpha = 0.55; c.beginPath(); c.arc(x, cy, r, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    if (face) { // силуэт аватарки
      c.save(); c.beginPath(); c.arc(x, cy, r * 0.72, 0, Math.PI * 2); c.clip();
      c.fillStyle = 'rgba(10,14,26,0.82)'; c.fill();
      c.fillStyle = col;
      c.beginPath(); c.arc(x, cy - r * 0.16, r * 0.24, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(x, cy + r * 0.52, r * 0.44, r * 0.34, 0, 0, Math.PI * 2); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, cy, r * 0.72, 0, Math.PI * 2); c.stroke();
    }
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(x - r * 0.42, cy - r * 0.45, r * 0.16, r * 0.3, -0.6, 0, Math.PI * 2); c.fill();
  };
  ball(62, 16, 17, '#d8263a');
  ball(258, 22, 17, '#2f7de1');
  ball(112, 44, 12, '#f0b429');
  ball(208, 40, 12, '#1fa06d');
  ball(W / 2, 20, 33, '#8e4bd9', true);
  // заголовок
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#FAC775'; c.font = F(700, 23);
  if ('letterSpacing' in c) c.letterSpacing = '3px';
  c.fillText(String(s.panelTitle || '').toUpperCase(), W / 2 + 1.5, 162, W - 24);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.fillStyle = 'rgba(255,255,255,0.72)'; c.font = F(400, 12.5);
  c.fillText(s.panelSub || '', W / 2, 184, W - 24);
  // цены
  let y = 202;
  rows.forEach(r => {
    rr(16, y, W - 32, rowH, 12);
    c.fillStyle = r.best ? 'rgba(250,199,117,0.13)' : 'rgba(255,255,255,0.045)'; c.fill();
    c.strokeStyle = r.best ? 'rgba(250,199,117,0.7)' : 'rgba(255,255,255,0.1)'; c.lineWidth = 1; c.stroke();
    c.textAlign = 'left';
    c.fillStyle = '#fff'; c.font = F(600, 15);
    c.fillText(r.name, 30, y + (r.note ? 22 : 30));
    if (r.note) { c.fillStyle = r.best ? '#FAC775' : 'rgba(255,255,255,0.5)'; c.font = F(400, 11.5); c.fillText(r.note, 30, y + 38); }
    c.textAlign = 'right';
    c.fillStyle = r.best ? '#FAC775' : '#fff'; c.font = F(700, 22);
    c.fillText(r.price.toLocaleString('ru-RU') + ' ₽', W - 30, y + 33);
    y += rowH + gap;
  });
  // как заказать
  c.textAlign = 'center';
  c.fillStyle = '#fff'; c.font = F(600, 13.5);
  c.fillText(how, W / 2, y + 18, W - 24);
  c.restore();
  rr(1, 1, W - 2, H - 2, 16);
  c.strokeStyle = 'rgba(250,199,117,0.35)'; c.lineWidth = 1.2; c.stroke();
  // поля справа: не трогаем то, что сейчас печатают
  tr.root.querySelectorAll('[data-trp]').forEach(el => {
    if (el === document.activeElement) return;
    el.value = el.dataset.trp === 'panelText' ? trPanelText(s) : s[el.dataset.trp];
  });
  const own = !!String(s.panelText || '').trim();
  tr.root.querySelector('#tr-panel-auto').textContent = own ? 'Текст твой: цены в нём сами не меняются. Кнопка ниже соберёт его заново из цен.' : 'Текст собран из цен и меняется вместе с ними. Поправишь его, и он станет твоим.';
  tr.root.querySelector('#tr-panel-reset').hidden = !own;
}

function trBind(sec) {
  const root = tr.root;
  const setting = el => {
    const k = el.dataset.tr;
    const f = TreeKit.GROUPS.flatMap(g => g.fields).find(x => x.k === k);
    const s = treeDraft().settings;
    s[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.type === 'number' ? Math.max(0, Math.floor(Number(el.value) || 0)) : el.value;
    if (el.type === 'range') el.nextElementSibling.textContent = f.zero && s[k] === 0 ? f.zero : s[k] + ' ' + (f.unit || '');
    if (k === 'size') trStat();
    if (/^(price|season)/.test(k)) { trPrice(); trPanel(); }
    trDirty(); trSend();
    if (TR_POS.includes(k)) trPush(150);
  };
  root.addEventListener('input', e => { if (e.target.dataset.tr && e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') setting(e.target); });
  root.addEventListener('input', e => {
    const k = e.target.dataset.trp;
    if (!k) return;
    treeDraft().settings[k] = e.target.value;
    trDirty(); trPanel();
  });
  root.addEventListener('change', async e => {
    const el = e.target;
    if (el.dataset.tr && (el.type === 'checkbox' || el.tagName === 'SELECT')) return setting(el);
    if (el.hasAttribute('data-tr-until')) {
      if (el.value === '') return;
      const id = el.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      const back = ball && !TreeKit.alive(ball);
      if (back && treeDraft().balls.filter(x => TreeKit.alive(x)).length >= TreeKit.MAX) { el.value = ''; return toast(`На ёлке уже ${TreeKit.MAX} шариков, больше не влезает`, true); }
      el.disabled = true;
      await save(sec, (back ? 'снова висит ' : 'срок шарика ') + (ball ? ball.nick : ''), data => {
        const it = byId(data, id);
        it.until = trUntil(el.value);
        if (back) it.slot = ''; // место могли занять — возьмёт свободное
        trFreeze(data);
      });
      el.disabled = false;
      return;
    }
    if (el.hasAttribute('data-tr-recolor')) {
      const id = el.closest('.tr-ball').dataset.id;
      el.disabled = true;
      await save(sec, 'цвет шарика', data => { byId(data, id).color = el.value; });
      el.disabled = false;
    }
  });
  ['#tr-nick', '#tr-sum'].forEach(q => root.querySelector(q).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); root.querySelector('#tr-hang').click(); } }));
  root.querySelector('#tr-sum').addEventListener('input', () => {
    if (root.querySelector('#tr-sum').value) root.querySelector('#tr-reason').value = 'donate';
    trPrice();
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.trColor != null) { tr.color = b.dataset.trColor; trColors(); }
    else if (b.dataset.trChip) {
      const s = treeDraft().settings;
      s[b.dataset.trChip] = b.dataset.v;
      if (b.dataset.trChip === 'anchor') s.x = { left: 0, center: 50, right: 100 }[b.dataset.v]; // к самому краю, дальше можно подвинуть
      trForm(); trDirty(); trSend(); trPush();
    }
    else if (b.dataset.trDemo != null) {
      tr.demo = Number(b.dataset.trDemo);
      root.querySelectorAll('[data-tr-demo]').forEach(x => x.classList.toggle('is-active', x === b));
      trSendNow();
    } else if (b.dataset.trBg) {
      tr.bg = b.dataset.trBg;
      root.querySelectorAll('[data-tr-bg]').forEach(x => x.classList.toggle('is-active', x === b));
      tr.frame.src = 'tree.html?embed&bg=' + tr.bg;
    } else if (b.id === 'tr-test') {
      const v = items('viewers').filter(x => x.avatar_url);
      const pick = v[Math.floor(Math.random() * v.length)];
      tr.frame.contentWindow.postMessage({ type: 'tree:test', nick: pick ? pick.nick : '', avatar: pick ? pick.avatar_url : '', reason: $('tr-reason').value }, location.origin);
    } else if (b.id === 'tr-panel-dl') {
      trPanel();
      root.querySelector('#tr-panel').toBlob(blob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'plashka-shariki.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }, 'image/png');
    } else if (b.id === 'tr-panel-reset') {
      treeDraft().settings.panelText = '';
      trDirty(); trPanel();
    } else if (b.id === 'tr-panel-copy') {
      const t = root.querySelector('#tr-panel-text');
      try { await navigator.clipboard.writeText(t.value); } catch (err) { t.select(); document.execCommand('copy'); }
      toast('Текст скопирован');
    } else if (b.id === 'tr-copy') {
      const url = root.querySelector('#tr-url');
      try { await navigator.clipboard.writeText(url.value); } catch (err) { url.select(); document.execCommand('copy'); }
      b.innerHTML = icon('check') + 'Скопировано';
    } else if (b.id === 'tr-hang') {
      const nick = root.querySelector('#tr-nick').value.trim().replace(/^@/, '');
      if (!nick) { root.querySelector('#tr-nick').focus(); return toast('Впиши ник', true); }
      if (root.querySelector('#tr-sum').value && !trSum()) { root.querySelector('#tr-sum').focus(); return toast(`Маловато: час стоит ${treeDraft().settings.priceHour} ₽`, true); }
      if (treeDraft().balls.filter(x => TreeKit.alive(x)).length >= TreeKit.MAX) return toast(`На ёлке уже ${TreeKit.MAX} шариков, больше не влезает`, true);
      b.disabled = true;
      const known = items('viewers').find(x => low(x.nick) === low(nick));
      const name = known ? known.nick : nick;
      const avatar = await trAvatar(name);
      const sum = trSum();
      let until;
      if (sum) until = TreeKit.forSum(sum, treeDraft().settings).until;
      else {
        const dur = root.querySelector('#tr-dur').value;
        localStorage.setItem('hof-tree-dur', dur);
        until = trUntil(dur);
      }
      const row = { id: newId(), kind: 'ball', nick: name, avatar, reason: root.querySelector('#tr-reason').value, color: tr.color, date: todayStr(), note: '', until, slot: '', sum: sum || '' };
      const ok = await save(sec, 'шарик ' + name, data => { trFreeze(data); data.items.push(row); trFreeze(data); }, b);
      if (ok) {
        root.querySelector('#tr-nick').value = '';
        root.querySelector('#tr-sum').value = '';
        trPrice();
        if (!avatar) toast(`Шарик висит. Аватарку ${name} не нашёл: будут буквы ника.`);
      }
    } else if (b.hasAttribute('data-tr-del')) {
      const id = b.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      if (!ball) return;
      const fallen = !TreeKit.alive(ball);
      if (!confirm(fallen ? `Убрать ${ball.nick} из списка упавших?` : `Снять шарик ${ball.nick}? На стриме он упадёт и разобьётся.`)) return;
      await save(sec, (fallen ? 'убран упавший шарик ' : 'снят шарик ') + ball.nick, data => { trFreeze(data); data.items = data.items.filter(x => x.id !== id); }, b);
    } else if (b.hasAttribute('data-tr-ava')) {
      const id = b.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      b.disabled = true;
      const avatar = await trAvatar(ball.nick);
      b.disabled = false;
      if (!avatar) return toast('Аватарку не нашёл. Проверь ник или впиши ссылку во вкладке «Зрители».', true);
      if (avatar === ball.avatar) return toast('Аватарка та же');
      await save(sec, 'аватарка ' + ball.nick, data => { byId(data, id).avatar = avatar; }, b);
    } else if (b.id === 'tr-save') {
      if (!tr.dirty) return toast('Ничего не поменялось');
      const s = Object.assign({}, treeDraft().settings);
      const ok = await save(sec, 'настройки', data => {
        const row = Object.assign({ id: 'settings', kind: 'settings' }, s);
        const i = data.items.findIndex(x => x.kind === 'settings');
        if (i >= 0) data.items[i] = row; else data.items.unshift(row);
      }, b);
      if (ok) { tr.dirty = false; tr.draft = null; root.querySelector('.ck-dirty').hidden = true; }
    }
  });
}

// ===================== предложка: идеи зрителей =====================
// Идеи лежат не в репозитории (он публичный), а в Google стримера: приёмник server/suggest/Code.gs, установка — docs/SUGGEST.md.
// В data/config.json только адрес приёмника и открытый ключ капчи. Ключ стримера (ADMIN_KEY) — в этом браузере, как и токен GitHub.
const SG_KEY = 'hof-suggest-key';
const SG_FILTERS = [['fresh', 'Новые'], ['pub', 'На сайте'], ['all', 'Все']];
const sg = { filter: 'fresh', items: null, counts: null, total: 0, error: '', turn: 0, setupOpen: null };
const sgKey = () => { try { return localStorage.getItem(SG_KEY) || ''; } catch (e) { return ''; } };
const sgCall = (a, body) => Suggest.post(Suggest.setup(config()).api, Object.assign({ a, key: sgKey() }, body));

async function sgLoad(more) {
  const turn = ++sg.turn;
  if (!more) sg.items = null;
  sg.error = '';
  sgList();
  try {
    const r = await sgCall('admin.list', { filter: sg.filter, from: more ? sg.items.length : 0 });
    if (turn !== sg.turn) return;
    const had = new Set(more ? sg.items.map(x => x.id) : []);   // пока листали, пришла новая — не показываем одну дважды
    sg.items = (more ? sg.items : []).concat(r.items.filter(x => !had.has(x.id)));
    sg.counts = r.counts; sg.total = r.total; sg.max = r.max;
  } catch (err) { if (turn !== sg.turn) return; console.error(err); sg.error = err.message; }
  sgList();
}
function sgList() {
  const root = $('sg-list');
  if (!root) return;
  const c = sg.counts || {};
  const cards = (sg.items || []).map(it => `<article class="idea" data-id="${esc(it.id)}">
    <div class="idea__head"><span class="idea__nick">${esc(it.nick)}</span><span class="idea__date">${it.pub ? '<span class="tag tag--done">На сайте</span> ' : ''}${esc(Suggest.when(it.at))}</span></div>
    <p class="idea__text">${esc(it.text)}</p>${Suggest.thumbsHTML(it)}
    <div class="row"><button type="button" class="btn btn--sm${it.pub ? ' btn--ghost' : ''}" data-sg-pub="${it.pub ? '' : '1'}">${it.pub ? 'Убрать с сайта' : icon('check') + 'Показать на сайте'}</button>
      <button type="button" class="btn btn--sm btn--danger" data-sg-del>${icon('x')}Удалить</button></div></article>`).join('');
  root.innerHTML = `<div class="list-tools"><div class="chips">${SG_FILTERS.map(([id, label]) =>
      `<button type="button" class="chip${sg.filter === id ? ' is-active' : ''}" data-sg-filter="${id}">${label}${c[id] != null ? ` <span class="count">${c[id]}</span>` : ''}</button>`).join('')}</div>
      <button type="button" class="btn btn--sm" data-sg-reload>${icon('refresh')}Обновить</button></div>
    ${c.all >= sg.max ? '<p class="panel__note" style="color:var(--red);margin-bottom:12px">Предложка забита, новые идеи не принимаются. Удали лишнее.</p>' : ''}
    ${sg.error ? `<p class="empty-state" style="color:var(--red)">${esc(sg.error)}</p>`
      : !sg.items ? '<p class="empty-state">Загружаю идеи...</p>'
      : cards ? `<div class="ideas">${cards}</div>` : `<p class="empty-state">${sg.filter === 'fresh' ? 'Новых идей нет' : 'Тут пусто'}</p>`}
    ${sg.items && !sg.error && sg.items.length < sg.total ? '<div class="row" style="justify-content:center;margin-top:14px"><button type="button" class="btn" data-sg-more>Показать еще</button></div>' : ''}`;
}
function suggestPanel(sec, box) {
  $('panel-title').innerHTML = icon('bulb') + 'Предложка';
  const c = config(), conf = Suggest.setup(c), ready = !!(conf.api && conf.sitekey && sgKey());
  const root = document.createElement('div');
  box.replaceChildren(root);
  root.innerHTML = `
    ${ready ? '<div id="sg-list"></div>' : conf.api && conf.sitekey ? '<p class="panel__note" style="margin-bottom:14px">На этом устройстве нет твоего ключа. Впиши его в поле ADMIN_KEY ниже, он лежит в свойствах Google-скрипта.</p>' : '<p class="panel__note" style="margin-bottom:14px">Приём идей ещё не подключён. Нужны три вещи ниже, где их взять, по шагам написано в <a href="https://github.com/' + esc(siteGit.repo) + '/blob/main/docs/SUGGEST.md" target="_blank" rel="noopener">инструкции</a>.</p>'}
    <details class="sg-setup"${sg.setupOpen === null ? (ready ? '' : ' open') : sg.setupOpen ? ' open' : ''}><summary>Подключение</summary>
      <div class="quick">
        <label class="field" style="flex-basis:100%"><span>Адрес приёмника</span><input class="inp" id="sg-api" spellcheck="false" autocomplete="off" value="${esc(c.suggest_api || '')}" placeholder="https://script.google.com/macros/s/.../exec"></label>
        <label class="field"><span>Ключ сайта из капчи (открытый)</span><input class="inp" id="sg-sitekey" spellcheck="false" autocomplete="off" value="${esc(c.suggest_sitekey || '')}"></label>
        <label class="field"><span>Твой ключ (ADMIN_KEY)</span><input class="inp" id="sg-key" type="password" autocomplete="off" value="${esc(sgKey())}"></label>
        <button type="button" class="btn" id="sg-gen">${icon('sparkles')}Придумать ключ</button>
        <button type="button" class="btn btn--solid" id="sg-save">${icon('check')}Сохранить</button>
        <button type="button" class="btn" id="sg-check">${icon('zap')}Проверить</button>
      </div>
      <p class="hint-inline" style="margin-top:10px">Адрес и ключ сайта сохраняются на сайт, они не секретные. Твой ключ остаётся только в этом браузере. Секретный ключ капчи сюда не вставляй, ему место в свойствах скрипта.</p>
      <p class="panel__note" id="sg-result" role="status" style="margin-top:8px"></p>
    </details>`;
  const result = (text, bad) => { const el = $('sg-result'); if (el) { el.textContent = text; el.style.color = bad ? 'var(--red)' : 'var(--green)'; } };
  const saveKey = () => { try { const v = $('sg-key').value.trim(); if (v) localStorage.setItem(SG_KEY, v); else localStorage.removeItem(SG_KEY); } catch (e) { /* без хранилища */ } };

  root.querySelector('details').addEventListener('toggle', e => { sg.setupOpen = e.target.open; });
  $('sg-gen').addEventListener('click', async () => {
    const inp = $('sg-key');
    if (inp.value && !confirm('Ключ уже есть. Придумать новый? Его надо будет заново вписать и в свойства скрипта.')) return;
    inp.value = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('');
    inp.type = 'text';
    saveKey();
    let ok = false;
    try { await navigator.clipboard.writeText(inp.value); ok = true; } catch (e) { inp.select(); }
    result((ok ? 'Ключ скопирован' : 'Скопируй ключ из поля') + '. Вставь его в свойства скрипта как ADMIN_KEY.');
  });
  $('sg-save').addEventListener('click', async e => {
    const btn = e.currentTarget;
    const vals = { suggest_api: $('sg-api').value.trim(), suggest_sitekey: $('sg-sitekey').value.trim() };
    if (vals.suggest_api && !Suggest.goodApi(vals.suggest_api)) return result('Адрес должен начинаться с https://script.google.com/macros/s/ и заканчиваться на /exec', true);
    if (vals.suggest_sitekey && !/^[\w-]{30,60}$/.test(vals.suggest_sitekey)) return result('Ключ сайта из капчи выглядит странно, проверь его', true);
    saveKey();
    const now = config();
    const changed = Object.keys(vals).filter(k => (now[k] || '') !== vals[k]);
    sg.items = null; sg.counts = null; sg.setupOpen = null;
    if (changed.length) {
      const ok = await save({ ...sec, id: 'config' }, 'подключение', data => {
        changed.forEach(k => { const row = data.items.find(r => r.key === k); if (row) row.value = vals[k]; else data.items.push({ key: k, value: vals[k] }); });
      }, btn);
      if (!ok) return;
    } else toast('Сохранено в этом браузере');
    if (current.id === sec.id) render();
  });
  $('sg-check').addEventListener('click', async e => {
    const btn = e.currentTarget, api = $('sg-api').value.trim();
    if (!Suggest.goodApi(api)) return result('Сначала впиши адрес приёмника. Он начинается с https://script.google.com/macros/s/ и заканчивается на /exec', true);
    btn.disabled = true;
    result('Проверяю...');
    try {
      const r = await Suggest.post(api, { a: 'ping', key: $('sg-key').value.trim(), sitekey: $('sg-sitekey').value.trim() });
      if (r.problems.length) result('Почти. Осталось: ' + r.problems.join('; '), true);
      else result('Приёмник на связи. Осталось включить «Предложку» во вкладке «Разделы» и отправить пробную идею со страницы: только так проверится капча.');
    } catch (err) { result(err.message, true); }
    btn.disabled = false;
  });

  if (!ready) return;
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const card = b.closest('.idea'), it = card && sg.items && sg.items.find(x => x.id === card.dataset.id);
    if (b.dataset.sgFilter) { sg.filter = b.dataset.sgFilter; sgLoad(); }
    else if (b.hasAttribute('data-sg-reload')) sgLoad();
    else if (b.hasAttribute('data-sg-more')) { b.disabled = true; sgLoad(true); }
    else if (!it) return;
    else if (b.dataset.pic != null) Suggest.openPicture(b.querySelector('img').src, () => sgCall('admin.image', { id: it.id, n: b.dataset.pic }));
    else if (b.dataset.sgPub != null || b.hasAttribute('data-sg-del')) {
      const del = b.hasAttribute('data-sg-del'), on = b.dataset.sgPub === '1';
      if (del && !confirm(`Удалить идею от ${it.nick} насовсем? Картинки тоже удалятся, вернуть не выйдет.`)) return;
      card.querySelectorAll('.row .btn').forEach(x => { x.disabled = true; });
      try {
        const r = await sgCall(del ? 'admin.delete' : 'admin.publish', del ? { id: it.id } : { id: it.id, on });
        toast(del ? (r.left ? 'Идея удалена, но картинки остались в папке «Предложка» на Диске. Удали их там.' : 'Удалено') : on ? 'Идея уже на сайте' : 'Убрано с сайта', del && r.left);
        await sgLoad();
      } catch (err) {
        toast(err.message, true);
        card.querySelectorAll('.row .btn').forEach(x => { x.disabled = false; });
      }
    }
  });
  if (sg.items) sgList(); else sgLoad();
}
const suggestSection = { id: 'suggest', data: 'config', label: 'Предложка', icon: 'bulb', group: 'Зрители', path: 'data/config.json', page: 'suggest.html', form: true, panel: suggestPanel };

// ===================== список разделов =====================
// ===================== рулетки =====================
// Правят тот же data/config.json, что и «Настройки», — одна копия на оба.
const wheelsSection = {
  id: 'wheels', data: 'config', label: 'Рулетки', icon: 'wheel', group: 'Сайт', path: 'data/config.json', form: true,
  panel(sec, box) {
    $('panel-title').innerHTML = icon('wheel') + 'Настройки рулеток';
    const c = config();
    box.innerHTML = wheelSettingsHTML(c);
    wheelSettingsBind(sec, box, c);
  },
};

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
  ticketsSection, viewersSection, winnersSection, suggestSection,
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
window.addEventListener('hashchange', () => open(location.hash.slice(1)));

async function open(id) {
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
    await open(location.hash.slice(1));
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
})();
