// ===== tree-kit.js — ёлка с шариками зрителей: общее для оверлея tree.html и вкладки «Ёлка» в админке =====
// Данные — data/tree.json: строка kind 'settings' (id 'settings', все настройки полями) и строки kind 'ball'
// (nick, avatar, reason, color, date, note). Порядок шариков = порядок в файле: первый висит на первом месте.
//
//   TreeKit.SIZES          — ёлки по размеру: сколько шариков влезает и геометрия
//   TreeKit.DEFAULTS       — настройки по умолчанию; TreeKit.GROUPS — как они выглядят в админке
//   TreeKit.read(data)     — {settings, balls} из data/tree.json
//   TreeKit.sizeFor(n, s)  — какая ёлка нужна под n шариков (s.size: 'auto' или id ёлки)
//   TreeKit.layout(id)     — раскладка ёлки: силуэт ярусов, места шариков в порядке заполнения, игрушки, гирлянды
(function () {
  'use strict';

  // h — высота кроны, hw — половина ширины низа, r — радиус шарика (всё в пикселях 1080p при масштабе 100%)
  const SIZES = [
    { id: 's',  name: 'Росток',    cap: 4,  tiers: 2, h: 330, hw: 165, r: 38 },
    { id: 'm',  name: 'Ёлочка',    cap: 12, tiers: 3, h: 520, hw: 245, r: 35 },
    { id: 'l',  name: 'Ель',       cap: 25, tiers: 4, h: 700, hw: 320, r: 32 },
    { id: 'xl', name: 'Королева',  cap: 50, tiers: 5, h: 880, hw: 395, r: 30 },
  ];
  const MAX = SIZES[SIZES.length - 1].cap;

  const REASONS = [
    ['donate', 'Донат'],
    ['wheel', 'Победа в рулетке'],
    ['gift', 'Подарок от стримера'],
    ['other', 'Просто так'],
  ];
  // Цвет стекла шарика. Пустой цвет у шарика = по нику (у одного зрителя всегда один цвет)
  const COLORS = [
    ['red', 'Красный', '#d8263a'],
    ['gold', 'Золотой', '#f0b429'],
    ['blue', 'Синий', '#2f7de1'],
    ['purple', 'Фиолетовый', '#8e4bd9'],
    ['green', 'Зелёный', '#1fa06d'],
    ['pink', 'Розовый', '#e0559b'],
    ['silver', 'Серебро', '#b9c6d6'],
    ['orange', 'Оранжевый', '#ef7a26'],
  ];
  const colorOf = (ball) => {
    const c = COLORS.find(x => x[0] === ball.color || x[2] === ball.color);
    if (c) return c[2];
    if (/^#[0-9a-f]{6}$/i.test(ball.color || '')) return ball.color;
    let h = 0;
    for (const ch of String(ball.nick || '').toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return COLORS[h % COLORS.length][2];
  };

  const DEFAULTS = {
    size: 'auto',
    anchor: 'left', x: 0, y: 1, scale: 60,
    sway: true, swayPower: 45,
    star: true,
    lights: true, lightsColor: 'multi', lightsMode: 'twinkle',
    tinsel: true, tinselColor: 'silver',
    beads: true,
    decor: true,
    twinkle: true,
    snowBranches: true,
    stand: 'bucket',
    gifts: true,
    snowfall: false,
    names: false,
    spotlight: 25,
    banner: true,
    bannerText: '{nick} вешает шарик на ёлку',
    bannerSec: 7,
  };

  const GROUPS = [
    { title: 'Ёлка', fields: [
      { k: 'size', label: 'Размер', type: 'select', opts: [['auto', 'Сама растёт под шарики']].concat(SIZES.map(s => [s.id, `${s.name} · до ${s.cap}`])) },
      { k: 'stand', label: 'Подставка', type: 'select', opts: [['bucket', 'Ведро'], ['snow', 'Сугроб'], ['none', 'Только ствол']] },
      { k: 'gifts', label: 'Подарки', type: 'bool', on: 'Коробки под ёлкой' },
      { k: 'snowBranches', label: 'Снег', type: 'bool', on: 'На ветках' },
      { k: 'snowfall', label: 'Снегопад', type: 'bool', on: 'Снежинки вокруг ёлки' },
    ] },
    { title: 'Где на экране', fields: [
      { k: 'anchor', label: 'Прижать', type: 'chips', opts: [['left', 'Слева'], ['center', 'По центру'], ['right', 'Справа']],
        hint: 'растёт от этого края' },
      { k: 'x', label: 'По горизонтали', type: 'range', min: 0, max: 100, step: 0.5, unit: '%' },
      { k: 'y', label: 'От низа', type: 'range', min: -20, max: 80, step: 0.5, unit: '%' },
      { k: 'scale', label: 'Масштаб', type: 'range', min: 20, max: 140, step: 1, unit: '%' },
    ] },
    { title: 'Украшения', fields: [
      { k: 'star', label: 'Звезда', type: 'bool', on: 'На макушке' },
      { k: 'lights', label: 'Гирлянда', type: 'bool', on: 'Огоньки' },
      { k: 'lightsColor', label: 'Цвет огней', type: 'select', opts: [['multi', 'Разноцветные'], ['warm', 'Тёплые'], ['cold', 'Холодные'], ['gold', 'Золото'], ['red', 'Красно-зелёные']] },
      { k: 'lightsMode', label: 'Как горят', type: 'select', opts: [['twinkle', 'Мерцают вразнобой'], ['chase', 'Бегущие огни'], ['wave', 'Волной'], ['steady', 'Ровно']] },
      { k: 'tinsel', label: 'Дождик', type: 'bool', on: 'Висит с веток' },
      { k: 'tinselColor', label: 'Цвет дождика', type: 'select', opts: [['silver', 'Серебро'], ['gold', 'Золото'], ['multi', 'Разноцветный']] },
      { k: 'beads', label: 'Бусы', type: 'bool', on: 'Золотые нитки' },
      { k: 'decor', label: 'Игрушки', type: 'bool', on: 'Мелкие шарики и звёздочки' },
      { k: 'twinkle', label: 'Блеск', type: 'bool', on: 'Шарики и игрушки поблёскивают' },
    ] },
    { title: 'Движение', fields: [
      { k: 'sway', label: 'Покачивание', type: 'bool', on: 'Ёлка и шарики качаются' },
      { k: 'swayPower', label: 'Сила', type: 'range', min: 0, max: 100, step: 5, unit: '%' },
    ] },
    { title: 'Шарики', fields: [
      { k: 'names', label: 'Ники', type: 'bool', on: 'Всегда подписаны' },
      { k: 'spotlight', label: 'Показывать ник', type: 'range', min: 0, max: 120, step: 5, unit: 'с', zero: 'никогда', hint: 'случайного шарика' },
      { k: 'banner', label: 'Новый шарик', type: 'bool', on: 'Плашка с ником' },
      { k: 'bannerText', label: 'Текст плашки', type: 'text', ph: '{nick} вешает шарик на ёлку', hint: '{nick}' },
      { k: 'bannerSec', label: 'Плашка висит', type: 'range', min: 3, max: 20, step: 1, unit: 'с' },
    ] },
  ];

  const isOn = v => v === true || /^(true|1|yes|да)$/i.test(String(v == null ? '' : v).trim());
  function settings(raw) {
    const out = {};
    for (const [k, d] of Object.entries(DEFAULTS)) {
      const v = raw ? raw[k] : undefined;
      if (v === undefined || v === null || v === '') { out[k] = d; continue; }
      if (typeof d === 'boolean') out[k] = isOn(v);
      else if (typeof d === 'number') { const n = parseFloat(String(v).replace(',', '.')); out[k] = isFinite(n) ? n : d; }
      else out[k] = String(v);
    }
    return out;
  }
  function read(data) {
    const items = (data && data.items) || [];
    const row = items.find(x => x.kind === 'settings') || {};
    const balls = items.filter(x => x.kind === 'ball' && String(x.nick || '').trim())
      .map(x => ({ id: String(x.id), nick: String(x.nick).trim(), avatar: x.avatar || '', reason: x.reason || '', color: x.color || '', date: x.date || '', note: x.note || '' }));
    return { settings: settings(row), balls };
  }
  function sizeFor(n, s) {
    const fixed = SIZES.find(x => x.id === (s && s.size));
    if (fixed) return fixed;
    return SIZES.find(x => x.cap >= n) || SIZES[SIZES.length - 1];
  }

  // ===================== раскладка =====================
  // Детерминированный «случай»: одна и та же ёлка всегда выглядит одинаково
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const cache = {};
  function layout(id) {
    if (cache[id]) return cache[id];
    const S = SIZES.find(x => x.id === id) || SIZES[0];
    const rand = rng(S.cap * 7919 + 17);
    const { h: H, hw: HW, r, tiers: T } = S;
    const starR = 24 + 6 * T;
    const top = Math.round(starR * 1.55 + 12);        // где верхушка кроны
    const W = Math.round(HW * 2 + 180);
    const cx = W / 2;
    const trunkH = Math.round(26 + H * 0.05);
    const standH = Math.round(44 + H * 0.07);
    const base = top + H;                             // низ кроны (середина нижнего края без провиса)
    const stageH = Math.round(base + trunkH + standH + 14);
    const cone = y => HW * Math.pow(Math.max(0, y) / H, 0.92); // y от верхушки

    // Ярусы: низ i-го яруса, верх прячется под предыдущим
    const tiers = [];
    for (let i = 0; i < T; i++) {
      const yB = H * Math.pow((i + 1) / T, 0.8);
      const prevB = i ? tiers[i - 1].yB : 0;
      const yT = i ? prevB - 0.55 * (yB - prevB) : 0;
      const b = cone(yB) * (i === T - 1 ? 1 : 1.04);
      const a = i ? cone(yT) * 0.72 : 0;
      const sag = b * 0.07, lift = b * 0.06;
      tiers.push({ yT, yB, a, b, sag, lift });
    }
    // Ширина яруса на высоте y (вогнутые бока, к низу «юбка» расходится)
    const side = (t, y) => {
      const k = Math.min(1, Math.max(0, (y - t.yT) / (t.yB - t.lift - t.yT)));
      return t.a + (t.b - t.a) * Math.pow(k, 1.25);
    };
    const edge = (t, x) => { const q = Math.min(1, (x / t.b) ** 2); return t.yB + t.sag * (1 - q) - t.lift * q; };
    const inTier = (t, x, y) => y >= t.yT && y <= edge(t, x) && Math.abs(x) <= side(t, y);
    const inside = (x, y) => tiers.some(t => inTier(t, x, y)); // x от оси, y от верхушки

    // Контур яруса: бока с колючками, низ — фестоны
    tiers.forEach((t, i) => {
      const n = Math.max(4, Math.round((2 * t.b) / (r * 1.55)));
      const bumps = [];
      for (let k = 0; k < n; k++) {
        const x0 = -t.b + (2 * t.b * k) / n, x1 = -t.b + (2 * t.b * (k + 1)) / n;
        const xm = (x0 + x1) / 2;
        const depth = r * (0.42 + rand() * 0.2) * (1 - 0.35 * Math.abs(xm / t.b));
        bumps.push({ x0, y0: edge(t, x0), x1, y1: edge(t, x1), cx: xm, cy: edge(t, xm) + depth });
      }
      // колючки на боку: от верха к кончику
      const spikes = [];
      const steps = Math.max(2, Math.round((t.yB - t.yT) / (r * 0.9)));
      for (let k = 1; k <= steps; k++) {
        const y = t.yT + ((t.yB - t.lift - t.yT) * k) / steps;
        spikes.push({ y, w: side(t, y), out: r * (0.16 + rand() * 0.12) });
      }
      t.bumps = bumps;
      t.spikes = spikes;
      t.hidden = i > 0; // верх яруса под предыдущим
    });

    // Места шариков: шестиугольная сетка внутри силуэта, потом порядок «как можно дальше друг от друга»
    let cands = [];
    for (let gap = 12; gap >= 0 && cands.length < S.cap; gap -= 3) {
      cands = [];
      const d = 2 * r + gap, dy = d * 0.87;
      for (let y = H - r * 0.35, row = 0; y > H * 0.12; y -= dy, row++) {
        const off = row % 2 ? d / 2 : 0;
        for (let k = -20; k <= 20; k++) {
          const x = k * d + off;
          const ok = inside(x - r * 0.72, y) && inside(x + r * 0.72, y) && inside(x, y - r * 0.7);
          if (ok) cands.push({ x: x + (rand() - 0.5) * 6, y: y + (rand() - 0.5) * 6 });
        }
      }
    }
    const order = [];
    const left = cands.slice();
    // первым — середина нижней трети, дальше каждый раз самый далёкий от уже выбранных
    let first = 0, best = Infinity;
    left.forEach((p, i) => { const dd = Math.hypot(p.x, p.y - H * 0.72); if (dd < best) { best = dd; first = i; } });
    order.push(left.splice(first, 1)[0]);
    while (left.length && order.length < S.cap) {
      let bi = 0, bd = -1;
      left.forEach((p, i) => {
        let m = Infinity;
        for (const q of order) m = Math.min(m, Math.hypot(p.x - q.x, (p.y - q.y) * 1.15));
        if (m > bd) { bd = m; bi = i; }
      });
      order.push(left.splice(bi, 1)[0]);
    }
    const slots = order.map(p => ({ x: cx + p.x, y: top + p.y }));

    // Мелкие игрушки в промежутках
    const decor = [];
    const rd = r * 0.4;
    const ds = r * 1.25;
    for (let y = H - rd; y > H * 0.08; y -= ds * 0.87) {
      for (let x = -HW; x <= HW; x += ds) {
        const px = x + (rand() - 0.5) * ds * 0.6, py = y + (rand() - 0.5) * ds * 0.5;
        if (!inside(px - rd, py) || !inside(px + rd, py) || !inside(px, py - rd)) continue;
        if (order.some(q => Math.hypot(px - q.x, py - q.y) < r + rd + 6)) continue;
        if (decor.some(q => Math.hypot(px - (q.x - cx), py - (q.y - top)) < rd * 2 + 14)) continue;
        if (rand() < 0.3) continue;
        decor.push({ x: cx + px, y: top + py, r: rd * (0.8 + rand() * 0.35), kind: rand() < 0.22 ? 'star' : 'ball', c: Math.floor(rand() * 8) });
      }
    }

    // Гирлянда и бусы: провисающие дуги зигзагом от верха к низу
    const arcs = (from, to, n, startLeft, sagK) => {
      const out = [];
      for (let k = 0; k < n; k++) {
        const ya = H * (from + ((to - from) * k) / n), yb = H * (from + ((to - from) * (k + 1)) / n);
        const sa = (k % 2 === 0) === startLeft ? -1 : 1;
        const x0 = sa * cone(ya) * 0.94, x1 = -sa * cone(yb) * 0.94;
        out.push({ x0: cx + x0, y0: top + ya, qx: cx + (x0 + x1) / 2, qy: top + (ya + yb) / 2 + Math.abs(x1 - x0) * sagK, x1: cx + x1, y1: top + yb });
      }
      return out;
    };
    const garland = arcs(0.1, 0.97, T * 2 - 1, true, 0.16);
    const beads = arcs(0.2, 0.93, T * 2 - 2 || 1, false, 0.12);
    // Точки на дугах через равные расстояния
    const along = (list, step) => {
      const pts = [];
      list.forEach(a => {
        let prev = { x: a.x0, y: a.y0 }, acc = step * 0.5;
        for (let i = 1; i <= 60; i++) {
          const t = i / 60, u = 1 - t;
          const p = { x: u * u * a.x0 + 2 * u * t * a.qx + t * t * a.x1, y: u * u * a.y0 + 2 * u * t * a.qy + t * t * a.y1 };
          acc += Math.hypot(p.x - prev.x, p.y - prev.y);
          if (acc >= step) { pts.push(p); acc -= step; }
          prev = p;
        }
      });
      return pts;
    };
    const bulbs = along(garland, r * 1.05).map((p, i) => Object.assign(p, { i, rnd: rand() }));
    const pearls = along(beads, r * 0.34);

    // Дождик: пучки нитей с нижних краёв ярусов
    const tinsel = [];
    tiers.forEach((t, ti) => t.bumps.forEach((b, k) => {
      if (Math.abs(b.cx) > t.b * 0.72 || (k + ti) % 2 || rand() < 0.2) return;
      const n = 7 + Math.floor(rand() * 5);
      const strands = [];
      for (let j = 0; j < n; j++) strands.push({ dx: (j - (n - 1) / 2) * 2.6 + (rand() - 0.5) * 2, len: r * (1.3 + rand() * 1.5), tw: rand() });
      tinsel.push({ x: cx + b.cx, y: top + b.cy - r * 0.35, strands, rnd: rand() });
    }));

    const out = { size: S, W, stageH, cx, top, base, H, HW, r, starR, trunkH, standH, tiers, slots, decor, garland, beads, bulbs, pearls, tinsel, rand };
    cache[id] = out;
    return out;
  }

  // ===================== повесить шарик (админка, чат-рулетка) =====================
  // Мост на ПК стримера: ?bridge=http://127.0.0.1:PORT в адресе страницы — другой порт
  const bridgeUrl = () => {
    const b = new URLSearchParams(location.search).get('bridge') || '';
    return /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(b) ? b : 'http://127.0.0.1:3777';
  };
  // Аватарка по нику: из «Зрителей», иначе с Twitch (decapi.me отдаёт ссылку на картинку профиля)
  async function avatar(nick, viewers) {
    const low = s => String(s || '').toLowerCase();
    const v = (viewers || []).find(x => low(x.nick) === low(nick));
    if (v && v.avatar_url) return v.avatar_url;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 6000);
      const res = await fetch('https://decapi.me/twitch/avatar/' + encodeURIComponent(String(nick).replace(/^@/, '')), { signal: ctl.signal });
      clearTimeout(t);
      const url = (await res.text()).trim();
      return /^https:\/\/\S+$/.test(url) ? url : '';
    } catch (e) { return ''; }
  }
  // Ёлку целиком — в мост, оверлей в OBS получит её сразу. pos — место на экране поверх сохранённого (черновик админки).
  async function push(data, pos) {
    const r = read(data);
    if (pos) Object.assign(r.settings, pos);
    try {
      const res = await fetch(bridgeUrl() + '/api/tree', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pain-Bridge': '1' },
        body: JSON.stringify({ settings: r.settings, balls: r.balls, updatedAt: Date.now() }) });
      return res.ok;
    } catch (e) { return false; }
  }
  function today() {
    const pad = n => String(n).padStart(2, '0');
    if (window.siteTime) { const p = siteTime.parts(new Date()); return `${pad(p.d)}.${pad(p.mo + 1)}.${p.y}`; }
    const d = new Date();
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
  const PATH = 'data/tree.json';
  // Шарик для страниц без админки: читает файл, дописывает строку коммитом, шлёт ёлку в мост.
  // → { ball, count, bridge }. Нужен siteGit (github.js) с токеном записи.
  async function hang(opts) {
    if (!window.siteGit) throw new Error('Нет github.js');
    const file = await siteGit.readFile(PATH);
    if (read(file.data).balls.length >= MAX) throw new Error(`На ёлке уже ${MAX} шариков, больше не влезает`);
    let viewers = [];
    try { viewers = await hof.table('viewers', { fresh: true }); } catch (e) { /* без «Зрителей» — аватарка с Twitch */ }
    const low = s => String(s || '').toLowerCase();
    const known = viewers.find(x => low(x.nick) === low(opts.nick));
    const nick = known ? known.nick : String(opts.nick).trim().replace(/^@/, '');
    const ball = { id: newId(), kind: 'ball', nick, avatar: opts.avatar || await avatar(nick, viewers), reason: opts.reason || 'other',
      color: opts.color || '', date: today(), note: opts.note || '' };
    const saved = await siteGit.writeFile(PATH, file, data => { data.items.push(ball); }, 'Ёлка: шарик ' + nick + (opts.from ? ' (' + opts.from + ')' : ''));
    return { ball, count: read(saved.data).balls.length, bridge: await push(saved.data), file: saved };
  }
  const hasBall = (data, nick) => read(data).balls.some(b => b.nick.toLowerCase() === String(nick).toLowerCase());

  window.TreeKit = { SIZES, MAX, REASONS, COLORS, DEFAULTS, GROUPS, settings, read, sizeFor, layout, colorOf, isOn,
    bridgeUrl, avatar, push, hang, hasBall, PATH };
})();
