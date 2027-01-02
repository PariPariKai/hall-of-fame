// Вкладка «Предложка»: идеи зрителей и отзывы о программах.
'use strict';

// ===================== предложка: идеи зрителей =====================
// Сюда же приходят отзывы о программах со страницы экспериментов: у них метка с программой и версией, на сайт они не выкладываются.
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
const SG_KINDS = { bug: ['Баг', 'tag--dropped'], idea: ['Идея', 'tag--show'], opinion: ['Мнение', 'tag--done'] };
function sgFeedback(f) {
  const [label, cls] = SG_KINDS[f.kind] || [f.kind, ''];
  return `<div class="idea__about"><span class="tag ${cls}">${esc(label)}</span><b>${esc(f.app)}</b><span>${f.version ? 'версия ' + esc(f.version) : 'версию не помнит'}${f.lang === 'en' ? ' · с английской страницы' : ''}</span></div>`;
}
function sgList() {
  const root = $('sg-list');
  if (!root) return;
  const c = sg.counts || {};
  const cards = (sg.items || []).map(it => { const fb = Suggest.parseFeedback(it.text); return `<article class="idea" data-id="${esc(it.id)}">
    <div class="idea__head"><span class="idea__nick">${esc(it.nick)}</span><span class="idea__date">${it.pub ? '<span class="tag tag--done">На сайте</span> ' : ''}${esc(Suggest.when(it.at))}</span></div>
    ${fb ? sgFeedback(fb) : ''}<p class="idea__text">${esc(fb ? fb.text : it.text)}</p>${Suggest.thumbsHTML(it)}
    <div class="row">${fb && !it.pub ? '' : `<button type="button" class="btn btn--sm${it.pub ? ' btn--ghost' : ''}" data-sg-pub="${it.pub ? '' : '1'}">${it.pub ? 'Убрать с сайта' : icon('check') + 'Показать на сайте'}</button>`}
      <button type="button" class="btn btn--sm btn--danger" data-sg-del>${icon('x')}Удалить</button></div></article>`; }).join('');
  root.innerHTML = `<div class="list-tools"><div class="chips">${SG_FILTERS.map(([id, label]) =>
      `<button type="button" class="chip${sg.filter === id ? ' is-active' : ''}" data-sg-filter="${id}">${label}${c[id] != null ? ` <span class="count">${c[id]}</span>` : ''}</button>`).join('')}</div>
      <button type="button" class="btn btn--sm" data-sg-reload>${icon('refresh')}Обновить</button></div>
    ${c.all >= sg.max ? '<p class="panel__note" style="color:var(--red);margin-bottom:12px">Предложка забита, новые идеи не принимаются. Удали лишнее.</p>' : ''}
    ${sg.error ? `<p class="empty-state" style="color:var(--red)">${esc(sg.error)}</p>`
      : !sg.items ? '<p class="empty-state">Загружаю...</p>'
      : cards ? `<div class="ideas">${cards}</div>` : `<p class="empty-state">${sg.filter === 'fresh' ? 'Ничего нового' : 'Тут пусто'}</p>`}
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
      if (del && !confirm(`Удалить сообщение от ${it.nick} насовсем? Картинки тоже удалятся, вернуть не выйдет.`)) return;
      card.querySelectorAll('.row .btn').forEach(x => { x.disabled = true; });
      try {
        const r = await sgCall(del ? 'admin.delete' : 'admin.publish', del ? { id: it.id } : { id: it.id, on });
        toast(del ? (r.left ? 'Удалено, но картинки остались в папке «Предложка» на Диске. Удали их там.' : 'Удалено') : on ? 'Идея уже на сайте' : 'Убрано с сайта', del && r.left);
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
