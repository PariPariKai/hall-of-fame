/* Выпадающие подсказки под полем в стиле сайта (вместо системного <datalist>).
   Поле: <input data-sug="nicks"> — зрители из базы, с аватарками;
         <input data-sug='["Одно","Другое"]'> — свой список.
   Вписать можно и то, чего в списке нет. source(input) → [{ text, img?, letter? }] */
(function () {
  'use strict';

  window.SugList = function (source) {
    const pop = document.createElement('div');
    pop.className = 'sug';
    pop.id = 'sug-list';
    pop.setAttribute('role', 'listbox');
    if (pop.showPopover) pop.popover = 'manual'; // верхний слой: видно и поверх окна редактора
    pop.hidden = true;
    document.body.appendChild(pop);

    let inp = null, hl = -1;
    const rows = () => [...pop.children].filter(x => x.dataset.v != null);

    function place() {
      if (!inp || !inp.isConnected) return close();
      const r = inp.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return close();
      // Сайт на больших мониторах увеличен через zoom: меряем, во сколько раз, и пересчитываем
      pop.style.cssText = 'left:0;top:0;width:100px';
      const z = pop.getBoundingClientRect().width / 100 || 1;
      const below = innerHeight - r.bottom - 12, above = r.top - 12;
      const up = below < 160 * z && above > below;
      const width = Math.min(Math.max(r.width, 220 * z), innerWidth - 16);
      pop.style.width = width / z + 'px';
      pop.style.maxHeight = Math.min(280, (up ? above : below) / z) + 'px';
      pop.style.left = Math.max(8, Math.min(r.left, innerWidth - width - 8)) / z + 'px';
      pop.style.top = (up ? r.top - 4 * z - pop.getBoundingClientRect().height : r.bottom + 4 * z) / z + 'px';
    }
    function mark(i) {
      const list = rows();
      hl = list.length ? (i + list.length) % list.length : -1;
      list.forEach((x, n) => x.classList.toggle('is-hl', n === hl));
      if (list[hl]) list[hl].scrollIntoView({ block: 'nearest' });
    }
    // all — показать всех (поле только открыли), иначе фильтр по набранному
    function show(el, all) {
      inp = el;
      hl = -1;
      const q = all ? '' : el.value.trim().replace(/^@/, '').toLowerCase();
      const found = source(el).filter(x => x.text.toLowerCase().includes(q))
        .sort((a, b) => b.text.toLowerCase().startsWith(q) - a.text.toLowerCase().startsWith(q)); // сначала те, кто начинается с набранного
      if (!found.length) return close();
      pop.innerHTML = found.map(x => `<div class="sug__row${x.text === el.value ? ' is-cur' : ''}" role="option" data-v="${esc(x.text)}">${
        x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : x.letter ? `<i>${esc(x.text[0])}</i>` : ''}<span>${esc(x.text)}</span></div>`).join('');
      // Внутри модального окна кликабельно только то, что лежит в нём самом
      const home = el.closest('dialog') || document.body;
      if (pop.parentNode !== home) home.appendChild(pop);
      pop.hidden = false;
      if (pop.showPopover && !pop.matches(':popover-open')) pop.showPopover();
      place();
      pop.scrollTop = 0;
      const cur = all && pop.querySelector('.is-cur');
      if (cur) cur.scrollIntoView({ block: 'nearest' });
    }
    function close() {
      if (!pop.hidden && pop.hidePopover && pop.matches(':popover-open')) pop.hidePopover();
      pop.hidden = true;
      inp = null;
    }
    function pick(v) {
      const el = inp;
      close();
      el.value = v;
      el.dataset.sugQuiet = '1'; // это выбрали мы, а не набрали
      el.dispatchEvent(new Event('input', { bubbles: true }));
      delete el.dataset.sugQuiet;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const isSug = el => el instanceof HTMLInputElement && el.dataset.sug != null;
    document.addEventListener('focusin', e => { if (isSug(e.target)) show(e.target, true); else close(); });
    document.addEventListener('focusout', e => { if (e.target === inp) close(); });
    document.addEventListener('click', e => { if (isSug(e.target) && pop.hidden) show(e.target, true); });
    document.addEventListener('input', e => { if (isSug(e.target) && !e.target.dataset.sugQuiet) show(e.target, false); });
    document.addEventListener('keydown', e => {
      if (!isSug(e.target)) return;
      const open = !pop.hidden;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) show(e.target, true);
        mark(e.key === 'ArrowDown' ? hl + 1 : hl < 0 ? -1 : hl - 1);
      } else if (open && e.key === 'Enter' && hl >= 0) {
        e.preventDefault(); e.stopPropagation();
        pick(rows()[hl].dataset.v);
      } else if (open && e.key === 'Escape') { // закрываем список, а не всё окно редактора
        e.preventDefault(); e.stopPropagation();
        close();
      }
    }, true);
    pop.addEventListener('mousedown', e => e.preventDefault()); // фокус остаётся в поле
    pop.addEventListener('click', e => { const row = e.target.closest('[data-v]'); if (row && inp) pick(row.dataset.v); });
    addEventListener('scroll', e => { if (inp && e.target !== pop) place(); }, true);
    addEventListener('resize', () => { if (inp) place(); });
  };
})();
