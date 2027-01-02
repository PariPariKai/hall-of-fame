// Вкладки «Рулетки», «Разделы», «Настройки», «Расписание».
'use strict';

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
    ['streamer_timezone', 'Часовой пояс (время на сайте)', 'select', TIMEZONES], ['streamer_donate_url', 'Ссылка на донат', 'url'], ['streamer_donate_url_en', 'Донат для английской страницы (пусто - та же ссылка)', 'url'], ['streamer_steam_id', 'SteamID64 (часы в играх)'], ['streamer_intro', 'Приветствие на главной', 'textarea']]],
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
