// Код страницы prices.html (раздел prices). Подключается из prices.html.
// Товары — data/prices.json: title, price, icon, tagline, perks (строка = плюс, «Заголовок: пояснение»),
// details (строка = пункт под «Все условия»), how (как заказать), scheme (movie = схема перебивания), active.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const truthy = s => /^(true|yes|1|да)$/i.test(String(s || '').trim());
const shown = it => String(it.active || '').trim() === '' || truthy(it.active);
const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
const rub = n => Number(n).toLocaleString('ru-RU') + ' ₽';
const ic = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

function perksHTML(it) {
  const items = lines(it.perks).map(l => {
    const i = l.indexOf(':');
    const head = i > 0 ? l.slice(0, i).trim() : l, text = i > 0 ? l.slice(i + 1).trim() : '';
    return `<li>${ic('check')}<div><b>${esc(head)}</b>${text ? `<span>${esc(text)}</span>` : ''}</div></li>`;
  });
  return items.length ? `<ul class="perks">${items.join('')}</ul>` : '';
}

// ===== Схема для фильма: лесенка «перебить» и вечер «до старта / фильм идёт» =====
function movieScheme(price) {
  const p = Number(price) || 1000;
  const steps = [
    { label: 'Рулетка', film: 'Фильм из рулетки', price: 'бесплатно', note: 'выпал вчера' },
    { label: 'Заказ', film: 'Терминатор', price: rub(p), note: 'отменяет рулетку' },
    { label: 'Перебил', film: 'Чужой', price: rub(p * 2), note: 'x2 от Терминатора' },
    { label: 'Перебил ещё', film: 'Твой фильм?', price: rub(p * 4), note: 'x2 от Чужого' },
  ];
  const ladder = steps.map((s, i) => `
    <li class="step${i === steps.length - 1 ? ' is-top' : ''}" style="--i:${i}">
      <span class="step__label">${s.label}</span>
      <span class="step__film">${esc(s.film)}</span>
      <span class="step__price">${s.price}</span>
      <span class="step__note">${s.note}</span>
      ${i < steps.length - 1 ? '<span class="step__stamp">Отменён</span>' : ''}
    </li>`).join('');

  return `
  <div class="scheme">
    <div class="scheme__block">
      <h3 class="scheme__title">${ic('swords')}Перебить заказ</h3>
      <p class="scheme__lead">Хочешь свой фильм вместо уже заказанного? Плати <b>x2</b> от его цены.</p>
      <ol class="ladder">${ladder}</ol>
    </div>

    <div class="scheme__block">
      <h3 class="scheme__title">${ic('clock')}Вечер кино</h3>
      <div class="evening">
        <div class="evening__part is-before">
          <div class="evening__head">Фильм ещё не начался</div>
          <ul>
            <li>${ic('check')}<span>Заказ за <b>${rub(p)}</b> отменяет рулетку</span></li>
            <li>${ic('check')}<span>Перебить можно, <b>x2</b></span></li>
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
const SCHEMES = { movie: movieScheme };

function goodHTML(it) {
  const donate = (window.siteProfile && siteProfile.donateUrl) || '';
  const details = lines(it.details);
  const scheme = SCHEMES[String(it.scheme || '').trim()];
  const price = Number(String(it.price || '').replace(/\s/g, ''));
  return `
  <article class="good">
    <div class="good__top">
      <div class="good__icon">${ic(it.icon || 'coins')}</div>
      <div class="good__name">
        <h2 class="good__title">${esc(it.title || '')}</h2>
        ${it.tagline ? `<p class="good__tagline">${esc(it.tagline)}</p>` : ''}
      </div>
      <div class="good__price">${isFinite(price) && price > 0 ? rub(price) : esc(it.price || '')}</div>
    </div>
    ${perksHTML(it)}
    ${scheme ? scheme(price) : ''}
    <div class="good__foot">
      ${donate ? `<a class="btn btn--solid" href="${esc(donate)}" target="_blank" rel="noopener">${ic('coins')}Задонатить</a>` : ''}
      ${it.how ? `<span class="good__how">${esc(it.how)}</span>` : ''}
      ${details.length ? `<details class="more"><summary>${ic('chevron')}Все условия</summary><ol>${details.map(d => `<li>${esc(d)}</li>`).join('')}</ol></details>` : ''}
    </div>
  </article>`;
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
    box.innerHTML = list.length ? list.map(goodHTML).join('') : '<p class="empty-state">Пока ничего не продаётся</p>';
    animate();
  } catch (e) {
    console.error(e);
    box.innerHTML = `<p class="error-state">${ic('alert')}Не получилось загрузить прейскурант<br><button class="btn" type="button" id="retry">Ещё раз</button></p>`;
    $('retry').onclick = load;
  }
}
load();
})();
