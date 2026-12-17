// Код страницы prices.html (раздел prices). Подключается из prices.html.
// Товары — data/prices.json: title, price (число = рубли, иначе текст как есть, например x2), icon, tagline,
// perks (строка = плюс, «Заголовок: пояснение»), details (строка = пункт под кнопкой «Все условия»), how (как заказать),
// tiers (тарифы, строка = «Название: цена: подпись»; *Название = «Выгоднее всего», !Название = тяжёлый),
// look (оформление плашки: ny — новогодний ивент), addon_to (id товара: эта плашка прилепляется под него как дополнение),
// scheme (картинка-пояснение: movie — вечер кино, outbid — лесенка «перебить», series — что влезает в вечер, game — подарок в зачёт тарифа, mute — ползунок-калькулятор мута), active.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const truthy = s => /^(true|yes|1|да)$/i.test(String(s || '').trim());
const shown = it => String(it.active || '').trim() === '' || truthy(it.active);
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const rub = n => Number(n).toLocaleString('ru-RU') + ' ₽';
const ic = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const priceNum = it => { const s = String(it.price || '').replace(/\s/g, ''); return /^\d+$/.test(s) ? Number(s) : null; };
// «1200» → «1 200 ₽», «от 1200» → «от 1 200 ₽», «x2» — как есть
function priceLabel(v) {
  const s = String(v || '').trim();
  if (/^\d[\d\s]*$/.test(s)) return rub(s.replace(/\s/g, ''));
  const m = s.match(/^(\D*\s)(\d[\d\s]*)$/);
  return m ? esc(m[1]) + rub(m[2].replace(/\s/g, '')) : esc(s);
}

// Тарифы: строка «Название: цена: подпись». Перед названием * = «Выгоднее всего», ! = тяжёлый (красный, «не рофл»)
const tiersOf = it => lines(it.tiers).map(l => {
  const [raw, price, note] = l.split(':').map(x => x.trim());
  const mark = /^[*!]/.test(raw || '') ? raw[0] : '';
  return { name: (raw || '').replace(/^[*!]\s*/, ''), price: price || '', note: note || '', best: mark === '*', heavy: mark === '!' };
});
// Тарифы: карточки в ряд, помеченная * — «Выгоднее всего» (на ней держится вся приманка)
function tiersHTML(it) {
  const rows = tiersOf(it);
  if (!rows.length) return '';
  return `<ol class="tiers">${rows.map((t, i) => `
    <li class="tier${t.best ? ' is-best' : ''}${t.heavy ? ' is-heavy' : ''}">
      ${t.best ? '<span class="tier__badge">Выгоднее всего</span>' : ''}
      <span class="tier__name">${esc(t.name)}</span>
      <span class="tier__price">${priceLabel(t.price)}</span>
      ${t.note ? `<span class="tier__note">${esc(t.note)}</span>` : ''}
    </li>`).join('')}</ol>`;
}

function perksHTML(it) {
  const items = lines(it.perks).map(l => {
    const i = l.indexOf(':');
    const head = i > 0 ? l.slice(0, i).trim() : l, text = i > 0 ? l.slice(i + 1).trim() : '';
    return `<li>${ic('check')}<div><b>${esc(head)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div></li>`;
  });
  return items.length ? `<ul class="perks">${items.join('')}</ul>` : '';
}

// ===== Смайлы для лесенки: с каждым перебиванием улыбка злее (свои SVG — эмодзи на разных устройствах разные) =====
const INK = '#5B3A00';
const FACE_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <radialGradient id="pf-skin" cx="40%" cy="32%" r="72%"><stop offset="0" stop-color="#FFF3A0"/><stop offset=".55" stop-color="#FFD43B"/><stop offset="1" stop-color="#EFA300"/></radialGradient>
  <radialGradient id="pf-evil" cx="40%" cy="32%" r="72%"><stop offset="0" stop-color="#FFC27A"/><stop offset=".55" stop-color="#FF7A2E"/><stop offset="1" stop-color="#C8380C"/></radialGradient>
</defs></svg>`;
const FACES = [
  // 0. рулетка: просто доволен
  `<circle cx="32" cy="32" r="29" fill="url(#pf-skin)" stroke="#C78500" stroke-width="1.5"/>
   <ellipse cx="23" cy="26" rx="3.2" ry="4.6" fill="${INK}"/><ellipse cx="41" cy="26" rx="3.2" ry="4.6" fill="${INK}"/>
   <path d="M20 40 Q32 49 44 40" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`,
  // 1. первый заказ: ухмылка, бровь вверх
  `<circle cx="32" cy="32" r="29" fill="url(#pf-skin)" stroke="#C78500" stroke-width="1.5"/>
   <path d="M16 21 Q22 18.5 28 20.5M36 17 Q42 13.5 48 16.5" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
   <path d="M18 27.5 Q23.5 24 29 27.5 Q23.5 30.5 18 27.5Z M35 27.5 Q40.5 24 46 27.5 Q40.5 30.5 35 27.5Z" fill="${INK}"/>
   <path d="M23 43 Q35 46 45 36" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>`,
  // 2. перебил: брови домиком вниз, оскал
  `<circle cx="32" cy="32" r="29" fill="url(#pf-skin)" stroke="#C78500" stroke-width="1.5"/>
   <path d="M15 19 L28 24.5M49 19 L36 24.5" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
   <path d="M18 28 Q23.5 25.5 29 28.5 Q23.5 31 18 28Z M35 28.5 Q40.5 25.5 46 28 Q40.5 31 35 28.5Z" fill="${INK}"/>
   <path d="M16 37 Q32 54 48 37 Q32 44 16 37Z" fill="#fff" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
   <path d="M24 39.6 V45.6M32 40.5 V47.5M40 39.6 V45.6" stroke="${INK}" stroke-width="1.6"/>`,
  // 3. перебил ещё: рожки, щёлочки, улыбка до ушей
  `<path d="M15 16 L9 2 L25 10Z M49 16 L55 2 L39 10Z" fill="#9B1C1C" stroke="#5E0B0B" stroke-width="1.5" stroke-linejoin="round"/>
   <circle cx="32" cy="33" r="28" fill="url(#pf-evil)" stroke="#8E2A06" stroke-width="1.5"/>
   <path d="M13 18 L29 26M51 18 L35 26" fill="none" stroke="#3A0D00" stroke-width="3.6" stroke-linecap="round"/>
   <path d="M17 28.5 Q23.5 27 29.5 30.5 Q23 32 17 28.5Z M34.5 30.5 Q40.5 27 47 28.5 Q41 32 34.5 30.5Z" fill="#3A0D00"/>
   <path d="M10 36 Q32 64 54 36 Q32 47 10 36Z" fill="#fff" stroke="#3A0D00" stroke-width="2.4" stroke-linejoin="round"/>
   <path d="M11.5 37.5 Q32 56 52.5 37.5" fill="none" stroke="#3A0D00" stroke-width="1.4"/>
   <path d="M18 39 V44.3M25 40.5 V47M32 41 V48M39 40.5 V47M46 39 V44.3" stroke="#3A0D00" stroke-width="1.5"/>`,
];
const face = i => `<svg class="step__face" viewBox="0 0 64 64" aria-hidden="true">${FACES[Math.min(i, FACES.length - 1)]}</svg>`;

// ===== Схемы-пояснения =====
// Лесенка «перебить»: каждый следующий выше, дороже и злее. Рулетку отменяют, платные фильмы не сгорают — переезжают на следующий сеанс
function outbidScheme(it, all) {
  const film = all.find(x => String(x.scheme).trim() === 'movie');
  const p = (film && priceNum(film)) || 1000;
  const steps = [
    { label: 'Рулетка', film: 'Фильм из рулетки', price: 'бесплатно', note: 'выпал вчера', stamp: 'Отменён' },
    { label: 'Заказ', film: 'Терминатор', price: rub(p), note: 'отменяет рулетку', stamp: 'Переехал', moved: true },
    { label: 'Перебил', film: 'Чужой', price: rub(p * 2), note: 'x2 от Терминатора', stamp: 'Переехал', moved: true },
    { label: 'Перебил ещё', film: 'Твой фильм?', price: rub(p * 4), note: 'x2 от Чужого' },
  ];
  const ladder = steps.map((s, i) => `
    <li class="step${i === steps.length - 1 ? ' is-top' : ''}${s.moved ? ' is-moved' : ''}" style="--i:${i}">
      ${face(i)}
      <span class="step__label">${s.label}</span>
      <span class="step__film">${esc(s.film)}</span>
      <span class="step__price">${s.price}</span>
      <span class="step__note">${s.note}</span>
      ${s.stamp ? `<span class="step__stamp">${s.stamp}</span>` : ''}
    </li>`).join('');
  return `
  <div class="scheme">
    <div class="scheme__block">
      <h3 class="scheme__title">${ic('swords')}Как это выглядит</h3>
      <p class="scheme__lead">Каждый следующий платит <b>x2</b> от прошлого заказа и забирает сегодняшний вечер. И улыбается всё шире.</p>
      <ol class="ladder">${ladder}</ol>
      <p class="ladder__after">${ic('refresh')}<span>Терминатор и Чужой не сгорели: едут на следующие киносеансы. Там их снова можно перебить, так у фильма заводится своя сюжетная арка.</span></p>
    </div>
  </div>`;
}

// Вечер кино: до старта фильма / фильм уже идёт
function movieScheme(it) {
  const p = priceNum(it) || 1000;
  return `
  <div class="scheme">
    <div class="scheme__block">
      <h3 class="scheme__title">${ic('clock')}Вечер кино</h3>
      <div class="evening">
        <div class="evening__part is-before">
          <div class="evening__head">Фильм ещё не начался</div>
          <ul>
            <li>${ic('check')}<span>Заказ за <b>${rub(p)}</b> отменяет рулетку</span></li>
            <li>${ic('swords')}<span>Тебя могут перебить за <b>x2</b>. Тогда твой фильм переедет на следующий сеанс</span></li>
          </ul>
        </div>
        <div class="evening__start">${ic('play')}<span>Старт фильма</span></div>
        <div class="evening__part is-after">
          <div class="evening__head">Фильм уже идёт</div>
          <ul>
            <li class="is-no">${ic('x')}<span>Перебить нельзя, фильм из рулетки тоже не отменить</span></li>
            <li>${ic('check')}<span>Заказ за <b>${rub(p)}</b> смотрим сразу после. Два фильма за стрим</span></li>
            <li class="is-soft">${ic('hourglass')}<span>Уже поздно? Стример может перенести его на следующий стрим</span></li>
          </ul>
        </div>
      </div>
    </div>
  </div>`;
}
// Сериал: что влезает в вечер (~3 часа) — серии разной длины, вечер один
function seriesScheme() {
  const kinds = [
    { name: 'Аниме', len: '~20 мин', n: 9, count: '~9 серий' },
    { name: 'Дунхуа', len: '35-45 мин', n: 4, count: '~4 серии' },
    { name: 'Сериал', len: '1-1.5 ч', n: 3, count: '2-3 серии' },
  ];
  return `
  <div class="scheme">
    <div class="scheme__block">
      <h3 class="scheme__title">${ic('clock')}Что влезает в вечер</h3>
      <p class="scheme__lead">Вечер это примерно <b>3 часа</b>. Сколько серий, зависит от их длины.</p>
      <ul class="fill">${kinds.map((k, i) => `
        <li class="fill__row" style="--i:${i}">
          <span class="fill__name"><b>${k.name}</b><span>${k.len}</span></span>
          <span class="fill__bar">${'<i></i>'.repeat(k.n)}</span>
          <span class="fill__count">${k.count}</span>
        </li>`).join('')}</ul>
    </div>
  </div>`;
}
// Игра: подарок засчитывается в тариф — шкала до самого дорогого тарифа, подарок + доплата до следующей отметки
function gameScheme(it) {
  const t = tiersOf(it).map(x => ({ ...x, n: Number(String(x.price).replace(/\s/g, '')) })).filter(x => x.n > 0);
  if (t.length < 2) return '';
  const max = t[t.length - 1].n, goal = t[1];
  const gift = Math.round((t[0].n + goal.n) / 2 / 100) * 100, top = goal.n - gift;
  const pct = n => (n / max * 100).toFixed(2) + '%';
  return `
  <div class="scheme">
    <div class="scheme__block">
      <h3 class="scheme__title">${ic('gem')}Подарок в зачёт</h3>
      <p class="scheme__lead">Игры нет у меня в Steam? Подари её или задонать стоимость. Эта сумма идёт в тариф, <b>разницу доплачиваешь</b>.</p>
      <div class="gift">
        <div class="gift__track">
          <span class="gift__fill" style="width:${pct(gift)}"></span>
          <span class="gift__top" style="left:${pct(gift)};width:${pct(top)}"></span>
          ${t.map((x, i) => `<span class="gift__mark${x === goal ? ' is-goal' : ''}${i === t.length - 1 ? ' is-end' : ''}" style="left:${pct(x.n)}"><b>${rub(x.n)}</b><span>${esc(x.name)}</span></span>`).join('')}
        </div>
        <div class="gift__legend">
          <span class="gift__key is-gift">Подарок за ${rub(gift)}</span>
          <span class="gift__plus">+</span>
          <span class="gift__key is-top">доплата ${rub(top)}</span>
          <span class="gift__plus">=</span>
          <span class="gift__key is-goal">${esc(goal.name)}</span>
        </div>
      </div>
    </div>
  </div>`;
}
// ===== Мут: ползунок-калькулятор =====
// Пакеты берутся из тарифов: «Минута», «10 минут», «1 час»… Тариф без минут (!До конца стрима) — последняя точка.
// Шаги: 1…10 минут по одной, дальше по 10 до 2 часов, последняя точка — до конца стрима.
const MUTE_STEPS = [...Array.from({ length: 10 }, (_, i) => i + 1), ...Array.from({ length: 11 }, (_, i) => 20 + i * 10), 'stream'];
function tierMinutes(name) {
  const n = parseInt(name, 10);
  if (/час/i.test(name)) return (n || 1) * 60;
  if (/мин/i.test(name)) return n || 1;
  return 0;
}
function muteModel(it) {
  const tiers = tiersOf(it).map(t => ({ ...t, n: Number(String(t.price).replace(/\s/g, '')), m: tierMinutes(t.name) }));
  const packs = tiers.filter(t => t.m > 0 && t.n > 0);
  const whole = tiers.find(t => !t.m && t.n > 0);
  if (!packs.length) return null;
  const rate = (packs.find(t => t.m === 1) || { n: Math.round(packs[0].n / packs[0].m) }).n;
  const top = Math.max(...packs.map(t => t.m));
  // до самого большого пакета: дешевле всего собрать из пакетов, а если пакет побольше стоит не дороже — считаем по нему
  const best = [0];
  for (let m = 1; m <= top; m++) best[m] = Math.min(...packs.filter(t => t.m <= m).map(t => best[m - t.m] + t.n), best[m - 1] + rate);
  for (let m = top - 1; m >= 1; m--) best[m] = Math.min(best[m], best[m + 1]);
  // дольше самого большого пакета скидок нет: каждая минута сверху по базовой цене
  const cost = m => m <= top ? best[m] : best[top] + (m - top) * rate;
  return { cost, rate, whole };
}
const fmtMin = m => m < 60 ? `${m} мин` : m % 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : (m / 60 === 1 ? '1 час' : `${m / 60} часа`);
function muteScheme(it) {
  const model = muteModel(it);
  if (!model) return '';
  const last = MUTE_STEPS.length - 1;
  const steps = model.whole ? MUTE_STEPS : MUTE_STEPS.slice(0, -1);
  const tick = (i, label, minor) => `<span class="calc__tick${minor ? ' is-minor' : ''}" style="left:${(i / (steps.length - 1) * 100).toFixed(2)}%">${label}</span>`;
  return `
  <div class="scheme">
    <div class="scheme__block calc" data-mute>
      <h3 class="scheme__title">${ic('sliders')}Посчитай мут</h3>
      <div class="calc__out" aria-live="polite">
        <span class="calc__time"></span>
        <span class="calc__price"></span>
        <span class="calc__note"></span>
      </div>
      <input class="calc__range" type="range" min="0" max="${steps.length - 1}" step="1" value="9" aria-label="Время мута">
      <div class="calc__ticks">${tick(0, '1 мин')}${tick(9, '10 мин')}${tick(11, '30', true)}${tick(14, '1 ч')}${tick(20, '2 ч', true)}${model.whole ? tick(steps.length - 1, 'стрим') : ''}</div>
      <p class="calc__msg">В донате: <code></code></p>
    </div>
  </div>`;
}
function bindMute(box, items) {
  box.querySelectorAll('[data-mute]').forEach(el => {
    const it = items.find(x => x.id === el.closest('.good').id);
    const model = it && muteModel(it);
    if (!model) return;
    const steps = model.whole ? MUTE_STEPS : MUTE_STEPS.slice(0, -1);
    const range = el.querySelector('.calc__range');
    const $o = c => el.querySelector(c);
    const show = () => {
      const i = Number(range.value), step = steps[i];
      range.style.setProperty('--p', (i / (steps.length - 1) * 100) + '%');
      if (step === 'stream') {
        el.classList.add('is-whole');
        $o('.calc__time').textContent = 'До конца стрима';
        $o('.calc__price').textContent = rub(model.whole.n);
        $o('.calc__note').textContent = model.whole.note || '';
        $o('.calc__msg code').textContent = 'мут @ник до конца стрима';
        range.setAttribute('aria-valuetext', 'До конца стрима, ' + rub(model.whole.n));
        return;
      }
      el.classList.remove('is-whole');
      const price = model.cost(step);
      // если за те же деньги можно дольше — подсказываем
      const more = steps.slice(i + 1).filter(x => x !== 'stream' && model.cost(x) === price).pop();
      $o('.calc__time').textContent = fmtMin(step);
      $o('.calc__price').textContent = rub(price);
      $o('.calc__note').textContent = more ? `За те же деньги можно ${fmtMin(more)}`
        : step > 1 ? `${(Math.round(price / step * 10) / 10).toLocaleString('ru-RU')} ₽ за минуту` : '';
      $o('.calc__msg code').textContent = `мут @ник ${step} мин`;
      range.setAttribute('aria-valuetext', fmtMin(step) + ', ' + rub(price));
    };
    range.addEventListener('input', show);
    show();
  });
}
const SCHEMES = { movie: movieScheme, outbid: outbidScheme, series: seriesScheme, game: gameScheme, mute: muteScheme };

// Товар — плашка: шапка (иконка, название, цена) — кнопка, по клику раскрывается всё остальное
// Оформление плашки (поле look): ny — новогодний ивент, гирлянда по верху и метка над названием
const LOOKS = {
  ny: {
    id: 'ny', chip: 'Новогодний ивент',
    decor: `<span class="ny-lights" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--n:${i}"></i>`).join('')}</span>`,
  },
};
function goodHTML(it, idx, all, addon) {
  const donate = String(it.donate_url || '').trim() || (window.siteProfile && siteProfile.donateUrl) || '';
  const details = lines(it.details);
  const scheme = SCHEMES[String(it.scheme || '').trim()];
  const moreId = 'more-' + idx, bodyId = 'good-' + idx;
  const look = LOOKS[String(it.look || '').trim()];
  return `
  <article class="good${addon ? ' good--addon' : ''}${look ? ' good--' + look.id : ''}" id="${esc(it.id || bodyId)}">
    ${look ? look.decor : ''}
    <button type="button" class="good__top" aria-expanded="false" aria-controls="${bodyId}">
      <span class="good__icon">${ic(it.icon || 'coins')}</span>
      <span class="good__name">
        ${look && look.chip ? `<span class="good__chip">${look.chip}</span>` : ''}
        <span class="good__title">${esc(it.title || '')}</span>
        ${it.tagline ? `<span class="good__tagline">${esc(it.tagline)}</span>` : ''}
      </span>
      <span class="good__price">${priceLabel(it.price)}</span>
      <span class="good__caret">${ic('chevron')}</span>
    </button>
    <div class="good__body" id="${bodyId}"><div class="good__inner">
      ${tiersHTML(it)}
      ${perksHTML(it)}
      ${scheme ? scheme(it, all) : ''}
      <div class="good__foot">
        ${donate ? `<a class="btn btn--solid" href="${esc(donate)}" target="_blank" rel="noopener">${ic('coins')}Задонатить</a>` : ''}
        ${details.length ? `<button type="button" class="btn btn--ghost more-btn" aria-expanded="false" aria-controls="${moreId}">${ic('chevron')}Все условия</button>` : ''}
        ${it.how ? `<span class="good__how">${esc(it.how)}</span>` : ''}
      </div>
      ${details.length ? `<ol class="more" id="${moreId}" hidden>${details.map(d => `<li>${esc(d)}</li>`).join('')}</ol>` : ''}
    </div></div>
  </article>`;
}
function setOpen(card, open) {
  card.classList.toggle('is-open', open);
  card.querySelector('.good__top').setAttribute('aria-expanded', String(open));
}

// Лесенка проигрывается, когда доезжает до экрана (без анимаций — сразу итог)
function animate() {
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !('IntersectionObserver' in window)) return;
  document.querySelectorAll('.ladder').forEach(l => {
    l.classList.add('is-armed');
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      l.classList.add('is-play');
    }, { threshold: 0.35 });
    io.observe(l);
  });
}

async function load() {
  const box = $('goods');
  try {
    const [items] = await Promise.all([hof.table('prices'), window.siteModules ? siteModules.ready.catch(() => null) : null]);
    const list = items.filter(shown);
    // addon_to: дополнение (например, перебивка) прилепляется плашкой под свой товар, чтобы не потерялось отдельно
    const key = it => String(it.addon_to || '').trim();
    const ids = new Set(list.map(it => String(it.id || '').trim()));
    const isAddon = it => key(it) && ids.has(key(it)) && key(it) !== String(it.id || '').trim();
    const html = list.filter(it => !isAddon(it)).map(it => {
      const kids = list.filter(x => isAddon(x) && key(x) === String(it.id || '').trim());
      const one = goodHTML(it, list.indexOf(it), list);
      return kids.length ? `<div class="combo">${one}${kids.map(k => goodHTML(k, list.indexOf(k), list, true)).join('')}</div>` : one;
    }).join('');
    box.innerHTML = list.length ? FACE_DEFS + html : '<p class="empty-state">Пока ничего не продаётся</p>';
    box.querySelectorAll('.good__top').forEach(b => b.addEventListener('click', () => {
      const card = b.closest('.good');
      setOpen(card, !card.classList.contains('is-open'));
    }));
    // prices.html#outbid01 — сразу открыть нужный товар (ссылка для чата)
    const want = decodeURIComponent(location.hash.slice(1));
    const target = want && document.getElementById(want);
    if (target && target.classList.contains('good')) { setOpen(target, true); target.scrollIntoView({ block: 'start' }); }
    box.querySelectorAll('.more-btn').forEach(b => b.addEventListener('click', () => {
      const open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(open));
      $(b.getAttribute('aria-controls')).hidden = !open;
    }));
    bindMute(box, list);
    animate();
  } catch (e) {
    console.error(e);
    box.innerHTML = `<p class="error-state">${ic('alert')}Не получилось загрузить прайс-лист<br><button class="btn" type="button" id="retry">Ещё раз</button></p>`;
    $('retry').onclick = load;
  }
}
load();
})();
