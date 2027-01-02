// ===== core.js — общие функции для всех страниц сайта и OBS-оверлеев =====
// Подключается первым скриптом страницы, раньше site.js и своего кода страницы:
//   <script src="core/core.js?v=3"></script>
// Ничего не рисует и не меняет на странице, только даёт функции.
//
// Что здесь есть (всё доступно как hof.имя, самые частые — ещё и просто по имени):
//   esc(s)                         — текст для вставки в HTML: < > & " ' не ломают разметку
//   plural(n, 'билет', 'билета', 'билетов') или plural(n, ['билет', 'билета', 'билетов'])
//   parseCSV(text)                 — CSV в массив строк (старый путь чтения разделов, см. siteData)
//   hof.json(path, {fresh})        — загрузить JSON; fresh — мимо кэша (для оверлеев OBS)
//   hof.table(name, {fresh})       — записи раздела data/<name>.json (массив объектов)
//   hof.kv(data)                   — {items: [{key, value}]} → {key: value}
//   hof.config({fresh})            — настройки сайта data/config.json как {key: value}
//   hof.linkLabel(url)             — подпись ссылки по сайту: «Кинопоиск», «Shikimori», «Steam»…
//   hof.truthy(v)                  — «да» из админки: TRUE, 1, yes, да
//   hof.metaKey('movies', title)   — ключ заказа в orders-meta.json, orders-quips.json и steam.json
//   hof.initials(nick)             — две буквы на кружок вместо аватарки
//   hof.viewersMap(rows)           — строки data/viewers.json (CSV) → { ник: {nick, avatar, twitchUrl, steam} }
//   hof.clock(ms)                  — таймер «5:07», «1:05:07»
//   hof.ircTags(raw), hof.nickColor(hex, login, light) — чат Twitch: метки сообщения и читаемый цвет ника
//   hof.autoUpdate(VERSION, {every, first, busy}) — оверлей OBS сам перезагрузится, когда страница обновилась
//   siteData.text / .fetch / .toCSV — data/*.json в виде CSV для страниц, которые ещё читают CSV
//
// Правило: функция, которая нужна больше чем одной странице, живёт здесь, а не копируется.
(function () {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);

  // Русское склонение по числу: 1 билет, 2 билета, 5 билетов, 11 билетов, 21 билет
  function plural(n, one, few, many) {
    if (Array.isArray(one)) [one, few, many] = one;
    const t = Math.abs(n) % 100, d = t % 10;
    if (t >= 11 && t <= 14) return many;
    return d === 1 ? one : d >= 2 && d <= 4 ? few : many;
  }

  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i], next = text[i + 1];
      if (inQuotes) {
        if (c === '"' && next === '"') { cell += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else cell += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c !== '\r') cell += c;
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      if (row.some(c => c.length > 0)) rows.push(row);
    }
    return rows;
  }

  // fresh: true — оверлеи OBS держат страницу часами, им нужен свежий файл при каждом чтении
  async function json(path, opts) {
    const fresh = opts && opts.fresh;
    const url = fresh ? path + (path.includes('?') ? '&' : '?') + 't=' + Date.now() : path;
    const res = await fetch(url, { cache: fresh ? 'no-store' : 'no-cache' });
    if (!res.ok) throw new Error(path + ': HTTP ' + res.status);
    return res.json();
  }
  const table = (name, opts) => json('data/' + name + '.json', opts).then(d => (d && d.items) || []);
  const kv = data => Object.fromEntries(((data && data.items) || []).map(r => [r.key, r.value]));
  let configCache = null;
  function config(opts) {
    if (opts && opts.fresh) return json('data/config.json', opts).then(kv);
    if (!configCache) configCache = json('data/config.json').then(kv).catch(e => { configCache = null; throw e; });
    return configCache;
  }

  // Подпись ссылки по сайту (кнопки «Кинопоиск ↗», «Shikimori ↗» на карточках, афише и в поиске)
  const LINK_SITES = [
    [/shikimori/, 'Shikimori'], [/kinopoisk/, 'Кинопоиск'], [/youtu\.?be/, 'YouTube'], [/steampowered|steamcommunity/, 'Steam'],
    [/imdb/, 'IMDb'], [/myanimelist/, 'MyAnimeList'], [/anilist/, 'AniList'], [/igdb/, 'IGDB'], [/mydramalist/, 'MyDramaList'],
    [/doramy|dorama/, 'Дорамы'], [/twitch/, 'Twitch'],
  ];
  function linkLabel(url) {
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return 'Ссылка'; }
    const hit = LINK_SITES.find(([re]) => re.test(host));
    return hit ? hit[1] : host;
  }

  const truthy = v => /^(true|1|yes|да)$/i.test(String(v == null ? '' : v).trim());

  // Роботы (.github/) складывают обложки, подписи и часы под таким же ключом
  const metaKey = (list, title) => list + '|' + String(title || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru').replace(/ё/g, 'е');

  const initials = nick => String(nick || '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';

  // Ключ — ник маленькими буквами. Чего в таблице нет, то пустая строка.
  function viewersMap(rows) {
    const head = (rows[0] || []).map(h => h.trim().toLowerCase());
    const cell = (r, name) => { const i = head.indexOf(name); return i < 0 ? '' : (r[i] || '').trim(); };
    const map = {};
    rows.slice(1).forEach(r => {
      const nick = cell(r, 'nick');
      if (nick) map[nick.toLowerCase()] = { nick, avatar: cell(r, 'avatar_url'), twitchUrl: cell(r, 'twitch_url'), steam: cell(r, 'steam_nick') };
    });
    return map;
  }

  function clock(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000)), two = n => String(n).padStart(2, '0');
    const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60);
    return (h ? h + ':' + two(m) : m) + ':' + two(t % 60);
  }

  // ===== чат Twitch =====
  function ircTags(raw) {
    const tags = {};
    raw.split(';').forEach(pair => {
      const i = pair.indexOf('=');
      tags[i < 0 ? pair : pair.slice(0, i)] = i < 0 ? '' : pair.slice(i + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\');
    });
    return tags;
  }
  // Цвет ника не темнее light (0..1), иначе на видео не прочитать. Своего цвета нет — постоянный по логину.
  function nickColor(hex, login, light) {
    let h, s, l;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (m) {
      const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      l = (mx + mn) / 2;
      s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
      h = !d ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    } else {
      h = [...String(login || 'x')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); s = 0.7; l = 0.7;
    }
    return `hsl(${Math.round((h + 360) % 360)}, ${Math.round(Math.min(s, 0.9) * 100)}%, ${Math.round(Math.max(l, light) * 100)}%)`;
  }

  // ===== оверлеи OBS =====
  // OBS держит страницу часами. Сверяем VERSION со свежей копией и перезагружаемся с меткой ?_v=, чтобы обойти кэш.
  // every — минуты между проверками; first — проверить сразу; busy() — сейчас перезагружаться нельзя.
  function autoUpdate(version, { every = 5, first = true, busy } = {}) {
    if (location.protocol === 'file:') return;
    const check = async () => {
      try {
        const html = await (await fetch(location.pathname + '?t=' + Date.now(), { cache: 'no-store' })).text();
        const m = /const VERSION = '([^']+)'/.exec(html), qs = new URLSearchParams(location.search);
        if (!m || m[1] === version || (busy && busy())) return;
        if (Date.now() - (+qs.get('_v') || 0) < 120000) return;   // только что перезагружались: кэш ещё старый, не крутимся
        qs.set('_v', Date.now());
        location.replace(location.pathname + '?' + qs.toString());
      } catch (e) { /* сайт недоступен — работаем на том, что есть */ }
    };
    if (first) check();
    setInterval(check, every * 60000);
  }

  window.hof = { esc, plural, parseCSV, json, table, kv, config, linkLabel, truthy, metaKey, initials, viewersMap, clock, ircTags, nickColor, autoUpdate };
  window.esc = esc;
  window.plural = plural;
  window.parseCSV = parseCSV;
})();

// ===== siteData: data/*.json в виде CSV =====
// Наследство Google-таблиц: многие страницы до сих пор разбирают CSV. siteData.text(src) отдаёт
// CSV-текст из data/*.json, siteData.fetch(src) — ответ с таким текстом (для кода, который проверяет res.ok).
// Новому коду CSV не нужен: hof.table('anime') сразу даёт записи.
// Формат файла: { "columns": [...], "items": [{колонка: "строка"}, ...] }.
(function () {
  'use strict';
  const cell = v => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  function toCSV(data) {
    const cols = data.columns || [...new Set((data.items || []).flatMap(Object.keys))];
    return [cols, ...(data.items || []).map(o => cols.map(c => o[c]))].map(r => r.map(cell).join(',')).join('\n') + '\n';
  }
  async function text(src, opts) {
    const isJson = /\.json(\?|$)/.test(src);
    const res = await fetch(src, Object.assign(isJson ? { cache: 'no-cache' } : {}, opts));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return isJson ? toCSV(await res.json()) : res.text();
  }
  async function fetchData(src, opts) {
    if (!/\.json(\?|$)/.test(src)) return fetch(src, opts);
    const res = await fetch(src, Object.assign({ cache: 'no-cache' }, opts));
    return res.ok ? new Response(toCSV(await res.json()), { status: 200 }) : res;
  }
  window.siteData = { text, toCSV, fetch: fetchData };
})();
