// Вкладка «Клики»: сколько раз нажимали кнопки проектов на странице экспериментов.
// Считает modules/experiments/clicks.js, копит приёмник «Предложки» (server/suggest/Code.gs, лист «Клики»). Ключ стримера общий с «Предложкой».
'use strict';

const CL_COLS = [['today', 'Сегодня'], ['week', '7 дней'], ['month', '30 дней'], ['all', 'Всего'], ['en', 'Из них EN']];
const CL_NAMES = { inside: 'Что внутри', how: 'Как это сделано', feedback: 'Отзыв' };
const CL_TYPES = { play: 'Играть', download: 'Скачать', video: 'Видео', source: 'Исходники', page: 'Открыть' };
const clicks = { data: null, apps: null, error: '', turn: 0 };

async function clicksLoad() {
  const turn = ++clicks.turn;
  clicks.data = null; clicks.error = '';
  clicksDraw();
  try {
    const [r, x] = await Promise.all([sgCall('admin.clicks'), hof.json('data/experiments.json', { fresh: true })]);
    if (turn !== clicks.turn) return;
    clicks.data = r; clicks.apps = (x.experiments || []).filter(a => a && a.id);
  } catch (err) {
    if (turn !== clicks.turn) return;
    console.error(err);
    // Старый приёмник такого запроса не знает
    clicks.error = err.code === 'bad' ? 'Приёмник ещё старый и клики не считает. Вставь в него новый Code.gs и разверни новую версию.' : err.message;
  }
  clicksDraw();
}

// Кнопки проекта по порядку, как на карточке. В конце те, которых на карточке уже нет, но клики по ним были.
function clicksRows(app, hits) {
  const named = new Map();
  if ((app.features || []).length) named.set('inside', CL_NAMES.inside);
  if ((app.story || []).length) named.set('how', app.storyLabel || CL_NAMES.how);
  (app.links || []).filter(l => l && CL_TYPES[l.type]).forEach(l => named.set(l.type + (l.host ? '-' + l.host : ''), (l.label || CL_TYPES[l.type]) + (l.url ? '' : ' (скоро)')));
  if ((app.links || []).some(l => l && l.url)) named.set('feedback', CL_NAMES.feedback);
  hits.forEach(h => { if (!named.has(h.btn)) named.set(h.btn, CL_NAMES[h.btn] || h.btn + ' (убрана)'); });
  return [...named].map(([btn, label]) => ({ btn, label, hit: hits.find(h => h.btn === btn) || {} }));
}
const clicksCells = hit => CL_COLS.map(([k]) => `<td${hit[k] ? '' : ' class="is-zero"'}>${hit[k] || 0}</td>`).join('');

function clicksDraw() {
  const root = $('clicks');
  if (!root) return;
  const top = `<div class="list-tools"><p class="panel__note" id="clicks-note"></p><button type="button" class="btn btn--sm" data-clicks-reload>${icon('refresh')}Обновить</button></div>`;
  if (clicks.error || !clicks.data) {
    root.innerHTML = top + `<p class="empty-state"${clicks.error ? ' style="color:var(--red)"' : ''}>${clicks.error ? esc(clicks.error) : 'Загружаю...'}</p>`;
    return;
  }
  const all = clicks.data.items, known = new Set(clicks.apps.map(a => a.id));
  const gone = [...new Set(all.map(h => h.app))].filter(id => !known.has(id)).map(id => ({ id, title: id + ' (убран)' }));
  root.innerHTML = top + `<div class="clicks"><table><thead><tr><th scope="col">Кнопка</th>${CL_COLS.map(c => `<th scope="col">${c[1]}</th>`).join('')}</tr></thead>`
    + clicks.apps.concat(gone).map(a => `<tbody><tr><th scope="rowgroup" colspan="${CL_COLS.length + 1}">${esc(a.title)}</th></tr>${clicksRows(a, all.filter(h => h.app === a.id))
      .map(r => `<tr><td>${esc(r.label)}</td>${clicksCells(r.hit)}</tr>`).join('')}</tbody>`).join('') + '</table></div>';
  const d = /^(\d{4})(\d\d)(\d\d)$/.exec(clicks.data.since || '');
  $('clicks-note').textContent = d ? `Считаю с ${d[3]}.${d[2]}.${d[1]}. Твои клики из этого браузера не в счёт.` : 'Кликов ещё не было. Твои из этого браузера не в счёт.';
}

function clicksPanel(sec, box) {
  $('panel-title').innerHTML = icon('flask') + 'Клики на «Экспериментах»';
  const root = document.createElement('div');
  root.id = 'clicks';
  box.replaceChildren(root);
  if (!Suggest.setup(config()).api || !sgKey()) {
    root.innerHTML = '<p class="panel__note">Клики копит приёмник «Предложки». Сначала подключи его на этом устройстве во вкладке <a href="#suggest">Предложка</a>.</p>';
    return;
  }
  root.addEventListener('click', e => { if (e.target.closest('[data-clicks-reload]')) clicksLoad(); });
  clicksLoad();
}
const clicksSection = { id: 'clicks', data: 'config', label: 'Клики', icon: 'flask', group: 'Зрители', path: 'data/config.json', page: 'experiments.html', form: true, panel: clicksPanel };
