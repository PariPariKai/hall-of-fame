// Код страницы tree.html (раздел tree): ёлка с шариками зрителей для OBS. Подключается из tree.html.
// Раскладка ёлки (ярусы, места шариков, гирлянды) — kits/tree-kit.js, здесь только рисование и анимации.
// Все анимации — CSS (transform/opacity): так OBS не грузит процессор и ничего не стоит в фоновой вкладке.
(function () {
'use strict';

// ===================== параметры =====================
const qs = new URLSearchParams(location.search);
const EMBED = qs.has('embed');                 // предпросмотр в админке: данные приходят через postMessage
const DEMO = Math.max(0, Math.min(TreeKit.MAX, parseInt(qs.get('demo'), 10) || 0));
// Мост на ПК стримера (как у модификаторов): админка шлёт туда ёлку, оверлей получает её сразу.
// ?bridge=http://127.0.0.1:3799 — другой порт, ?bridge=0 — без моста (только сайт, с задержкой ~1 мин)
const BRIDGE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(qs.get('bridge') || '') ? qs.get('bridge') : 'http://127.0.0.1:3777';
let bridgeLive = false;     // мост на связи и знает ёлку — данные сайта не нужны
const $ = id => document.getElementById(id);
const screenEl = $('screen'), spot = $('spot'), stage = $('stage'), banners = $('banners');
if (EMBED) document.body.classList.add('bg-' + (qs.get('bg') || 'dark'));

let state = { settings: TreeKit.settings({}), balls: [] };
let shownSize = null;       // какая ёлка сейчас на экране
let lastKey = '';           // отпечаток всего, что влияет на картинку (кроме места на экране)
let seen = null;            // id шариков, которые уже висят (новые прилетают с анимацией)

// ===================== цвета =====================
function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  const n = m ? parseInt(m[1], 16) : 0xd8263a;
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const mix = (hex, to, k) => { const a = rgb(hex), b = to === 'w' ? [255, 255, 255] : [0, 0, 0]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
const DECOR = TreeKit.COLORS.map(c => c[2]);
const LIGHTS = {
  multi: ['#ff5050', '#ffd24d', '#4dc8ff', '#62ff7a', '#ff7ae0', '#ffa04d'],
  warm: ['#ffd27a', '#ffb347', '#ffe6a8'],
  cold: ['#a9deff', '#6fc0ff', '#e3f6ff'],
  gold: ['#ffd36b', '#ffe8a3', '#ffc23d'],
  red: ['#ff3b3b', '#38e06a'],
};
const TINSEL = { silver: ['#ffffff', '#c3d1e2'], gold: ['#fff3c4', '#e8b84a'], multi: null };
const TINSEL_MULTI = ['#ff7d9a', '#7fd4ff', '#ffe27a', '#a6ff9e', '#d9a6ff'];

// ===================== геометрия → SVG =====================
const f1 = n => Math.round(n * 10) / 10;
const quad = (x0, y0, qx, qy, x1, y1) => `M${f1(x0)} ${f1(y0)}Q${f1(qx)} ${f1(qy)} ${f1(x1)} ${f1(y1)}`;

// Контур яруса: левый бок с колючками сверху вниз, фестоны по низу, правый бок снизу вверх
function tierPath(L, t) {
  const X = x => f1(L.cx + x), Y = y => f1(L.top + y);
  let d = t.hidden ? `M${X(-t.a)} ${Y(t.yT)}` : `M${X(0)} ${Y(t.yT)}`;
  const sp = t.spikes;
  sp.forEach((s, k) => {
    const last = k === sp.length - 1;
    const w = last ? t.b : s.w;
    const y = last ? t.yB - t.lift : s.y;
    if (!last) d += `L${X(-w + s.out * 0.5)} ${Y(y - s.out * 0.9)}L${X(-w - s.out)} ${Y(y + s.out * 0.35)}L${X(-w + s.out * 0.2)} ${Y(y)}`;
    else d += `L${X(-w)} ${Y(y)}`;
  });
  t.bumps.forEach(b => { d += `Q${X(b.cx)} ${Y(b.cy)} ${X(b.x1)} ${Y(b.y1)}`; });
  for (let k = sp.length - 2; k >= 0; k--) {
    const s = sp[k];
    d += `L${X(s.w - s.out * 0.2)} ${Y(s.y)}L${X(s.w + s.out)} ${Y(s.y + s.out * 0.35)}L${X(s.w - s.out * 0.5)} ${Y(s.y - s.out * 0.9)}`;
  }
  d += t.hidden ? `L${X(t.a)} ${Y(t.yT)}Z` : 'Z';
  return d;
}

function star5(cx, cy, R, rr) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? rr : R;
    d += (i ? 'L' : 'M') + f1(cx + Math.cos(a) * q) + ' ' + f1(cy + Math.sin(a) * q);
  }
  return d + 'Z';
}

function bodySVG(L, S) {
  const { cx, top, H, r } = L;
  const rand = mulberry(L.size.cap * 31 + 7);
  const defs = [`<linearGradient id="t-g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#3f9450"/><stop offset=".42" stop-color="#25703a"/><stop offset="1" stop-color="#103d20"/></linearGradient>
    <linearGradient id="t-v" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#04170b" stop-opacity=".55"/><stop offset=".45" stop-color="#04170b" stop-opacity="0"/><stop offset="1" stop-color="#9be08a" stop-opacity=".08"/></linearGradient>
    <linearGradient id="t-trunk" x1="0" x2="1"><stop offset="0" stop-color="#6b4024"/><stop offset=".5" stop-color="#8a5631"/><stop offset="1" stop-color="#3e2312"/></linearGradient>
    <filter id="t-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${f1(r * 0.28)}"/></filter>
    <radialGradient id="t-pearl" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff8dc"/><stop offset=".5" stop-color="#f1c453"/><stop offset="1" stop-color="#9a6a12"/></radialGradient>
    <linearGradient id="t-goldstar" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4b8"/><stop offset=".5" stop-color="#ffc83a"/><stop offset="1" stop-color="#c47f06"/></linearGradient>`];
  DECOR.forEach((c, i) => defs.push(`<radialGradient id="t-c${i}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${mix(c, 'w', 0.65)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, 'k', 0.6)}"/></radialGradient>`));

  const out = [];
  // ствол
  const tw = Math.max(20, L.HW * 0.13);
  out.push(`<rect x="${f1(cx - tw / 2)}" y="${f1(top + H - 30)}" width="${f1(tw)}" height="${f1(L.trunkH + 40 + L.standH * 0.4)}" rx="4" fill="url(#t-trunk)"/>`);

  // ярусы снизу вверх: верхний ложится на нижний и бросает на него тень
  const T = L.tiers;
  for (let i = T.length - 1; i >= 0; i--) {
    const t = T[i];
    const d = tierPath(L, t);
    defs.push(`<clipPath id="t-clip${i}"><path d="${d}"/></clipPath>`);
    out.push(`<path d="${d}" fill="url(#t-g)"/>`);
    // иголки: светлые ветки к фестонам и короткие хвоинки по краю
    const g = [];
    t.bumps.forEach(b => {
      const bx = cx + b.cx, by = top + b.cy;
      const sx = cx + b.cx * 0.35, sy = top + t.yT + (t.yB - t.yT) * (t.hidden ? 0.45 : 0.3);
      g.push(`<path d="${quad(sx, sy, cx + b.cx * 0.9, top + (t.yT + t.yB) / 2 + (t.yB - t.yT) * 0.15, bx, by - r * 0.3)}" stroke="#6cc070" stroke-opacity=".3" stroke-width="${f1(r * 0.09)}" fill="none" stroke-linecap="round"/>`);
      for (let k = 0; k < 7; k++) {
        const dx = (k - 3) * r * 0.16 + (rand() - 0.5) * 4, len = r * (0.4 + rand() * 0.35);
        const x0 = bx + dx, y0 = by - r * 0.12 - rand() * r * 0.25;
        g.push(`<path d="M${f1(x0 - dx * 0.3)} ${f1(y0 - len)}L${f1(x0 + dx * 0.15)} ${f1(y0)}" stroke="${k % 2 ? '#7fd07f' : '#0b3317'}" stroke-opacity="${k % 2 ? 0.32 : 0.45}" stroke-width="${f1(r * 0.06)}" stroke-linecap="round"/>`);
      }
      g.push(`<path d="M${f1(cx + b.x1)} ${f1(top + b.y1 + 2)}L${f1(cx + b.x1 * 0.8)} ${f1(top + b.y1 - r * 0.9)}" stroke="#04170b" stroke-opacity=".5" stroke-width="${f1(r * 0.08)}" stroke-linecap="round"/>`);
    });
    out.push(`<g clip-path="url(#t-clip${i})">${g.join('')}<path d="${d}" fill="url(#t-v)"/></g>`);
    // снег на ветках: полумесяцы над фестонами
    if (S.snowBranches) {
      const sn = [];
      t.bumps.forEach(b => {
        if (rand() < 0.35) return;
        const th = r * (0.14 + rand() * 0.1);
        const x0 = cx + b.x0 + (b.x1 - b.x0) * 0.12, x1 = cx + b.x1 - (b.x1 - b.x0) * 0.12;
        const y0 = top + b.y0 - r * 0.12, y1 = top + b.y1 - r * 0.12, qx = cx + b.cx, qy = top + b.cy - r * 0.38;
        sn.push(`<path d="M${f1(x0)} ${f1(y0)}Q${f1(qx)} ${f1(qy + th * 2)} ${f1(x1)} ${f1(y1)}Q${f1(qx)} ${f1(qy - th)} ${f1(x0)} ${f1(y0)}Z"/>`);
      });
      out.push(`<g fill="#f4fbff" fill-opacity=".92" stroke="#cfe6f7" stroke-width="1">${sn.join('')}</g>`);
    }
    // тень от яруса выше
    if (i > 0) {
      const up = tierPath(L, T[i - 1]);
      out.push(`<g clip-path="url(#t-clip${i})"><path d="${up}" transform="translate(0 ${f1(r * 0.3)})" fill="#02110a" fill-opacity=".55" filter="url(#t-blur)"/></g>`);
    }
  }

  // бусы
  if (S.beads) {
    out.push(`<g fill="none" stroke="#b8862a" stroke-opacity=".7" stroke-width="1.4">${L.beads.map(a => `<path d="${quad(a.x0, a.y0, a.qx, a.qy, a.x1, a.y1)}"/>`).join('')}</g>`);
    out.push(`<g fill="url(#t-pearl)">${L.pearls.map(p => `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r * 0.105)}"/>`).join('')}</g>`);
  }
  // провод гирлянды
  if (S.lights) out.push(`<g fill="none" stroke="#0d2414" stroke-width="2.2" stroke-opacity=".9">${L.garland.map(a => `<path d="${quad(a.x0, a.y0, a.qx, a.qy, a.x1, a.y1)}"/>`).join('')}</g>`);

  // мелкие игрушки
  if (S.decor) {
    const g = [];
    L.decor.forEach(d => {
      if (d.kind === 'star') g.push(`<path d="${star5(d.x, d.y, d.r * 1.15, d.r * 0.5)}" fill="url(#t-goldstar)" stroke="#fff1b0" stroke-width=".8"/>`);
      else g.push(`<line x1="${f1(d.x)}" y1="${f1(d.y - d.r * 1.9)}" x2="${f1(d.x)}" y2="${f1(d.y - d.r)}" stroke="#e8c96a" stroke-width="1"/>
        <rect x="${f1(d.x - d.r * 0.32)}" y="${f1(d.y - d.r * 1.22)}" width="${f1(d.r * 0.64)}" height="${f1(d.r * 0.35)}" rx="1" fill="#d9b24a"/>
        <circle cx="${f1(d.x)}" cy="${f1(d.y)}" r="${f1(d.r)}" fill="url(#t-c${d.c})"/>
        <ellipse cx="${f1(d.x - d.r * 0.35)}" cy="${f1(d.y - d.r * 0.38)}" rx="${f1(d.r * 0.28)}" ry="${f1(d.r * 0.17)}" fill="#fff" fill-opacity=".55" transform="rotate(-35 ${f1(d.x - d.r * 0.35)} ${f1(d.y - d.r * 0.38)})"/>`);
    });
    out.push(g.join(''));
  }
  return `<svg class="body" width="${L.W}" height="${L.stageH}" viewBox="0 0 ${L.W} ${L.stageH}"><defs>${defs.join('')}</defs>${out.join('')}</svg>`;
}

// Пустые места под будущие шарики — простые стеклянные шарики поменьше
function emptySVG(L, slots) {
  if (!slots.length) return '';
  const g = slots.map((p, i) => {
    const rr = L.r * 0.62, c = (i * 3 + 1) % DECOR.length;
    return `<line x1="${f1(p.x)}" y1="${f1(p.y - L.r * 1.25)}" x2="${f1(p.x)}" y2="${f1(p.y - rr)}" stroke="#e8c96a" stroke-width="1.2"/>
      <rect x="${f1(p.x - rr * 0.3)}" y="${f1(p.y - rr * 1.2)}" width="${f1(rr * 0.6)}" height="${f1(rr * 0.32)}" rx="1.5" fill="#d9b24a"/>
      <circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(rr)}" fill="url(#t-c${c})"/>
      <ellipse cx="${f1(p.x - rr * 0.35)}" cy="${f1(p.y - rr * 0.38)}" rx="${f1(rr * 0.3)}" ry="${f1(rr * 0.17)}" fill="#fff" fill-opacity=".5" transform="rotate(-35 ${f1(p.x - rr * 0.35)} ${f1(p.y - rr * 0.38)})"/>`;
  });
  return `<svg class="empty" width="${L.W}" height="${L.stageH}" viewBox="0 0 ${L.W} ${L.stageH}">${g.join('')}</svg>`;
}

// Подставка и подарки — не качаются вместе с ёлкой
function frontSVG(L, S) {
  const { cx, base, HW, r } = L;
  const last = L.tiers[L.tiers.length - 1];
  const floor = L.stageH - 14;
  const out = [`<defs>
    <linearGradient id="f-bucket" x1="0" x2="1"><stop offset="0" stop-color="#e0473f"/><stop offset=".45" stop-color="#b81f2a"/><stop offset="1" stop-color="#5e0c15"/></linearGradient>
    <linearGradient id="f-gold" x1="0" x2="1"><stop offset="0" stop-color="#ffe9a0"/><stop offset=".5" stop-color="#e2ac36"/><stop offset="1" stop-color="#8f6212"/></linearGradient>
    <linearGradient id="f-snow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#bcd8ee"/></linearGradient>
    <linearGradient id="f-side" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
  </defs>`];
  const btop = base + Math.max(last.sag + 8, L.trunkH * 0.5);
  if (S.stand === 'bucket') {
    const w0 = HW * 0.4, w1 = w0 * 0.78, hb = floor - btop;
    out.push(`<path d="M${f1(cx - w0 / 2)} ${f1(btop)}L${f1(cx + w0 / 2)} ${f1(btop)}L${f1(cx + w1 / 2)} ${f1(floor)}L${f1(cx - w1 / 2)} ${f1(floor)}Z" fill="url(#f-bucket)"/>`);
    [0.32, 0.78].forEach(k => {
      const y = btop + hb * k, w = w0 + (w1 - w0) * k;
      out.push(`<rect x="${f1(cx - w / 2 - 1)}" y="${f1(y - 3)}" width="${f1(w + 2)}" height="6" rx="2" fill="url(#f-gold)"/>`);
    });
    out.push(`<rect x="${f1(cx - w0 / 2 - 6)}" y="${f1(btop - 7)}" width="${f1(w0 + 12)}" height="12" rx="5" fill="url(#f-gold)"/>`);
  } else if (S.stand === 'snow') {
    const w = HW * 1.15, h = floor - btop + 8, y0 = floor + 4;
    const hill = (x, ww, hh) => `M${f1(x - ww / 2)} ${f1(y0)}C${f1(x - ww * 0.42)} ${f1(y0 - hh * 0.75)} ${f1(x - ww * 0.18)} ${f1(y0 - hh)} ${f1(x)} ${f1(y0 - hh)}` +
      `C${f1(x + ww * 0.18)} ${f1(y0 - hh)} ${f1(x + ww * 0.42)} ${f1(y0 - hh * 0.75)} ${f1(x + ww / 2)} ${f1(y0)}Z`;
    out.push(`<path d="${hill(cx - w * 0.22, w * 0.6, h * 0.62)}" fill="url(#f-snow)"/><path d="${hill(cx + w * 0.24, w * 0.56, h * 0.55)}" fill="url(#f-snow)"/>`);
    out.push(`<path d="${hill(cx, w * 0.62, h)}" fill="url(#f-snow)"/>`);
    out.push(`<path d="${hill(cx - w * 0.05, w * 0.4, h * 0.82)}" fill="#fff" fill-opacity=".55"/>`);
  }
  if (S.gifts) {
    const g = HW * 0.3;
    const box = (x, w, h, body, rib) => {
      const y = floor - h;
      return `<g>
        <rect x="${f1(x)}" y="${f1(y + h * 0.18)}" width="${f1(w)}" height="${f1(h * 0.82)}" fill="${body}"/>
        <rect x="${f1(x)}" y="${f1(y + h * 0.18)}" width="${f1(w)}" height="${f1(h * 0.82)}" fill="url(#f-side)"/>
        <rect x="${f1(x + w / 2 - w * 0.08)}" y="${f1(y)}" width="${f1(w * 0.16)}" height="${f1(h)}" fill="${rib}"/>
        <rect x="${f1(x - w * 0.05)}" y="${f1(y + h * 0.06)}" width="${f1(w * 1.1)}" height="${f1(h * 0.2)}" rx="2" fill="${body}"/>
        <rect x="${f1(x - w * 0.05)}" y="${f1(y + h * 0.06)}" width="${f1(w * 1.1)}" height="${f1(h * 0.2)}" rx="2" fill="url(#f-side)"/>
        <rect x="${f1(x + w / 2 - w * 0.08)}" y="${f1(y + h * 0.06)}" width="${f1(w * 0.16)}" height="${f1(h * 0.2)}" fill="${rib}"/>
        <ellipse cx="${f1(x + w / 2 - w * 0.15)}" cy="${f1(y + h * 0.02)}" rx="${f1(w * 0.17)}" ry="${f1(w * 0.09)}" fill="none" stroke="${rib}" stroke-width="${f1(w * 0.07)}" transform="rotate(-18 ${f1(x + w / 2 - w * 0.15)} ${f1(y + h * 0.02)})"/>
        <ellipse cx="${f1(x + w / 2 + w * 0.15)}" cy="${f1(y + h * 0.02)}" rx="${f1(w * 0.17)}" ry="${f1(w * 0.09)}" fill="none" stroke="${rib}" stroke-width="${f1(w * 0.07)}" transform="rotate(18 ${f1(x + w / 2 + w * 0.15)} ${f1(y + h * 0.02)})"/>
        <circle cx="${f1(x + w / 2)}" cy="${f1(y + h * 0.05)}" r="${f1(w * 0.07)}" fill="${rib}"/></g>`;
    };
    const sw = S.stand === 'bucket' ? HW * 0.2 : S.stand === 'snow' ? HW * 0.3 : HW * 0.06;
    out.push(box(cx - sw - g * 1.05, g, g * 0.82, '#2c6fd6', '#e8eef7'));
    out.push(box(cx + sw + g * 0.1, g * 1.1, g * 0.95, '#c4232f', '#f2c14e'));
    out.push(box(cx - sw - g * 0.35, g * 0.7, g * 0.55, '#f0b429', '#c4232f'));
  }
  return `<svg class="front" width="${L.W}" height="${L.stageH}" viewBox="0 0 ${L.W} ${L.stageH}">${out.join('')}</svg>`;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ===================== слои HTML: огоньки, дождик, блеск, шарики, звезда, снег =====================
const px = n => f1(n) + 'px';

function lightsHTML(L, S) {
  if (!S.lights) return '';
  const pal = LIGHTS[S.lightsColor] || LIGHTS.multi;
  const n = L.bulbs.length;
  return `<div class="lights mode-${esc(S.lightsMode)}">${L.bulbs.map((b, i) => {
    const c = pal[i % pal.length];
    let anim = '';
    if (S.lightsMode === 'twinkle') anim = `--d:${f1(1.3 + b.rnd * 2.4)}s;--del:-${f1(b.rnd * 4)}s`;
    else if (S.lightsMode === 'chase') anim = `--d:1.5s;--del:-${f1((i % 3) * 0.5)}s`;
    else if (S.lightsMode === 'wave') anim = `--d:2.4s;--del:-${f1(((n - i) * 0.11) % 2.4)}s`;
    return `<i class="bulb" style="left:${px(b.x)};top:${px(b.y)};--c:${c};--s:${px(L.r * 0.3)};transform:translate(-50%,-30%) rotate(${f1((b.rnd - 0.5) * 50)}deg);${anim}"></i>`;
  }).join('')}</div>`;
}

function tinselHTML(L, S) {
  if (!S.tinsel) return '';
  const two = TINSEL[S.tinselColor];
  return `<div class="tinsel">${L.tinsel.map((c, k) => {
    const maxLen = Math.max(...c.strands.map(s => s.len));
    const lines = c.strands.map((s, j) => {
      const col = two ? (j % 2 ? two[1] : two[0]) : TINSEL_MULTI[(k + j) % TINSEL_MULTI.length];
      const x0 = 20 + s.dx, x1 = x0 + (s.tw - 0.5) * 6;
      return `<path d="M${f1(x0)} 0Q${f1(x0 + (s.tw - 0.5) * 10)} ${f1(s.len * 0.5)} ${f1(x1)} ${f1(s.len)}" stroke="${col}"/>`;
    }).join('');
    const spark = S.twinkle ? c.strands.filter((s, j) => j % 2 === 0).map((s, j) =>
      `<i class="glint glint--sm" style="left:${px(20 + s.dx)};top:${px(s.len * (0.3 + s.tw * 0.6))};--d:${f1(2.5 + s.tw * 3)}s;--del:-${f1(s.tw * 5 + j)}s"></i>`).join('') : '';
    return `<div class="strand" style="left:${px(c.x - 20)};top:${px(c.y)};width:40px;height:${px(maxLen + 4)};--d:${f1(3.2 + c.rnd * 2)}s;--del:-${f1(c.rnd * 4)}s">
      <svg width="40" height="${f1(maxLen + 4)}" viewBox="0 0 40 ${f1(maxLen + 4)}" fill="none" stroke-width="1.15" stroke-linecap="round">${lines}</svg>${spark}</div>`;
  }).join('')}</div>`;
}

function glintsHTML(L, S) {
  if (!S.twinkle) return '';
  const rand = mulberry(L.size.cap * 13 + 3);
  const g = [];
  if (S.decor) L.decor.forEach(d => { if (rand() < 0.55) g.push({ x: d.x - d.r * 0.35, y: d.y - d.r * 0.4, s: d.r * 1.1 }); });
  if (S.beads) L.pearls.forEach((p, i) => { if (i % 9 === 4) g.push({ x: p.x, y: p.y, s: L.r * 0.4 }); });
  return `<div class="glints">${g.map(p => `<i class="glint" style="left:${px(p.x)};top:${px(p.y)};--g:${px(p.s)};--d:${f1(3 + rand() * 4)}s;--del:-${f1(rand() * 7)}s"></i>`).join('')}</div>`;
}

// Twitch отдаёт аватарки 70×70 — на шарике берём 300×300, чтобы не мылило
const bigAva = u => String(u || '').replace(/-profile_image-\d+x\d+\./, '-profile_image-300x300.');
const initials = nick => String(nick || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';

function ballHTML(L, S, ball, slot, i, fresh) {
  const r = L.r, str = r * 0.42, capH = r * 0.3, c = TreeKit.colorOf(ball);
  const rnd = mulberry(i * 97 + ball.nick.length * 13)();
  const amp = 1 + 4 * (S.swayPower / 100);
  const vars = [`left:${px(slot.x)}`, `top:${px(slot.y - r - capH - str)}`, `--r:${px(r)}`, `--str:${px(str)}`, `--cap:${px(capH)}`,
    `--c:${c}`, `--cl:${mix(c, 'w', 0.55)}`, `--cd:${mix(c, 'k', 0.62)}`,
    `--a:${f1(S.sway ? amp : 0)}deg`, `--d:${f1(2.6 + rnd * 1.6)}s`, `--del:-${f1(rnd * 4)}s`];
  if (fresh) vars.push(`--nd:${f1(fresh.delay)}s`);
  const pic = ball.avatar
    ? `<img src="${esc(bigAva(ball.avatar))}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('b'),{className:'ball__ini',textContent:this.dataset.ini}))" data-ini="${esc(initials(ball.nick))}">`
    : `<b class="ball__ini">${esc(initials(ball.nick))}</b>`;
  return `<div class="ball${fresh ? ' is-new' : ''}${S.names ? ' has-name' : ''}" data-id="${esc(ball.id)}" style="${vars.join(';')}">
    <div class="ball__drop"><div class="ball__swing">
      <i class="ball__str"></i><i class="ball__cap"></i>
      <div class="ball__glass"><div class="ball__pic">${pic}</div><i class="ball__glare"></i>${S.twinkle ? `<i class="glint glint--ball" style="--d:${f1(4 + rnd * 4)}s;--del:-${f1(rnd * 8)}s"></i>` : ''}</div>
      <span class="ball__name">${esc(ball.nick)}</span>
    </div></div></div>`;
}

function starHTML(L, S) {
  if (!S.star) return '';
  const R = L.starR, size = R * 2.2;
  return `<div class="star" style="left:${px(L.cx)};top:${px(L.top - R * 0.5)};--R:${px(R)}">
    <i class="star__rays"></i><i class="star__glow"></i>
    <svg width="${f1(size)}" height="${f1(size)}" viewBox="${f1(-size / 2)} ${f1(-size / 2)} ${f1(size)} ${f1(size)}">
      <defs><linearGradient id="s-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c4"/><stop offset=".45" stop-color="#ffcb3d"/><stop offset="1" stop-color="#c27a05"/></linearGradient></defs>
      <path d="${star5(0, 0, R, R * 0.44)}" fill="url(#s-g)" stroke="#fff3b8" stroke-width="${f1(R * 0.06)}" stroke-linejoin="round"/>
      <path d="${star5(0, 0, R * 0.55, R * 0.25)}" fill="#fff8d6" fill-opacity=".45"/>
    </svg>${S.twinkle ? `<i class="glint" style="left:${px(R * -0.35)};top:${px(R * -0.45)};--g:${px(R * 0.9)};--d:3.4s;--del:-1s"></i>` : ''}</div>`;
}

function snowHTML(L, S) {
  if (!S.snowfall) return '';
  const rand = mulberry(L.size.cap * 5 + 1);
  const n = 18 + L.size.tiers * 7;
  let h = '';
  for (let i = 0; i < n; i++) {
    const s = 3 + rand() * 5;
    h += `<i class="flake" style="left:${f1(rand() * 100)}%;--s:${px(s)};--fall:${px(L.stageH + 30)};--d:${f1(7 + rand() * 8)}s;--del:-${f1(rand() * 15)}s;--dx:${px((rand() - 0.5) * 60)};opacity:${f1(0.5 + rand() * 0.5)}"></i>`;
  }
  return `<div class="snow">${h}</div>`;
}

// ===================== сборка =====================
// Шарики с истёкшим сроком уже упали. У каждого своё место, чтобы при падении соседа никто не перескакивал.
function visibleBalls() {
  const { size, placed } = TreeKit.place(state.balls, state.settings);
  return { size, placed, balls: placed.map(p => p.ball) };
}

function applyPos() {
  const S = state.settings;
  // x — от левого края экрана; у ёлки, прижатой влево/вправо, это её левый/правый край, у центральной — середина
  const a = S.anchor === 'right' ? 1 : S.anchor === 'center' ? 0.5 : 0;
  spot.style.left = (S.x / 100 * 1920) + 'px';
  spot.style.bottom = (S.y / 100 * 1080) + 'px';
  spot.style.transformOrigin = `${a * 100}% 100%`;
  spot.style.transform = `translateX(${-a * 100}%) scale(${S.scale / 100})`;
}

function fitScreen() {
  screenEl.style.transform = `scale(${innerWidth / 1920})`;
}

// fresh: id → {delay} для шариков, которые прилетают с анимацией
function render(fresh, growFrom) {
  const S = state.settings;
  const { size, placed, balls } = visibleBalls();
  const L = TreeKit.layout(size.id);
  const swayA = S.sway ? 0.15 + 0.9 * (S.swayPower / 100) : 0;
  stage.style.width = L.W + 'px';
  stage.style.height = L.stageH + 'px';
  const taken = new Set(placed.map(p => p.slot));
  const empty = S.decor ? L.slots.filter((_, i) => !taken.has(i)) : [];
  stage.innerHTML = `
    <svg class="back" width="${L.W}" height="${L.stageH}"><ellipse cx="${L.cx}" cy="${L.stageH - 16}" rx="${f1(L.HW * 0.95)}" ry="${f1(L.r * 0.5)}" fill="#000" fill-opacity=".35" style="filter:blur(6px)"/></svg>
    <div class="tree${S.sway ? ' is-sway' : ''}" style="--ta:${f1(swayA)}deg;transform-origin:${px(L.cx)} ${px(L.base + L.trunkH * 0.6)}">
      ${bodySVG(L, S)}${emptySVG(L, empty)}
      ${tinselHTML(L, S)}${lightsHTML(L, S)}${glintsHTML(L, S)}
      <div class="balls">${placed.map(p => ballHTML(L, S, p.ball, L.slots[p.slot], p.slot, fresh && fresh[p.ball.id])).join('')}</div>
      ${starHTML(L, S)}
    </div>
    ${frontSVG(L, S)}${snowHTML(L, S)}`;
  if (growFrom) {
    stage.style.setProperty('--from', growFrom);
    stage.classList.remove('is-grow');
    void stage.offsetWidth;
    stage.classList.add('is-grow');
  }
  shownSize = size;
  applyPos();
  if (fresh) Object.entries(fresh).forEach(([id, f]) => {
    const b = balls.find(x => x.id === id);
    if (b) setTimeout(() => landed(b), (f.delay + 1.05) * 1000);
  });
}

// Шарик долетел: искры и плашка с ником
function landed(ball) {
  const el = stage.querySelector(`.ball[data-id="${CSS.escape(ball.id)}"] .ball__glass`);
  if (el) {
    const box = document.createElement('div');
    box.className = 'burst';
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, d = 50 + Math.random() * 60;
      box.insertAdjacentHTML('beforeend', `<i style="--x:${f1(Math.cos(a) * d)}px;--y:${f1(Math.sin(a) * d)}px;--del:${f1(Math.random() * 0.15)}s"></i>`);
    }
    el.appendChild(box);
    setTimeout(() => box.remove(), 1600);
  }
  if (state.settings.banner) banner(ball);
}

const bannerQ = [];
let bannerBusy = false;
function banner(ball) {
  bannerQ.push(ball);
  if (!bannerBusy) nextBanner();
}
function nextBanner() {
  const ball = bannerQ.shift();
  if (!ball) { bannerBusy = false; return; }
  bannerBusy = true;
  const S = state.settings;
  const reason = (TreeKit.REASONS.find(r => r[0] === ball.reason) || [])[1] || '';
  const text = esc(S.bannerText || TreeKit.DEFAULTS.bannerText).replace(/\{nick\}/g, `<b>${esc(ball.nick)}</b>`);
  const c = TreeKit.colorOf(ball);
  const el = document.createElement('div');
  el.className = 'banner';
  el.style.setProperty('--c', c);
  el.innerHTML = `<div class="banner__ava" style="--cl:${mix(c, 'w', 0.5)};--cd:${mix(c, 'k', 0.6)}">${ball.avatar ? `<img src="${esc(bigAva(ball.avatar))}" alt="" referrerpolicy="no-referrer">` : `<b>${esc(initials(ball.nick))}</b>`}</div>
    <div class="banner__txt"><div class="banner__main">${text}</div>${reason ? `<div class="banner__sub">${esc(reason)}</div>` : ''}</div>`;
  banners.appendChild(el);
  // над ёлкой, но не за краем экрана
  const sp = spot.getBoundingClientRect(), k = innerWidth / 1920;
  const bw = el.offsetWidth;
  const cxp = (sp.left + sp.width / 2) / k;
  el.style.left = Math.max(20, Math.min(1920 - bw - 20, cxp - bw / 2)) + 'px';
  el.style.top = Math.max(24, sp.top / k - el.offsetHeight - 10) + 'px';
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => { el.remove(); nextBanner(); }, 600); }, Math.max(3, S.bannerSec) * 1000);
}

// Раз в N секунд случайный шарик чуть приближается и показывает ник
let spotTimer = 0;
function spotlight() {
  clearTimeout(spotTimer);
  const sec = state.settings.spotlight;
  if (!sec) return;
  spotTimer = setTimeout(() => {
    const all = [...stage.querySelectorAll('.ball:not(.is-new)')];
    if (all.length) {
      const el = all[Math.floor(Math.random() * all.length)];
      el.classList.add('is-spot');
      setTimeout(() => el.classList.remove('is-spot'), 4500);
    }
    spotlight();
  }, sec * 1000);
}

// ===================== данные → экран =====================
const posKeys = ['x', 'y', 'scale'];
const keyOf = () => JSON.stringify([Object.entries(state.settings).filter(([k]) => !posKeys.includes(k)), visibleBalls().placed]);

function update(next, animate) {
  const prevSize = shownSize;
  state = next;
  const key = keyOf();
  if (key === lastKey) { applyPos(); return; }
  const prevSpot = lastKey ? JSON.parse(lastKey)[0].find(x => x[0] === 'spotlight') : null;
  lastKey = key;
  const { size, balls } = visibleBalls();
  // кого больше нет на ёлке (сняли в админке или вышел срок) — падают и бьются
  if (seen && animate) {
    const ids = new Set(balls.map(b => b.id));
    seen.forEach(id => { if (!ids.has(id)) shatter(id); });
  }
  let fresh = null;
  if (seen && animate) {
    const news = balls.filter(b => !seen.has(b.id));
    if (news.length && news.length <= 5) {
      fresh = {};
      const grows = prevSize && TreeKit.SIZES.indexOf(size) > TreeKit.SIZES.indexOf(prevSize);
      news.forEach((b, i) => { fresh[b.id] = { delay: (grows ? 1.3 : 0.1) + i * 2.4 }; });
    }
  }
  seen = new Set(balls.map(b => b.id));
  let grow = null;
  if (animate && prevSize && size !== prevSize) {
    grow = f1(TreeKit.layout(prevSize.id).stageH / TreeKit.layout(size.id).stageH * 1000) / 1000;
  }
  render(fresh, grow);
  expiryTimer();
  if (!prevSpot || prevSpot[1] !== state.settings.spotlight) spotlight();
}

// Срок вышел — перерисовка уронит шарик. Ждём ближайший срок (не дольше часа, таймеры дальше не точны).
let expTimer = 0;
function expiryTimer() {
  clearTimeout(expTimer);
  const now = Date.now();
  const next = Math.min(...state.balls.map(b => b.until).filter(t => t > now));
  if (isFinite(next)) expTimer = setTimeout(() => update(state, true), Math.min(next - now + 200, 3600e3));
}

// ===================== шарик падает и разбивается =====================
const fx = document.createElement('div');
fx.className = 'fx';
screenEl.appendChild(fx);
const rnd = (a, b) => a + Math.random() * (b - a);

function shatter(id) {
  const el = stage.querySelector(`.ball[data-id="${CSS.escape(id)}"]`);
  const glass = el && el.querySelector('.ball__glass');
  if (!glass) return;
  const k = innerWidth / 1920;
  const g = glass.getBoundingClientRect(), sp = spot.getBoundingClientRect();
  const D = g.width / k, r = D / 2;
  const x = (g.left + g.width / 2) / k, y = (g.top + g.height / 2) / k;
  const floor = Math.min(1080 - r * 0.6, sp.bottom / k - 6); // пол под ёлкой, но не за краем экрана
  const drop = Math.max(0, floor - r * 0.55 - y);
  const vars = ['--c', '--cl', '--cd'].map(v => `${v}:${el.style.getPropertyValue(v)}`).join(';');
  el.style.visibility = 'hidden';                           // перерисовка уберёт его совсем

  // 1. шарик дёргается на нитке, нитка рвётся, падает с поворотом
  const ball = document.createElement('div');
  ball.className = 'fall';
  ball.style.cssText = `left:${f1(x)}px;top:${f1(y)}px;--r:${f1(r)}px;${vars}`;
  const pic = glass.querySelector('.ball__pic');
  ball.innerHTML = `<i class="fall__cap"></i><div class="fall__glass">${pic ? pic.outerHTML : ''}<i class="ball__glare"></i></div>`;
  fx.appendChild(ball);
  const tilt = rnd(-1, 1);
  const shake = ball.animate([
    { transform: 'rotate(0)' }, { transform: 'rotate(9deg)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(0)' }],
    { duration: 520, easing: 'ease-in-out' });
  const fallMs = 380 + Math.sqrt(drop / 1000) * 620;
  const fall = ball.animate([
    { transform: 'translate(0, 0) rotate(0)' },
    { transform: `translate(${f1(tilt * 26)}px, ${f1(drop)}px) rotate(${f1(tilt * 70)}deg)` }],
    { duration: fallMs, delay: 560, easing: 'cubic-bezier(.5, 0, 1, .6)', fill: 'forwards' });
  fall.onfinish = () => { ball.remove(); boom(x + tilt * 26, floor, r, vars, pic); };
}

// 2. удар об пол: вспышка, осколки стекла, кусочки аватарки, блёстки
function boom(x, floor, r, vars, pic) {
  const box = document.createElement('div');
  box.className = 'shards';
  box.style.cssText = `left:${f1(x)}px;top:${f1(floor)}px;--r:${f1(r)}px;${vars}`;
  fx.appendChild(box);
  const fly = (node, dx, up, rot, ms, rest) => {
    box.appendChild(node);
    node.animate([
      { transform: 'translate(0, 0) rotate(0)', offset: 0 },
      { transform: `translate(${f1(dx * 0.55)}px, ${f1(-up)}px) rotate(${f1(rot * 0.5)}deg)`, offset: 0.42, easing: 'cubic-bezier(.35, 0, .65, 1)' },
      { transform: `translate(${f1(dx)}px, ${f1(rest)}px) rotate(${f1(rot)}deg)`, offset: 1 }],
      { duration: ms, easing: 'cubic-bezier(.2, .6, .4, 1)', fill: 'forwards' });
  };
  box.insertAdjacentHTML('beforeend', '<i class="shards__flash"></i>');
  // осколки стекла: неровные треугольники и четырёхугольники
  const n = Math.round(12 + r / 6);
  for (let i = 0; i < n; i++) {
    const s = rnd(0.22, 0.55) * r;
    const corners = Math.random() < 0.5 ? 3 : 4;
    const pts = Array.from({ length: corners }, (_, j) => {
      const ang = (j / corners) * Math.PI * 2 + rnd(-0.5, 0.5), d = rnd(0.55, 1);
      return `${f1(50 + Math.cos(ang) * 50 * d)}% ${f1(50 + Math.sin(ang) * 50 * d)}%`;
    }).join(',');
    const sh = document.createElement('i');
    sh.className = 'shard';
    sh.style.cssText = `width:${f1(s)}px;height:${f1(s)}px;margin:${f1(-s / 2)}px;clip-path:polygon(${pts});--sx:${f1(rnd(10, 90))}%;--sy:${f1(rnd(10, 90))}%`;
    const side = Math.random() < 0.5 ? -1 : 1;
    fly(sh, side * rnd(r * 0.4, r * 4.2), rnd(r * 0.6, r * 3), side * rnd(90, 540), rnd(650, 1050), rnd(-2, 4));
  }
  // аватарка ломается на клинья
  if (pic) {
    const parts = 5, off = rnd(0, Math.PI * 2);
    for (let i = 0; i < parts; i++) {
      const a0 = off + (i / parts) * Math.PI * 2, a1 = off + ((i + 1) / parts) * Math.PI * 2;
      const pts = ['50% 50%'];
      for (let t = 0; t <= 4; t++) { const a = a0 + (a1 - a0) * t / 4; pts.push(`${f1(50 + Math.cos(a) * 52)}% ${f1(50 + Math.sin(a) * 52)}%`); }
      const w = document.createElement('div');
      w.className = 'shard-pic';
      w.style.clipPath = `polygon(${pts.join(',')})`;
      w.innerHTML = pic.outerHTML;
      const mid = (a0 + a1) / 2;
      fly(w, Math.cos(mid) * rnd(r * 0.8, r * 2.2), rnd(r * 0.5, r * 1.6), rnd(-160, 160), rnd(700, 950), rnd(-r * 0.62, -r * 0.5));
    }
  }
  // блёстки
  for (let i = 0; i < 16; i++) {
    const sp = document.createElement('i');
    sp.className = 'spark';
    const a = rnd(Math.PI, Math.PI * 2), d = rnd(r * 0.6, r * 3.2);
    fly(sp, Math.cos(a) * d, -Math.sin(a) * d * 0.7, 0, rnd(400, 800), rnd(-1, 3));
  }
  box.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 3200, fill: 'forwards' }).onfinish = () => box.remove();
}

// Ненастоящие шарики для ?demo и предпросмотра
const DEMO_NICKS = ['Snegovik', 'kotik_42', 'MrsClaus', 'Elka_Palka', 'Mandarin', 'GrinchTV', 'olivie', 'Ded_Moroz', 'shampusik', 'zimniy_vecher',
  'Sneg_ok', 'Garlandia', 'pryanik', 'LedokolX', 'olen_rudolf', 'Svechka', 'Varezhka', 'Holodec', 'Fejerverk', 'Bengalka'];
const demoBalls = n => Array.from({ length: n }, (_, i) => ({ id: 'demo-' + i, nick: DEMO_NICKS[i % DEMO_NICKS.length] + (i >= DEMO_NICKS.length ? i : ''), avatar: '', reason: i % 3 ? 'donate' : 'wheel', color: '' }));

// ===================== предпросмотр в админке =====================
addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data) return;
  const d = e.data;
  if (d.type === 'tree:set') update({ settings: TreeKit.settings(d.settings), balls: d.balls || [] }, true);
  if (d.type === 'tree:test') {
    const n = state.balls.length;
    const b = { id: 'test-' + Date.now(), nick: d.nick || DEMO_NICKS[n % DEMO_NICKS.length], avatar: d.avatar || '', reason: d.reason || 'donate', color: d.color || '' };
    update({ settings: state.settings, balls: state.balls.concat(b) }, true);
  }
});

// Перетаскивание ёлки мышкой в предпросмотре — место уходит в админку
if (EMBED) {
  spot.addEventListener('pointerdown', e => {
    e.preventDefault();
    const k = innerWidth / 1920, S = state.settings;
    const x0 = e.clientX, y0 = e.clientY, sx = S.x, sy = S.y;
    spot.classList.add('is-drag');
    const move = ev => {
      S.x = Math.round(Math.max(0, Math.min(100, sx + (ev.clientX - x0) / k / 19.2)) * 2) / 2;
      S.y = Math.round(Math.max(-20, Math.min(80, sy - (ev.clientY - y0) / k / 10.8)) * 2) / 2;
      applyPos();
      parent.postMessage({ type: 'tree:pos', x: S.x, y: S.y }, location.origin);
    };
    const up = () => { spot.classList.remove('is-drag'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
}

// ===================== с сайта =====================
// Сайт и мост: побеждает тот, кто поменялся последним. Пока мост на связи, файл с сайта берём,
// только если он изменился (например, шарик повесили с телефона, где моста нет).
let siteKey = null;
async function load(animate) {
  try {
    const d = await hof.json('data/tree.json', { fresh: true });
    const k = JSON.stringify(d);
    const changed = siteKey !== null && k !== siteKey;
    siteKey = k;
    if (bridgeLive && !changed) return;
    update(TreeKit.read(d), animate);
  } catch (e) {
    console.warn('Нет data/tree.json, рисую пустую ёлку', e);
    if (!lastKey) update(state, false);
  }
}

function listenBridge() {
  if (qs.get('bridge') === '0' || typeof EventSource === 'undefined') return;
  const es = new EventSource(BRIDGE + '/api/tree/events');
  es.onmessage = e => {
    let d;
    try { d = JSON.parse(e.data); } catch (err) { return; }
    if (!d || !d.updatedAt) return; // мост ещё ни разу не получал ёлку — остаёмся на данных сайта
    bridgeLive = true;
    update({ settings: TreeKit.settings(d.settings), balls: TreeKit.read({ items: (d.balls || []).map(b => Object.assign({ kind: 'ball' }, b)) }).balls }, !!lastKey);
  };
  es.onerror = () => { bridgeLive = false; }; // EventSource переподключится сам, пока — сайт
}

// Свежая копия с сайта (мимо кэша) с другой VERSION — перезагружаемся с меткой в адресе, которой нет в кэше
async function checkVersion() {
  if (location.protocol === 'file:' || EMBED) return;
  try {
    const html = await (await fetch(location.pathname + '?t=' + Date.now(), { cache: 'no-store' })).text();
    const m = /const VERSION = '([^']+)'/.exec(html);
    if (!m || m[1] === VERSION) return;
    if (Date.now() - (+qs.get('_v') || 0) < 120000) return;
    qs.set('_v', Date.now());
    location.replace(location.pathname + '?' + qs.toString());
  } catch (e) { /* сайт недоступен — работаем на том, что есть */ }
}

// ===================== запуск =====================
fitScreen();
addEventListener('resize', fitScreen);
if (EMBED) {
  update(state, false);
  seen = null; // первые настоящие данные из админки ложатся без анимации
  lastKey = '';
  parent.postMessage({ type: 'tree:ready' }, location.origin);
} else if (DEMO) {
  update({ settings: state.settings, balls: demoBalls(DEMO) }, false);
} else {
  listenBridge();
  load(false);
  setInterval(() => load(true), 20000);
  checkVersion();
  setInterval(checkVersion, 5 * 60000);
}
})();
