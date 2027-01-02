// Счётчик кликов по кнопкам проектов на странице experiments.html. Числа смотрит стример в админке, вкладка «Клики».
// Клик уходит в приёмник «Предложки» (server/suggest/Code.gs): проект, кнопка и язык страницы. Больше ничего: ни кто, ни откуда.
// Что считать, решает атрибут data-click у кнопки, ставит его experiments.page.js. Ключ кнопки не зависит от адреса ссылки:
// поменялась ссылка на новую версию, а счёт продолжается.
window.XClicks = (() => {
  'use strict';
  const REPEAT = 60 * 1000;   // повторный клик по той же кнопке в ту же минуту не считаем: это двойной клик или «не понял, нажалось ли»
  const last = new Map();
  const key = l => l.type + (l.host ? '-' + l.host : '');

  function start(config) {
    const api = Suggest.setup(config).api;
    if (!api) return;
    // Свои клики не считаем: на компьютере разработчика и в браузере стримера (там лежит ключ от админки)
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /google\.com/.test(api)) return;
    try { if (localStorage.getItem('hof-suggest-key')) return; } catch (e) { /* без хранилища */ }
    const onClick = e => {
      if (e.type === 'auxclick' && e.button !== 1) return;   // средняя кнопка открывает ссылку в новой вкладке, правая нет
      const b = e.target.closest('[data-click]'), card = b && b.closest('.xcard');
      if (!card || !card.id || (e.type === 'auxclick' && !b.href)) return;
      const box = b.tagName === 'SUMMARY' && b.parentElement;
      if (box && box.open) return;   // «Что внутри» сворачивают обратно
      const id = card.id + ' ' + b.dataset.click, now = Date.now();
      if (now - (last.get(id) || -REPEAT) < REPEAT) return;
      last.set(id, now);
      // keepalive — запрос дойдёт, даже если страницу сразу закрыли. Ответ не нужен, а сбой зрителю не показываем.
      fetch(api, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true,
        body: JSON.stringify({ a: 'click', app: card.id, btn: b.dataset.click, lang: XLang.lang }) }).catch(() => {});
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
  }

  return { start, key };
})();
