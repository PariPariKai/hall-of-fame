/* =====================================================================
   Математика и мелочи всех рулеток-колёс: picker.html, chat-wheel.html, wheel.html, pain.html.
   Вид колеса, звук щелчков и настройки — в wheel-kit.js, здесь только то, что от вида не зависит.
   Подключать до кода страницы. При изменении — поднять ?v=N во всех подключениях.

   WheelBase.sectorPath(cx, cy, r, от, до)  — контур сектора, углы от верха по часовой
   WheelBase.normalizeAngle(a)              — угол в пределах 0..360
   WheelBase.easeOut(t)                     — замедление крутки
   WheelBase.boundaryCrossed(было, стало, граница, убывает) — стрелка прошла границу сектора
   WheelBase.fitLabels(подписи, радиус)     — подрезать длинные подписи под сектор
   WheelBase.turnLabels(подписи, поворот)   — перевернуть те, что оказались вверх ногами
   WheelBase.tick()                         — дёрнуть стрелку (#wheel-pointer)
   WheelBase.confetti(цвета) / .stopConfetti() — конфетти в #confetti
   WheelBase.fanfare(audioCtx)              — мелодия победителя
   WheelBase.highlightDuration(секунды)     — подсветить выбранное время крутки
   ===================================================================== */
window.WheelBase = (() => {
  'use strict';
  function sectorPath(cx, cy, r, from, to) {
    const at = deg => { const a = (deg - 90) * Math.PI / 180; return `${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`; };
    return `M ${cx} ${cy} L ${at(from)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to)} Z`;
  }
  const normalizeAngle = a => { const n = a % 360; return n < 0 ? n + 360 : n; };

  // Та же кривая, что в CSS: cubic-bezier(0.17, 0.67, 0.2, 1). По ней считаются щелчки стрелки.
  const bezier = (p1, p2, t) => { const inv = 1 - t, t2 = t * t; return 3 * inv * inv * t * p1 + 3 * inv * t2 * p2 + t2 * t; };
  function easeOut(t) {
    let low = 0, high = 1, mid = t;
    for (let i = 0; i < 20; i++) {
      const x = bezier(0.17, 0.2, mid);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) low = mid; else high = mid;
      mid = (low + high) / 2;
    }
    return bezier(0.67, 1, mid);
  }

  function boundaryCrossed(prev, next, boundary, decreasing) {
    if (decreasing) {
      if (prev >= next) return next < boundary && boundary <= prev;
      return boundary > next || boundary <= prev;   // перешли через ноль
    }
    if (next >= prev) return prev < boundary && boundary <= next;
    return boundary > prev || boundary <= next;
  }

  // Подписи идут по радиусу, а сектор к центру сужается: слишком длинная строка налезает на соседей.
  // По числу символов считать нельзя (кириллица и латиница разной ширины), поэтому меряем и режем двоичным поиском.
  // textR — радиус, на котором заканчивается подпись. Данные подписи — в её data-angle и data-full.
  function fitLabels(labels, textR) {
    for (const el of labels) {
      const fs = parseFloat(el.getAttribute('font-size'));
      const full = el.dataset.full || '';
      // Глубже этого радиуса буквы уже не помещаются между соседями
      const rMin = Math.max(10, (fs * 1.15) / (parseFloat(el.dataset.angle) * 0.017453));
      const maxLen = Math.max(3, textR - rMin);

      el.textContent = full;
      const measured = el.getComputedTextLength();
      // В скрытой вкладке браузер не размечает SVG и возвращает 0 — оцениваем, примерно 0.65 кегля на символ
      if (!measured) {
        const maxChars = Math.max(3, Math.floor(maxLen / (fs * 0.65)));
        if (full.length > maxChars) el.textContent = full.slice(0, maxChars - 1).trimEnd() + '…';
        continue;
      }
      if (measured <= maxLen) continue;

      let lo = 0, hi = full.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        el.textContent = full.slice(0, mid).trimEnd() + '…';
        if (el.getComputedTextLength() <= maxLen) lo = mid; else hi = mid - 1;
      }
      el.textContent = lo > 0 ? full.slice(0, lo).trimEnd() + '…' : '';
    }
  }

  // Подписи крутятся вместе с колесом — переворачиваем на лету, чтобы к стрелке ни одна не подъехала вверх ногами
  function turnLabels(labels, rotation) {
    for (const el of labels) {
      const base = parseFloat(el.dataset.base), onScreen = normalizeAngle(base + rotation);
      const flipped = onScreen > 90 && onScreen < 270 ? '1' : '0';
      if (el.dataset.flipped === flipped) continue;
      el.dataset.flipped = flipped;
      el.setAttribute('transform', `rotate(${flipped === '1' ? base + 180 : base} ${el.dataset.tx} ${el.dataset.ty})`);
      el.setAttribute('text-anchor', flipped === '1' ? 'start' : 'end');
    }
  }

  function tick() {
    const p = document.getElementById('wheel-pointer');
    p.classList.remove('ticking');
    void p.offsetWidth;   // иначе анимация не начнётся заново
    p.classList.add('ticking');
  }

  const GOLD = ['#FAC775', '#FFD700', '#FFE194', '#F0B370', '#FFCC33', '#FFFFFF'];
  const STAR = 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
  function confetti(colors = GOLD) {
    const box = document.getElementById('confetti');
    box.classList.add('active');
    box.innerHTML = '';
    for (let i = 0; i < 120; i++) {
      const p = document.createElement('div'), size = 8 + Math.random() * 10, color = colors[Math.floor(Math.random() * colors.length)];
      p.className = 'confetti-piece';
      Object.assign(p.style, {
        left: Math.random() * 100 + 'vw', width: size + 'px', height: size + 'px', backgroundColor: color, boxShadow: `0 0 ${size}px ${color}`,
        animationDuration: 3 + Math.random() * 2.5 + 's', animationDelay: Math.random() * 0.6 + 's',
      });
      p.style.setProperty('--drift', (Math.random() - 0.5) * 400 + 'px');
      const shape = Math.floor(Math.random() * 3);
      if (shape === 1) p.style.borderRadius = '50%';
      else if (shape === 2) p.style.clipPath = STAR;
      box.appendChild(p);
    }
    setTimeout(() => { if (box.classList.contains('active')) box.innerHTML = ''; }, 6000);   // к этому времени всё упало за экран
  }
  function stopConfetti() {
    const box = document.getElementById('confetti');
    box.classList.remove('active');
    box.innerHTML = '';
  }

  // До-мажор вверх: [частота, когда, сколько]
  const MELODY = [[261.63, 0, 0.18], [329.63, 0.18, 0.18], [392, 0.36, 0.18], [523.25, 0.54, 0.4], [659.25, 1, 0.2], [783.99, 1.2, 0.2], [1046.5, 1.45, 0.8]];
  function fanfare(audioCtx) {
    if (!audioCtx) return;
    const t0 = audioCtx.currentTime;
    MELODY.forEach(([freq, at, dur]) => {
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain(), t = t0 + at;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
      gain.gain.linearRampToValueAtTime(0.1, t + dur * 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + dur + 0.05);
    });
  }

  const highlightDuration = sec => document.querySelectorAll('.duration-btn[data-dur]').forEach(b =>
    b.classList.toggle('active', parseInt(b.dataset.dur, 10) === sec));

  return { sectorPath, normalizeAngle, easeOut, boundaryCrossed, fitLabels, turnLabels, tick, confetti, stopConfetti, fanfare, highlightDuration };
})();
