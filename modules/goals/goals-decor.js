// Украшения страницы целей (раздел goals): стеклянные ёлочные шары и снеговик.
//   GoalsDecor.card(el, id) — украсить карточку категории (что где висит — CARDS)
//   GoalsDecor.snowmanSvg — картинка снеговика, её же ставит на лист goals-sheet.js
// Шары качаются и звенят по клику, снеговик по клику подпрыгивает и говорит фразу из PHRASES.
(function () {
  'use strict';
  const RED = '#ff3b47', GOLD = '#ffbf2e', GREEN = '#25c365', BLUE = '#3c9bff', PINK = '#ff62b4', VIOLET = '#a56bff', CYAN = '#28d3e6';
  const PHRASES = ['С наступающим!', 'Моя цель на 2027: не растаять', 'Бегать по утрам? Я пас, у меня ног нет', 'Пиши, я никому не скажу',
    'Руки прочь от морковки!', 'Спорим, половину забудешь к февралю?', 'Отпуск? Только не на юг', 'Холодная голова, горячие цели'];
  // Шар: цвет, узор, ширина, длина нитки и отступ от края (px)
  const CARDS = {
    money: [[PINK, 'flake', 34, 12, 20], [CYAN, 'band', 25, 34, 60], [GREEN, 'dots', 21, 8, 91]],
    study: [[RED, 'star', 33, 20, 22], [GOLD, 'dots', 23, 8, 62]],
    family: [[BLUE, 'flake', 32, 10, 20], [GOLD, 'star', 23, 34, 58]],
    travel: [[VIOLET, 'band', 34, 16, 22], [RED, 'dots', 23, 6, 63], [GREEN, 'flake', 25, 32, 92]],
    home: [[CYAN, 'star', 31, 12, 22], [PINK, 'band', 24, 30, 60]],
  };
  const HEAD = [[RED, 'flake', 62, 46, 6], [GOLD, 'band', 42, 122, 84], [BLUE, 'star', 50, 30, 140], [GREEN, 'dots', 36, 92, 206]];
  const HEAD_R = [[VIOLET, 'star', 58, 58, 10], [GREEN, 'flake', 44, 128, 86], [PINK, 'band', 52, 26, 142], [CYAN, 'dots', 34, 84, 210]];
  const SIDE = [[GREEN, 'band', 44, 330, 23], [RED, 'star', 34, 520, 55], [CYAN, 'flake', 34, 700, 1]];
  const SIDE_R = [[GOLD, 'flake', 44, 400, 23], [PINK, 'dots', 34, 590, 55], [BLUE, 'band', 34, 240, 1]];
  const END = [[RED, 'band', 42, 62, 18], [GREEN, 'star', 30, 14, 70]];
  const END_R = [[BLUE, 'flake', 42, 72, 18], [GOLD, 'dots', 30, 10, 70]];

  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  let n = 0;

  const PATTERNS = {
    flake: '<g stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".95">' + [0, 60, 120, 180, 240, 300]
      .map(a => `<path transform="rotate(${a} 32 48)" d="M32 48V32M27.5 34.5l4.5 4 4.5-4"/>`).join('') + '</g>',
    band: '<path d="M4.6 42q27.4 9 54.8 0v12q-27.4 9-54.8 0Z" fill="#fff" opacity=".28"/><path d="M4.6 42q27.4 9 54.8 0M4.6 54q27.4 9 54.8 0" stroke="#ffe59a" stroke-width="2.2" fill="none"/>' +
      '<path d="m7 47 5 6 5-3.5 5 6 5-3 5 3.5 5-3.5 5 3 5-6 5 3.5 5-6" stroke="#fff" stroke-width="2" fill="none" stroke-linejoin="round"/>',
    dots: '<g fill="#fff" opacity=".92"><circle cx="32" cy="48" r="4"/><circle cx="18" cy="43" r="3"/><circle cx="46" cy="43" r="3"/><circle cx="24" cy="60" r="3.2"/><circle cx="41" cy="60" r="3.2"/><circle cx="32" cy="33" r="2.8"/><circle cx="53" cy="54" r="2"/><circle cx="11" cy="54" r="2"/></g>',
    star: '<path d="m32 33 4.6 9.9 10.8 1.3-8 7.4 2.1 10.7L32 57l-9.5 5.3 2.1-10.7-8-7.4 10.8-1.3Z" fill="#fff3b8" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" opacity=".95"/>',
  };
  // Стекло: к середине прозрачнее, по краю густой цвет, сверху блик-окошко, снизу отражённый свет
  function bauble(color, pattern) {
    const id = 'gl-b' + (++n);
    return `<svg ${NS} viewBox="0 0 64 80" width="64" height="80"><defs>` +
      `<radialGradient id="${id}" cx=".46" cy=".42" r=".58"><stop offset="0" stop-color="${color}" stop-opacity=".5"/><stop offset=".62" stop-color="${color}" stop-opacity=".78"/><stop offset="1" stop-color="${color}"/></radialGradient>` +
      `<linearGradient id="${id}c"><stop offset="0" stop-color="#9a6612"/><stop offset=".42" stop-color="#fff2bd"/><stop offset="1" stop-color="#b87f1e"/></linearGradient></defs>` +
      `<circle cx="32" cy="7" r="3.6" fill="none" stroke="#ffe08a" stroke-width="2"/>` +
      `<circle cx="32" cy="48" r="28" fill="url(#${id})" stroke="#fff" stroke-opacity=".5"/>` + PATTERNS[pattern] +
      `<rect x="24.5" y="10.5" width="15" height="11" rx="2" fill="url(#${id}c)"/>` +
      `<path d="M11.5 46c.5-9.5 6-16.5 14-19.5 2.5-.8 3.6 1.8 1.5 3.2-6 3.7-9.5 9-10.7 16.5-.6 3-4.9 2.8-4.8-.2Z" fill="#fff" opacity=".85"/>` +
      `<path d="M21 70.5c10 5 22.5 1.5 29-9-3.5 11.5-18 17.5-29 9Z" fill="#fff" opacity=".45"/></svg>`;
  }

  const SNOWMAN = `<svg ${NS} viewBox="0 0 130 160" width="260" height="320"><defs>` +
    '<radialGradient id="gl-snow" cx=".38" cy=".3" r=".78"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#eef7ff"/><stop offset="1" stop-color="#b3d3f0"/></radialGradient>' +
    '<linearGradient id="gl-carrot"><stop offset="0" stop-color="#ff9d2e"/><stop offset="1" stop-color="#f0641e"/></linearGradient></defs>' +
    // рука слева держит бенгальский огонь
    '<g stroke="#7a4a24" stroke-width="4" stroke-linecap="round" fill="none"><path d="M36 92 13 74M20 79l-9 2"/></g><path d="M13 76 8 48" stroke="#8a8f9c" stroke-width="2" stroke-linecap="round"/>' +
    '<g class="sm-fire" stroke-linecap="round" stroke-width="2.2">' + [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => `<path transform="rotate(${a} 8 46)" d="M8 42v-${i % 2 ? 6 : 9}" stroke="${i % 2 ? '#ff8a3c' : '#ffd23f'}" transform-origin="8 46"/>`).join('') + '<circle cx="8" cy="46" r="3" fill="#fff6c9" stroke="none"/></g>' +
    // рука справа машет
    '<g class="sm-arm" stroke="#7a4a24" stroke-width="4" stroke-linecap="round" fill="none"><path d="M94 92 116 70M109 77l1-10M109 77l11 1"/></g>' +
    '<ellipse cx="65" cy="155" rx="42" ry="5" fill="#5f8fbd" opacity=".3"/>' +
    '<circle cx="65" cy="122" r="34" fill="url(#gl-snow)" stroke="#9cc3e6"/><circle cx="65" cy="88" r="26" fill="url(#gl-snow)" stroke="#9cc3e6"/>' +
    '<circle cx="65" cy="92" r="3.6" fill="#e8353d"/><circle cx="65" cy="107" r="3.8" fill="#23a455"/><circle cx="65" cy="123" r="4" fill="#2b7fe0"/>' +
    '<g class="sm-head"><circle cx="65" cy="54" r="22" fill="url(#gl-snow)" stroke="#9cc3e6"/>' +
    '<circle cx="51" cy="60" r="4.5" fill="#ff9db0" opacity=".75"/><circle cx="80" cy="60" r="4.5" fill="#ff9db0" opacity=".75"/>' +
    '<circle cx="57" cy="50" r="3.2" fill="#1e2433"/><circle cx="74" cy="50" r="3.2" fill="#1e2433"/><circle cx="58" cy="49" r="1.1" fill="#fff"/><circle cx="75" cy="49" r="1.1" fill="#fff"/>' +
    '<path d="M56 64q9 8 18 0" fill="none" stroke="#1e2433" stroke-width="2.4" stroke-linecap="round"/><path d="M64 53.5 88 58l-23.5 3.5Z" fill="url(#gl-carrot)" stroke="#c9500f" stroke-width=".8" stroke-linejoin="round"/>' +
    '<g transform="rotate(-9 65 34)"><path d="M48 34 50 10h30l2 24Z" fill="#6a35c9"/><path d="M50 10h30l.4 5H49.6Z" fill="#8a55e6"/><path d="M48.3 27h33.4l.4 7H47.9Z" fill="#ffc53d"/><rect x="39" y="32" width="52" height="6.5" rx="3.2" fill="#5426a8"/>' +
    '<path d="M74 28q7-9 12-4-2 7-12 4ZM74 28q1-10 8-10 1 7-8 10Z" fill="#23a455"/><circle cx="75" cy="28.5" r="3" fill="#e8353d"/></g></g>' +
    '<path d="M44 70q21 12 42 0l1.5 8q-22 13-45 0Z" fill="#e8353d"/><path d="m77 78 11 24-10 4-9-25Z" fill="#c9252f"/><path d="m50 73-1 9M59 76l-1 9M70 76.5l1 8.5M80 73l2 8M81 88l-9 3.5M84.5 95l-9.5 3.8" stroke="#fff" stroke-width="2.6"/></svg>';

  // ---------- звон стекла ----------
  let audio = null;
  function ding() {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t = audio.currentTime, base = [1047, 1175, 1319, 1568, 1760, 2093][Math.random() * 6 | 0];
      [[1, 0.09, 1.1], [2.76, 0.045, 0.6], [5.4, 0.02, 0.3]].forEach(([k, vol, len]) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = base * k;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g); g.connect(audio.destination);
        o.start(t); o.stop(t + len);
      });
    } catch (e) { /* без звука тоже весело */ }
  }

  // ---------- развесить ----------
  function hang(box, list, right) {
    list.forEach(([color, pattern, w, len, x]) => {
      const el = document.createElement('span');
      el.className = 'gl-hang';
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = `${right ? 'right' : 'left'}:${x}px;width:${w}px;--len:${len}px;--glow:${color};animation-delay:-${(Math.random() * 6).toFixed(1)}s;animation-duration:${(4 + Math.random() * 2.5).toFixed(1)}s`;
      el.innerHTML = '<i></i>' + bauble(color, pattern);
      box.append(el);
    });
  }
  function box(parent, cls, list, right, first) {
    const el = document.createElement('div');
    el.className = 'gl-deco ' + cls;
    hang(el, list, right);
    if (first) parent.prepend(el); else parent.append(el);
  }
  // Толчок как у маятника: плавно разгоняется, качается всё слабее и замирает. Складывается с обычным
  // покачиванием (composite: add), поэтому шар не дёргается ни в начале, ни в конце, ни при повторных кликах.
  const PUSH = 9, SWINGS = 4;   // наибольший угол в градусах и сколько раз качнётся туда-обратно
  function swing(el) {
    if (!el.animate || (el.swings || 0) >= 2) return;
    const len = parseFloat(el.style.getPropertyValue('--len')) + 40;
    const angle = PUSH * Math.min(1, 90 / len) * (Math.random() < 0.5 ? -1 : 1);   // длинная нитка: угол меньше, качается медленнее
    const frames = [];
    for (let i = 0; i <= 120; i++) {
      const t = i / 120, fade = Math.min(1, t * SWINGS * 2) * (1 - t) ** 2;
      frames.push({ transform: `rotate(${(angle * fade * Math.sin(t * SWINGS * 2 * Math.PI)).toFixed(3)}deg)` });
    }
    el.swings = (el.swings || 0) + 1;
    el.animate(frames, { duration: SWINGS * (1900 + Math.min(len, 700) * 2), composite: 'add' }).onfinish = () => { el.swings--; };
  }
  document.addEventListener('click', e => {
    const svg = e.target.closest && e.target.closest('.gl-hang svg');
    if (!svg) return;
    e.preventDefault();
    ding();
    if (!still) swing(svg.parentNode);
  });

  // ---------- снеговик ----------
  function snowman(card) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gl-snowman';
    b.setAttribute('aria-label', 'Снеговик');
    b.innerHTML = SNOWMAN + '<span class="gl-says" role="status"></span>';
    const says = b.querySelector('.gl-says');
    let i = 0, timer = 0;
    const talk = () => {
      says.textContent = PHRASES[i++ % PHRASES.length];
      b.classList.add('is-talking');
      clearTimeout(timer);
      timer = setTimeout(() => b.classList.remove('is-talking'), 3600);
    };
    b.addEventListener('click', () => {
      talk();
      const svg = b.querySelector('svg');
      if (!still && svg.animate) svg.animate([
        { transform: 'none' }, { transform: 'scale(1.12, .84)', offset: .15 }, { transform: 'translateY(-26px) scale(.94, 1.08) rotate(-5deg)', offset: .45 },
        { transform: 'scale(1.1, .88)', offset: .75 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
    });
    card.append(b);
    if (!snowman.greeted) { snowman.greeted = true; setTimeout(talk, 1800); }   // здоровается сам, один раз
  }

  box(document.body, 'gl-deco--side', SIDE);
  box(document.body, 'gl-deco--side gl-deco--right', SIDE_R, true);
  const head = document.querySelector('.goals-page .header'), end = document.querySelector('.gl-end');
  box(head, 'gl-deco--head', HEAD);
  box(head, 'gl-deco--head', HEAD_R, true);
  box(end, 'gl-deco--end', END);
  box(end, 'gl-deco--end', END_R, true);

  window.GoalsDecor = {
    snowmanSvg: SNOWMAN,
    card(el, id) {
      if (CARDS[id]) box(el, 'gl-deco--card', CARDS[id], true);
      if (id === 'work') snowman(el);
    },
  };
})();
