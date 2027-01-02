// Основа админки: мелкие функции, файлы data/*.json и их сохранение, поля редактора. Подключается первым из файлов админки.
'use strict';
const { readFile, writeFile } = siteGit;

// ===================== мелочи =====================
const $ = id => document.getElementById(id);
// Имя репозитория в подсказке про токен — то, где лежит этот сайт
document.querySelectorAll('.repo-name').forEach(el => { el.textContent = siteGit.repo.split('/')[1]; });
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const toast = siteToast;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
const num = s => { const n = parseFloat(String(s == null ? '' : s).replace(',', '.')); return isFinite(n) ? n : null; };
const fmtNum = n => String(Math.round(n * 10) / 10);
const low = s => String(s || '').toLowerCase();
const { truthy } = hof;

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
const { metaKey } = hof;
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
