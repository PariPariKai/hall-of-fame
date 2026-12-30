// Код страницы goals.html (раздел goals). Подключается из goals.html после goals-sheet.js.
// Зритель пишет цели по категориям; черновик живёт только в его браузере (localStorage KEY).
// Лист A4 рисует и упаковывает в PDF goals-sheet.js (GoalsSheet.pages / GoalsSheet.pdf).
(function () {
  'use strict';
  const YEAR = siteModules.newYear();
  const KEY = 'hof-goals-' + YEAR;
  const ROWS = 3;            // сколько пустых строк в новой категории
  const MAX_TEXT = 300, MAX_GOALS = 40, MAX_OWN = 12;

  // Категории: id, название, иконка, цвет ёлочного шара (на странице и на листе), пример в первой строке. id хранится в черновике — не менять.
  const CATS = [
    ['health', 'Здоровье', 'heart', '#e0393e', 'Спать больше 5 часов'],
    ['money', 'Финансы', 'coins', '#cf8500', 'Накопить на отпуск'],
    ['work', 'Работа', 'briefcase', '#2f7de0', 'Выбить повышение'],
    ['study', 'Учёба', 'book', '#2ea65a', 'Дочитать хоть одну книгу'],
    ['family', 'Семья и друзья', 'users', '#e0559c', 'Чаще звонить маме'],
    ['hobby', 'Хобби', 'palette', '#8a55dc', 'Достать гитару из шкафа'],
    ['travel', 'Путешествия', 'plane', '#14a3b8', 'Увидеть океан'],
    ['home', 'Дом', 'home', '#e2702a', 'Доделать ремонт'],
  ].map(([id, title, icon, color, sample]) => ({ id, title, icon, color, sample }));
  const OWN_COLOR = '#c9372c';

  const $ = id => document.getElementById(id);
  const cut = s => { const a = Array.from(s); return a.length > MAX_TEXT ? a.slice(0, MAX_TEXT).join('') : s; };

  // ---------- строки целей ----------
  function goalRow(text, sample, catTitle) {
    const li = document.createElement('li');
    li.innerHTML = `<label class="gl-goal"><span class="gl-goal__box" aria-hidden="true"></span>` +
      `<span class="gl-goal__text"><textarea rows="1" enterkeyhint="next"></textarea></span></label>`;
    const ta = li.querySelector('textarea');
    ta.setAttribute('aria-label', 'Цель: ' + catTitle);
    if (sample) ta.placeholder = sample;
    setText(ta, text || '');
    return li;
  }
  function setText(ta, text) {
    if (ta.value !== text) ta.value = text;
    ta.parentNode.dataset.text = text;
    ta.closest('.gl-goal').classList.toggle('is-full', !!text.trim());
  }
  const areas = list => [...list.querySelectorAll('textarea')];

  function addRow(list, after, text) {
    if (list.children.length >= MAX_GOALS) return null;
    const li = goalRow(text, '', list.dataset.title);
    if (after) after.after(li); else list.append(li);
    return li.querySelector('textarea');
  }

  // Enter и вставка списка приходят сюда одинаково: в поле появился перенос строки. Каждая строка становится отдельным пунктом.
  function onText(ta, pasted) {
    if (!/[\r\n]/.test(ta.value)) { setText(ta, cut(ta.value)); return; }
    let parts = ta.value.split(/\r\n|\r|\n/);
    const isEnter = !pasted && parts.length === 2;
    if (!isEnter) parts = parts.filter(s => s.trim());
    if (parts.length > 1 && !isEnter) parts = parts.map(s => s.replace(/^\s*(?:[-*•–—☐□]|\d{1,2}[.)])\s+/, ''));   // маркеры списка не нужны, есть квадратики
    setText(ta, cut(parts[0] || ''));
    const list = ta.closest('.gl-goals');
    let li = ta.closest('li'), last = ta;
    parts.slice(1).forEach(text => {
      const next = li.nextElementSibling;
      const free = next && next.querySelector('textarea');
      if (free && !free.value) setText(free, cut(text));   // следующая строка пустая — занимаем её
      else if (!addRow(list, li, cut(text))) return;
      li = li.nextElementSibling;
      last = li.querySelector('textarea');
    });
    last.focus();
    const caret = isEnter ? 0 : last.value.length;
    last.setSelectionRange(caret, caret);
  }

  // ---------- категории ----------
  function catCard(cat, goals) {
    const own = !cat.id;
    const el = document.createElement('section');
    el.className = 'gl-cat snowcap';
    if (!own) el.dataset.id = cat.id;
    el.innerHTML = `<div class="gl-cat__head"><span class="gl-ball" style="--c:${own ? OWN_COLOR : cat.color}">${icon(own ? 'star' : cat.icon)}</span>` + (own
      ? `<input class="gl-cat__title" maxlength="40" placeholder="Название категории" aria-label="Название категории"><button type="button" class="gl-cat__x" aria-label="Убрать категорию" title="Убрать категорию">${icon('x')}</button>`
      : `<h2 class="gl-cat__title">${esc(cat.title)}</h2>`) +
      `</div><ul class="gl-goals"></ul><button type="button" class="gl-add">${icon('plus')}Ещё пункт</button>`;
    if (own) el.querySelector('input').value = cat.title || '';
    const list = el.querySelector('.gl-goals');
    list.dataset.title = cat.title || 'своя категория';
    const rows = goals.slice(0, MAX_GOALS);
    while (rows.length < ROWS) rows.push('');
    rows.forEach((g, i) => list.append(goalRow(g, i ? '' : cat.sample, list.dataset.title)));
    GoalsDecor.card(el, cat.id);
    return el;
  }
  const more = $('gl-more');
  const updateMore = () => { more.hidden = document.querySelectorAll('.gl-cat:not([data-id])').length >= MAX_OWN; };

  // ---------- черновик ----------
  function collect() {
    return {
      nick: $('gl-nick').value.trim(),
      cats: [...document.querySelectorAll('.gl-cat')].map(el => {
        const known = CATS.find(c => c.id === el.dataset.id);
        return {
          id: known ? known.id : '', icon: known ? known.icon : 'star', color: known ? known.color : OWN_COLOR,
          title: known ? known.title : el.querySelector('input').value.trim(),
          goals: areas(el).map(t => t.value.trim()).filter(Boolean),
        };
      }),
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(collect())); } catch (e) { /* без хранилища — просто не запомним */ }
  }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.cats)) return d;
    } catch (e) { /* нет черновика */ }
    return { nick: '', cats: [] };
  }
  function draw(d) {
    const goalsOf = c => (c && Array.isArray(c.goals) ? c.goals.map(String) : []);
    $('gl-nick').value = d.nick || '';
    $('gl-cats').replaceChildren(
      ...CATS.map(c => catCard(c, goalsOf(d.cats.find(x => x.id === c.id)))),
      ...d.cats.filter(c => !c.id).slice(0, MAX_OWN).map(c => catCard({ title: c.title }, goalsOf(c))),
      more);   // кнопка «Своя категория» — последняя клетка сетки
    updateMore();
  }

  // ---------- события ----------
  const form = $('gl-form'), box = $('gl-cats');
  form.addEventListener('input', e => {
    if (e.target.matches('textarea')) onText(e.target, /^insertFrom/.test(e.inputType || ''));
    save();
  });
  // Backspace в пустой строке убирает её и возвращает в предыдущую
  box.addEventListener('keydown', e => {
    if (e.key !== 'Backspace' || !e.target.matches('textarea') || e.target.value) return;
    const li = e.target.closest('li'), prev = li.previousElementSibling;
    if (!prev) return;
    e.preventDefault();
    const ta = prev.querySelector('textarea');
    if (li.parentNode.children.length > ROWS) li.remove();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  box.addEventListener('click', e => {
    const card = e.target.closest('.gl-cat');
    if (e.target.closest('.gl-add')) {
      const list = card.querySelector('.gl-goals');
      const free = areas(list).find(t => !t.value);
      const ta = free || addRow(list);
      if (ta) ta.focus(); else say('В одной категории максимум ' + MAX_GOALS + ' пунктов', true);
    } else if (e.target.closest('.gl-cat__x')) {
      if (areas(card).some(t => t.value.trim()) && !confirm('Убрать категорию вместе с целями?')) return;
      card.remove();
      updateMore();
      save();
    }
  });
  more.addEventListener('click', () => {
    const card = catCard({ title: '' }, []);
    more.before(card);
    updateMore();
    card.querySelector('input').focus();
  });
  $('gl-wipe').addEventListener('click', () => {
    if (!confirm('Стереть ник и все цели?')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* нечего стирать */ }
    dropLink();
    $('gl-sheets').replaceChildren();
    draw({ nick: '', cats: [] });
    say('');
  });

  // ---------- PDF и печать ----------
  let link = '';   // ссылка на последний PDF
  const dropLink = () => { if (link) URL.revokeObjectURL(link); link = ''; };
  function say(html, err) {
    $('gl-status').classList.toggle('is-err', !!err);
    $('gl-status').innerHTML = html;
  }
  async function make(done) {
    const d = collect();
    d.cats = d.cats.filter(c => c.goals.length);
    if (!d.cats.length) {
      say('Сначала впиши хотя бы одну цель', true);
      const first = box.querySelector('textarea');
      first.focus();
      return;
    }
    const btns = [$('gl-pdf'), $('gl-print')];
    btns.forEach(b => { b.disabled = true; });
    say('Рисую...');
    try {
      await new Promise(r => setTimeout(r, 30));   // дать кнопкам и надписи перерисоваться
      await done(await GoalsSheet.pages(Object.assign(d, { year: YEAR, link: 'twitch.tv/' + siteProfile.channel })), d);
    } catch (e) {
      console.error(e);
      say('Не получилось собрать лист. Попробуй ещё раз или открой страницу в другом браузере', true);
    }
    btns.forEach(b => { b.disabled = false; });
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    make(async (pages, d) => {
      const name = ('Цели ' + YEAR + (d.nick ? ' - ' + d.nick : '')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') + '.pdf';
      dropLink();
      link = URL.createObjectURL(await GoalsSheet.pdf(pages, 'Цели ' + YEAR));
      const a = document.createElement('a');
      a.href = link; a.download = name;
      document.body.append(a); a.click(); a.remove();
      GoalsSalute.party();
      say(`Готово, PDF скачан. С наступающим! Не нашёл файл? <a href="${link}" target="_blank" rel="noopener">Открой его тут</a>`);
    });
  });
  $('gl-print').addEventListener('click', () => make(async pages => {
    const imgs = pages.map(p => { const i = new Image(); i.src = URL.createObjectURL(p.blob); i.alt = ''; return i; });
    await Promise.all(imgs.map(i => i.decode()));
    $('gl-sheets').querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
    $('gl-sheets').replaceChildren(...imgs);
    say('');
    window.print();
  }));

  // Номер года: огромные цифры на фоне и вкладка браузера (в тексте его подставляет site.js, data-new-year)
  document.querySelectorAll('.gl-year span').forEach((el, i) => { el.textContent = String(YEAR).slice(i * 2, i * 2 + 2); });
  if (siteModules.pageOn('goals.html')) document.title = 'Цели ' + YEAR + ' - Hall of Fame';

  // До какого числа открыт раздел (until в data/modules.json): предупреждаем, чтобы успели забрать лист
  function until() {
    const day = String((siteModules.list().find(m => m.id === 'goals') || {}).until || '').slice(-5), el = $('gl-until');
    el.hidden = !day;
    if (day) el.textContent = 'Страничка открыта по ' + new Date(2000, day.slice(0, 2) - 1, +day.slice(3)).toLocaleDateString('ru', { day: 'numeric', month: 'long' }) + '. Успей забрать свой лист.';
  }
  until();
  siteModules.onChange(until);

  draw(load());
})();
