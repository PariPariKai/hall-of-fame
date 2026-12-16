// Генератор новогодней шапки для аватарки главной: modules/home/santa-hat.svg (с анимацией)
// и modules/home/santa-hat-still.svg (без движения — для тех, у кого в системе «уменьшить движение»).
// Запуск из корня сайта:  node tools/santa-hat.mjs
//
// Как устроена анимация (так делают idle персонажей в 2D-играх — Spine, Unity 2D Animation):
//  - шапка — ОДИН контур, а не склеенные куски, поэтому части не наезжают друг на друга;
//  - в свисающем кончике «кость» от сгиба колпака (PIVOT); у каждой точки контура свой вес w:
//    0 — точка стоит на месте (колпак), 1 — двигается вместе с костью (кончик). Промежуточные веса
//    дают плавный изгиб ткани на сгибе;
//  - поверх — принципы анимации: сжатие-растяжение с сохранением объёма (sx = 1/sy),
//    запаздывание (кончик отстаёт от шапки, помпон — от кончика), плавные разгоны и торможения.
// Кадры считаются здесь и вписываются в SVG как <animate> — браузер плавно переходит между ними.

import { writeFileSync } from 'node:fs';

const DUR = 3.2;      // секунд на один цикл
const FRAMES = 64;    // кадров на цикл (между ними браузер интерполирует)
const PIVOT = [86, 14];        // сгиб колпака — корень кости кончика
const BASE = [59, 80];         // центр меха: отсюда шапка качается и «дышит»

// Движение по времени t ∈ [0, 1)
const TAU = Math.PI * 2;
const sway   = t => 2.2 * Math.sin(TAU * t);                    // наклон всей шапки, градусы
const breath = t => 1 + 0.018 * Math.cos(2 * TAU * t);          // вытягивание: в середине размаха тянется, в крайних точках оседает
const tipAng = t => 9 * Math.sin(TAU * (t - 0.12));             // кость кончика: тот же ритм, но с опозданием
const tipStr = t => 0.035 * Math.cos(2 * TAU * (t - 0.12));     // кончик тянется на скорости и сжимается на развороте
const pomAng = t => 9 * Math.sin(TAU * (t - 0.19));             // помпон опаздывает ещё сильнее

// Контур шапки: [x, y, w]. Порядок — как в path: M, потом тройки C.
const HAT = {
  M: [14, 78, 0],
  C: [
    [[10, 46, 0], [30, 16, 0], [64, 11, 0]],              // левый бок до макушки
    [[84, 8, 0.08], [110, 21, 0.7], [116, 44, 1]],        // верх кончика до самого конца
    [[109, 40, 1], [101, 40, 0.8], [95, 45, 0.45]],       // низ кончика обратно к складке
    [[97, 56, 0.15], [100, 66, 0], [102, 78, 0]],         // правый бок вниз к меху
  ],
};
// Тень внутри кончика (обрезается по контуру шапки)
const FOLD = {
  M: [74, 12, 0.05],
  C: [
    [[92, 14, 0.25], [106, 25, 0.7], [113, 41, 1]],
    [[105, 38, 0.95], [98, 40, 0.75], [95, 45, 0.45]],
    [[92, 32, 0.3], [86, 21, 0.15], [74, 12, 0.05]],
  ],
};
const POM = [117, 49];

const r2 = n => Math.round(n * 100) / 100;
function skin([x, y, w], ang, str) {
  const a = ang * w * Math.PI / 180, k = 1 + str * w;
  const dx = (x - PIVOT[0]) * k, dy = (y - PIVOT[1]) * k;
  return [PIVOT[0] + dx * Math.cos(a) - dy * Math.sin(a), PIVOT[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}
function pathD(shape, ang, str) {
  const p = pt => skin(pt, ang, str).map(r2).join(' ');
  return `M${p(shape.M)} ` + shape.C.map(c => 'C' + c.map(p).join(' ')).join(' ') + 'Z';
}

const ts = Array.from({ length: FRAMES + 1 }, (_, i) => (i % FRAMES) / FRAMES); // последний кадр = первый, цикл без рывка
const anim = (attr, vals, extra = '') =>
  `<animate${extra} attributeName="${attr}" dur="${DUR}s" repeatCount="indefinite" values="${vals.join(';')}"/>`;
const animT = (type, vals) =>
  `<animateTransform attributeName="transform" type="${type}" dur="${DUR}s" repeatCount="indefinite" values="${vals.join(';')}"/>`;

function build(still) {
  const hatD = pathD(HAT, 0, 0), foldD = pathD(FOLD, 0, 0);
  const A = !still;
  const hatAnim = A ? anim('d', ts.map(t => pathD(HAT, tipAng(t), tipStr(t)))) : '';
  const foldAnim = A ? anim('d', ts.map(t => pathD(FOLD, tipAng(t), tipStr(t)))) : '';
  const pomAnim = A ? animT('translate', ts.map(t => {
    const [x, y] = skin([...POM, 1], pomAng(t), tipStr(t));
    return `${r2(x - POM[0])} ${r2(y - POM[1])}`;
  })) : '';
  const swayAnim = A ? animT('rotate', ts.map(t => `${r2(sway(t))} ${BASE[0]} ${BASE[1]}`)) : '';
  const breathAnim = A ? animT('scale', ts.map(t => { const sy = breath(t); return `${r2(1 / sy * 1000) / 1000} ${r2(sy * 1000) / 1000}`; })) : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 100">
  <!-- Сгенерировано tools/santa-hat.mjs — правь генератор, а не этот файл. ${still ? 'Неподвижная версия.' : 'Idle-анимация: дыхание, покачивание, изгиб кончика, помпон с опозданием.'} -->
  <defs>
    <linearGradient id="red" gradientUnits="userSpaceOnUse" x1="10" y1="20" x2="120" y2="60">
      <stop offset="0" stop-color="#f0434e"/><stop offset="0.55" stop-color="#d42532"/><stop offset="1" stop-color="#9c1220"/>
    </linearGradient>
    <radialGradient id="fluff" cx="0.4" cy="0.35" r="0.7">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.7" stop-color="#eef5fb"/><stop offset="1" stop-color="#c9dbe9"/>
    </radialGradient>
    <clipPath id="hatClip"><path d="${hatD}">${hatAnim}</path></clipPath>
  </defs>
  <g>${swayAnim}
  <g transform="translate(${BASE[0]} ${BASE[1]})"><g>${breathAnim}<g transform="translate(${-BASE[0]} ${-BASE[1]})">
    <!-- колпак вместе с кончиком: один контур -->
    <path d="${hatD}" fill="url(#red)">${hatAnim}</path>
    <path d="M26 62 C26 44 38 26 58 19" fill="none" stroke="#ff8a8f" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>
    <g clip-path="url(#hatClip)"><path d="${foldD}" fill="#8a0d1a" fill-opacity=".45">${foldAnim}</path></g>
    <!-- помпон -->
    <g>${pomAnim}
      <circle cx="${POM[0]}" cy="${POM[1]}" r="12" fill="url(#fluff)"/>
      <circle cx="112" cy="44" r="3.5" fill="#fff"/>
    </g>
    <!-- мех по низу -->
    <path d="M8 82 Q58 66 110 78" fill="none" stroke="#c9dbe9" stroke-width="19" stroke-linecap="round"/>
    <path d="M8 80 Q58 64 110 76" fill="none" stroke="#f7fbff" stroke-width="16" stroke-linecap="round"/>
    <g fill="#f7fbff">
      <circle cx="12" cy="73" r="5"/><circle cx="24" cy="69" r="5.5"/><circle cx="37" cy="66" r="5"/><circle cx="50" cy="64.5" r="5.5"/>
      <circle cx="63" cy="64.5" r="5"/><circle cx="76" cy="65.5" r="5.5"/><circle cx="89" cy="68" r="5"/><circle cx="101" cy="71" r="5.5"/>
    </g>
    <g fill="#e6f0f8">
      <circle cx="16" cy="89" r="4.5"/><circle cx="30" cy="85.5" r="5"/><circle cx="45" cy="83" r="4.5"/><circle cx="60" cy="82" r="5"/>
      <circle cx="75" cy="82.5" r="4.5"/><circle cx="90" cy="84.5" r="5"/><circle cx="104" cy="87" r="4.5"/>
    </g>
  </g></g></g>
  </g>
</svg>
`;
}

writeFileSync(new URL('../modules/home/santa-hat.svg', import.meta.url), build(false));
writeFileSync(new URL('../modules/home/santa-hat-still.svg', import.meta.url), build(true));
console.log('santa-hat.svg и santa-hat-still.svg готовы');
