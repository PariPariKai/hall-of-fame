// Вкладки «Фильмы», «Аниме», «Сериалы», «Игры».
'use strict';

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
