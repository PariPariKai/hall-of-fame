// Вкладка «Ёлка» (tree.html).
'use strict';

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
