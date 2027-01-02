// Вкладка «Чат» (chat.html).
'use strict';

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
