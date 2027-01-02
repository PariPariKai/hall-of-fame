// Вкладки «Билеты» и «Зрители»: выдача билетов, смена ника, всё про одного зрителя.
'use strict';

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
