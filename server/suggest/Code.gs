// Приёмник «Предложки» (страница suggest.html). Живёт в Google Apps Script при Google-таблице стримера, не на GitHub Pages.
// Как поставить: docs/SUGGEST.md. Здесь лежит копия кода: поменял тут, вставь заново в редактор скрипта и разверни новую версию.
//
// Секреты сюда НЕ писать, файл публичный. Они в «Настройки проекта» → «Свойства скрипта»:
//   RECAPTCHA_SECRET — секретный ключ капчи (Google reCAPTCHA v2, «Я не робот»)
//   ADMIN_KEY        — ключ стримера для админки (от 24 символов, придумывает сама админка)
//
// Клики — лист «Клики»: день, проект, кнопка, язык, сколько раз. Кто нажимал, не записываем.
// Где что лежит: идеи — лист «Идеи» этой таблицы (id, JSON с текстом, мини-картинки), большие картинки — папка «Предложка» на Диске.
// Доступы (appsscript.json): только эта таблица, только файлы, созданные этим скриптом, и запросы наружу (проверка капчи).
//
// Запросы:
//   GET  ?a=list                 — опубликованные идеи (для всех)
//   GET  ?a=image&id=…&n=0       — большая картинка опубликованной идеи
//   POST {a:'send', nick, text, images:[{full, thumb}], captcha, client} — новая идея от зрителя
//   POST {a:'click', app, btn, lang} — зритель нажал кнопку проекта на «Экспериментах»
//   POST {a:'admin.clicks', key}  — сколько раз нажимали
//   POST {a:'ping'|'admin.list'|'admin.image'|'admin.publish'|'admin.delete', key, …} — админка
// Тело POST — JSON с типом text/plain: на application/json браузер шлёт проверочный OPTIONS, а Apps Script на него не отвечает.
// Ответ всегда {ok:true, …} или {ok:false, code, error}; error — готовый текст для человека.

var LIMITS = {
  textMin: 10, textMax: 2000, nickMax: 40,
  images: 3,
  fullBytes: 1024 * 1024,      // большая картинка: страница сама ужимает её перед отправкой
  thumbChars: 40000,           // мини-картинка (base64) обязана влезть в ячейку таблицы (50 000 символов)
  bodyChars: 5 * 1024 * 1024,
  perSender10min: 3, perSenderDay: 10,   // один ник или один браузер
  all10min: 20, allDay: 100,             // все вместе: адрес отправителя Apps Script не показывает
  stored: 500,                 // больше не копим: место на Диске общее с почтой стримера
  page: 30,
  clickRows: 200, clicksDay: 5000   // клики шлются без капчи: больше стольких строк и кликов за день не пишем
};
var MSG = {
  closed: 'Приём идей пока закрыт. Загляни позже.',
  captcha: 'Капча не прошла. Поставь галочку еще раз.',
  captchaDown: 'Проверка капчи не отвечает. Попробуй через минуту.',
  often: 'Слишком часто. Подожди минут десять и пришли снова.',
  day: 'На сегодня хватит идей. Возвращайся завтра.',
  full: 'Предложка забита под завязку. Стример разгребет, и прием откроется.',
  busy: 'Сейчас слишком много желающих. Попробуй еще раз через минуту.',
  broken: 'Что-то сломалось, идея не дошла. Попробуй позже.'
};

function fail(code, error) { var e = new Error(error); e.code = code; return e; }
function props() { return PropertiesService.getScriptProperties(); }

function doGet(e) {
  return answer(function () {
    var p = (e && e.parameter) || {};
    if (p.a === 'list') return publicList();
    if (p.a === 'image') return image(p.id, p.n, false);
    return { service: 'suggest' };
  });
}

function doPost(e) {
  return answer(function () {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > LIMITS.bodyChars) throw fail('big', 'Слишком тяжело. Убери одну картинку.');
    var q;
    try { q = JSON.parse(raw); } catch (err) { throw fail('bad', 'Непонятный запрос.'); }
    if (!q || typeof q !== 'object') throw fail('bad', 'Непонятный запрос.');
    if (q.a === 'send') return send(q);
    if (q.a === 'click') return click(q);
    checkKey(q.key);
    if (q.a === 'ping') return ping(q.sitekey);
    if (q.a === 'admin.list') return adminList(q);
    if (q.a === 'admin.clicks') return clickStats();
    if (q.a === 'admin.image') return image(q.id, q.n, true);
    if (q.a === 'admin.publish') return publish(q.id, q.on === true);
    if (q.a === 'admin.delete') return remove(q.id);
    throw fail('bad', 'Непонятный запрос.');
  });
}

function answer(fn) {
  var out;
  try { out = fn(); out.ok = true; } catch (err) {
    if (!err.code || !err.message || typeof err.code !== 'string') { console.error(err && err.stack || err); err = fail('broken', MSG.broken); }
    out = { ok: false, code: err.code, error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ===================== идея от зрителя =====================
function send(q) {
  var p = props();
  // Не настроено до конца — не принимаем ничего: без капчи форма открыта ботам
  if (!p.getProperty('RECAPTCHA_SECRET') || !p.getProperty('ADMIN_KEY')) throw fail('closed', MSG.closed);

  var nick = clean(q.nick).replace(/\s+/g, ' ').replace(/^@/, '').trim();
  var text = clean(q.text).replace(/\n{3,}/g, '\n\n').trim();
  if (!nick) throw fail('nick', 'Впиши ник.');
  if (nick.length > LIMITS.nickMax) throw fail('nick', 'Ник длинноват, максимум ' + LIMITS.nickMax + ' символов.');
  if (text.length < LIMITS.textMin) throw fail('text', 'Распиши идею чуть подробнее.');
  if (text.length > LIMITS.textMax) throw fail('text', 'Слишком длинно, максимум ' + LIMITS.textMax + ' символов.');
  var pics = checkImages(q.images);

  checkCaptcha(q.captcha, p.getProperty('RECAPTCHA_SECRET'));
  reserve(nick, String(q.client || '').slice(0, 64));

  var id = 'i' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var saved = [];
  try {
    pics.forEach(function (pic, n) {
      var blob = Utilities.newBlob(pic.bytes, 'image/jpeg', id + '-' + (n + 1) + '.jpg');
      saved.push(Drive.Files.create({ name: id + '-' + (n + 1) + '.jpg', parents: [folderId()] }, blob, { fields: 'id' }).id);
    });
    var meta = { nick: nick, text: text, at: Date.now(), files: saved, pub: 0 };
    var row = [id, JSON.stringify(meta), '', '', ''];
    pics.forEach(function (pic, n) { row[2 + n] = pic.thumb; });
    withLock(function () { sheet().appendRow(row); });
  } catch (err) {
    saved.forEach(dropFile);   // идея не записалась — картинки без хозяина не оставляем
    throw err;
  }
  return {};
}

// Управляющие символы и «перевёртыши» направления текста убираем: ими ломают вид страницы
function clean(s) {
  return String(s == null ? '' : s).slice(0, 20000).replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, ' ');
}

// Страница всегда присылает JPEG. Тип смотрим по самим байтам, а не по тому, что написано в запросе.
function checkImages(list) {
  if (list == null) return [];
  if (!Array.isArray(list)) throw fail('image', 'С картинками что-то не так. Прикрепи их заново.');
  if (list.length > LIMITS.images) throw fail('image', 'Картинок максимум ' + LIMITS.images + '.');
  return list.map(function (x) {
    var full = x && x.full, thumb = x && x.thumb;
    if (typeof full !== 'string' || typeof thumb !== 'string') throw fail('image', 'С картинками что-то не так. Прикрепи их заново.');
    if (full.length > LIMITS.fullBytes * 4 / 3 + 4 || thumb.length > LIMITS.thumbChars) throw fail('image', 'Картинка слишком большая. Максимум 1 МБ.');
    var bytes = jpeg(full);
    jpeg(thumb);
    return { bytes: bytes, thumb: thumb };
  });
}
function jpeg(b64) {
  var bytes = null;
  if (/^\/9j\/[A-Za-z0-9+\/]+={0,2}$/.test(b64)) { try { bytes = Utilities.base64Decode(b64); } catch (err) { bytes = null; } }
  // байты в Apps Script со знаком: 0xFF = -1, 0xD8 = -40
  if (!bytes || (bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8 || (bytes[2] & 255) !== 0xFF) throw fail('image', 'Это не похоже на картинку.');
  return bytes;
}

function askGoogle(secret, token) {
  var res = UrlFetchApp.fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'post', payload: { secret: secret, response: token }, muteHttpExceptions: true
  });
  return JSON.parse(res.getContentText());
}
function checkCaptcha(token, secret) {
  if (typeof token !== 'string' || !token || token.length > 8000) throw fail('captcha', MSG.captcha);
  var r;
  try { r = askGoogle(secret, token); } catch (err) { console.error(err); throw fail('captcha-down', MSG.captchaDown); }
  if (r.success === true) return;
  var codes = r['error-codes'] || [];
  if (codes.indexOf('invalid-input-secret') >= 0 || codes.indexOf('missing-input-secret') >= 0) {
    console.error('RECAPTCHA_SECRET неверный');
    throw fail('closed', MSG.closed);
  }
  throw fail('captcha', MSG.captcha);
}

// Ограничение частоты: журнал отправок за сутки [секунды, ник, браузер] — в свойстве RECENT.
// Место занимаем до загрузки картинок, поэтому пачка одновременных запросов лимит не обойдёт.
function reserve(nick, client) {
  var who = shortHash('n' + nick.toLowerCase()), br = client ? shortHash('c' + client) : '';
  withLock(function () {
    var now = Math.floor(Date.now() / 1000), recent = [];
    try { recent = JSON.parse(props().getProperty('RECENT') || '[]'); } catch (err) { recent = []; }
    recent = recent.filter(function (r) { return r[0] > now - 86400; });
    var mine = recent.filter(function (r) { return r[1] === who || (br && r[2] === br); });
    var fresh = function (r) { return r[0] > now - 600; };
    if (sheet().getLastRow() > LIMITS.stored) throw fail('full', MSG.full);
    if (mine.filter(fresh).length >= LIMITS.perSender10min) throw fail('often', MSG.often);
    if (mine.length >= LIMITS.perSenderDay || recent.length >= LIMITS.allDay) throw fail('often', MSG.day);
    if (recent.filter(fresh).length >= LIMITS.all10min) throw fail('busy', MSG.busy);
    recent.push([now, who, br]);
    props().setProperty('RECENT', JSON.stringify(recent));
  });
}
function shortHash(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 8);
}

// ===================== клики по кнопкам проектов =====================
// Строка листа — один день, проект, кнопка и язык. Клик прибавляет единицу в последней колонке.
function click(q) {
  var app = String(q.app || ''), btn = String(q.btn || ''), lang = q.lang === 'en' ? 'en' : 'ru', ok = /^[a-z][a-z0-9-]{0,39}$/;
  if (!ok.test(app) || !ok.test(btn)) throw fail('bad', 'Непонятный запрос.');
  withLock(function () {
    var sh = clickSheet(), day = dayNumber(0), last = sh.getLastRow();
    // Сегодняшние строки всегда внизу, весь лист читать незачем
    var from = Math.max(2, last - LIMITS.clickRows + 1);
    var today = last < 2 ? [] : sh.getRange(from, 1, last - from + 1, 5).getValues().map(function (r, i) { return { row: from + i, r: r }; })
      .filter(function (x) { return Number(x.r[0]) === day; });
    var total = today.reduce(function (n, x) { return n + (Number(x.r[4]) || 0); }, 0);
    var hit = today.filter(function (x) { return x.r[1] === app && x.r[2] === btn && x.r[3] === lang; })[0];
    if (total >= LIMITS.clicksDay || (!hit && today.length >= LIMITS.clickRows)) throw fail('busy', MSG.busy);
    if (hit) sh.getRange(hit.row, 5).setValue((Number(hit.r[4]) || 0) + 1);
    else sh.appendRow([day, app, btn, lang, 1]);
  });
  return {};
}
function clickStats() {
  var sh = clickSheet(), last = sh.getLastRow(), sums = {}, since = 0;
  var today = dayNumber(0), week = dayNumber(6), month = dayNumber(29);
  (last < 2 ? [] : sh.getRange(2, 1, last - 1, 5).getValues()).forEach(function (r) {
    var day = Number(r[0]), n = Number(r[4]) || 0, k = r[1] + ' ' + r[2];
    if (!day || !r[1] || !r[2]) return;
    var s = sums[k] = sums[k] || { app: String(r[1]), btn: String(r[2]), all: 0, month: 0, week: 0, today: 0, en: 0 };
    s.all += n;
    if (day >= month) s.month += n;
    if (day >= week) s.week += n;
    if (day >= today) s.today += n;
    if (r[3] === 'en') s.en += n;
    if (!since || day < since) since = day;
  });
  return { items: Object.keys(sums).map(function (k) { return sums[k]; }), since: since ? String(since) : '' };
}
// День числом, 20270102: дату таблица переделала бы в свой формат
function dayNumber(ago) {
  return Number(Utilities.formatDate(new Date(Date.now() - ago * 86400000), Session.getScriptTimeZone(), 'yyyyMMdd'));
}

// ===================== чтение =====================
// Строки листа без картинок: [{id, row, meta}], новые сверху
function rows() {
  var sh = sheet(), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 2).getValues().map(function (r, i) {
    var meta = null;
    try { meta = JSON.parse(r[1]); } catch (err) { /* строку поправили руками — пропускаем */ }
    return { id: String(r[0]), row: i + 2, meta: meta };
  }).filter(function (r) { return r.id && r.meta; }).reverse();
}
function find(id) {
  var hit = rows().filter(function (r) { return r.id === id; })[0];
  if (!hit) throw fail('gone', 'Этой идеи уже нет.');
  return hit;
}
function view(r) {
  var n = (r.meta.files || []).length, thumbs = [];
  if (n) {
    // Пока читали список, строку выше могли удалить, и всё сдвинулось. Сверяем id, чтобы не показать чужую картинку.
    var cells = sheet().getRange(r.row, 1, 1, 2 + n).getValues()[0];
    if (String(cells[0]) === r.id) thumbs = cells.slice(2);
  }
  return { id: r.id, nick: r.meta.nick, text: r.meta.text, at: r.meta.at, pub: r.meta.pub || 0, thumbs: thumbs };
}
var byPublished = function (a, b) { return b.meta.pub - a.meta.pub; };

function publicList() {
  return { items: rows().filter(function (r) { return r.meta.pub; }).sort(byPublished).slice(0, LIMITS.page).map(view) };
}
function adminList(q) {
  var all = rows(), pub = all.filter(function (r) { return r.meta.pub; }), fresh = all.filter(function (r) { return !r.meta.pub; });
  var list = q.filter === 'pub' ? pub.sort(byPublished) : q.filter === 'all' ? all : fresh;
  var from = Math.max(0, parseInt(q.from, 10) || 0);
  return {
    items: list.slice(from, from + LIMITS.page).map(view), total: list.length,
    counts: { fresh: fresh.length, pub: pub.length, all: all.length }, max: LIMITS.stored
  };
}
function image(id, n, admin) {
  var r = find(String(id || ''));
  if (!admin && !r.meta.pub) throw fail('gone', 'Этой идеи уже нет.');
  var file = (r.meta.files || [])[parseInt(n, 10)];
  if (!file) throw fail('gone', 'Этой картинки уже нет.');
  var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(file) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw fail('gone', 'Картинка не открылась.');
  return { jpeg: Utilities.base64Encode(res.getBlob().getBytes()) };
}

// ===================== админка =====================
function checkKey(key) {
  var real = props().getProperty('ADMIN_KEY') || '';
  if (real.length < 24) throw fail('setup', 'В свойствах скрипта нет ADMIN_KEY (или он короче 24 символов).');
  // Сравниваем хэши: время ответа не подсказывает, сколько символов угадано
  if (typeof key !== 'string' || shortDigest(key) !== shortDigest(real)) throw fail('key', 'Ключ не подошёл.');
}
function shortDigest(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

// Кнопка «Проверить» в админке: всё ли настроено
// Верный ли секрет капчи, Google говорит только на живой отправке, поэтому здесь ловим лишь явные промахи
function ping(sitekey) {
  var problems = [], secret = props().getProperty('RECAPTCHA_SECRET');
  try { sheet().getLastRow(); } catch (err) { console.error(err); problems.push('нет доступа к таблице'); }
  try {
    // Папку удалили или выкинули в корзину — заведём новую
    var id = folderId(), alive = false;
    try { alive = !Drive.Files.get(id, { fields: 'trashed' }).trashed; } catch (err) { /* папки нет */ }
    if (!alive) { props().deleteProperty('FOLDER_ID'); folderId(); }
  } catch (err) { console.error(err); problems.push('нет доступа к Google Диску'); }
  if (!secret) problems.push('в свойствах скрипта нет RECAPTCHA_SECRET');
  else if (sitekey && secret === sitekey) problems.push('в RECAPTCHA_SECRET лежит открытый ключ, а нужен секретный');
  else {
    try { askGoogle(secret, 'ping'); } catch (err) { console.error(err); problems.push('не вышло связаться с капчей'); }
  }
  return { problems: problems };
}
function publish(id, on) {
  return withLock(function () {
    var r = find(String(id || ''));
    r.meta.pub = on ? Date.now() : 0;
    sheet().getRange(r.row, 2).setValue(JSON.stringify(r.meta));
    return { pub: r.meta.pub };
  });
}
function remove(id) {
  var files = withLock(function () {
    var r = find(String(id || ''));
    sheet().deleteRow(r.row);
    return r.meta.files || [];
  });
  var left = files.filter(function (f) { return !dropFile(f); }).length;
  return { left: left };   // сколько картинок не удалилось с Диска
}

// ===================== хранилище =====================
function sheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Идеи');
  if (!sh) {
    sh = ss.insertSheet('Идеи');
    sh.appendRow(['id', 'идея', 'мини 1', 'мини 2', 'мини 3']);
    sh.setFrozenRows(1);
  }
  return sh;
}
function clickSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Клики');
  if (!sh) {
    sh = ss.insertSheet('Клики');
    sh.appendRow(['день', 'проект', 'кнопка', 'язык', 'кликов']);
    sh.setFrozenRows(1);
  }
  return sh;
}
function folderId() {
  var id = props().getProperty('FOLDER_ID');
  if (!id) {
    id = Drive.Files.create({ name: 'Предложка', mimeType: 'application/vnd.google-apps.folder' }, null, { fields: 'id' }).id;
    props().setProperty('FOLDER_ID', id);
  }
  return id;
}
function dropFile(id) {
  try { Drive.Files.remove(id); return true; } catch (err) { console.error(err); return false; }
}
function withLock(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw fail('busy', MSG.busy);
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

// Запустить один раз из редактора: Google спросит разрешения, появятся лист и папка
function setup() {
  sheet();
  folderId();
  var p = ping().problems;
  console.log(p.length ? 'Осталось: ' + p.join('; ') : 'Все готово, можно разворачивать.');
}
