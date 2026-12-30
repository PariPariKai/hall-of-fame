// Салют (раздел goals): золотые залпы за страницей и большой залп поверх неё, когда лист готов.
//   GoalsSalute.party() — праздничный залп поверх всего
// Кто просил у системы меньше движения, салют не видит. На скрытой вкладке не рисуется (requestAnimationFrame стоит сам).
(function () {
  'use strict';
  const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) { window.GoalsSalute = { party() {} }; return; }
  const COLORS = ['#ffd76a', '#ffe9ad', '#ffb52e', '#ff5a5f', '#4fd17d', '#5cb3ff', '#ff86d3'];
  const pick = a => a[Math.random() * a.length | 0];

  const canvas = document.createElement('canvas');
  canvas.className = 'gl-salute';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0;
  const fit = () => { W = canvas.width = innerWidth; H = canvas.height = innerHeight; };
  fit();
  addEventListener('resize', fit);

  let sparks = [], loud = 0, nextAt = 0, last = 0;
  function burst(x, y, power) {
    const main = Math.random() < 0.6 ? '#ffd76a' : pick(COLORS), second = pick(COLORS);
    const n = 46 + power * 26 | 0;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 2 * i / n + Math.random() * 0.12, v = (0.55 + Math.random() * 0.45) * power * 190;
      sparks.push({ x, y, px: x, py: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: 0.55 + Math.random() * 0.35, c: i % 3 ? main : second });
    }
  }
  function frame(t) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0);
    last = t;
    if (t > nextAt) {   // спокойные залпы на фоне, в верхней части экрана
      if (nextAt) burst(W * (0.08 + Math.random() * 0.84), H * (0.12 + Math.random() * 0.4), 0.7 + Math.random() * 0.5);
      nextAt = t + 1600 + Math.random() * 2200;
    }
    ctx.clearRect(0, 0, W, H);
    if (loud && t > loud) { loud = 0; canvas.classList.remove('is-party'); }
    if (!sparks.length) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const drag = Math.pow(0.22, dt);
    sparks = sparks.filter(s => {
      s.life -= s.fade * dt;
      if (s.life <= 0) return false;
      s.px += (s.x - s.px) * Math.min(1, dt * 9); s.py += (s.y - s.py) * Math.min(1, dt * 9);   // хвост догоняет искру
      s.vx *= drag; s.vy = s.vy * drag + 60 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      ctx.globalAlpha = s.life * (s.life < 0.4 ? 0.5 + Math.random() * 0.5 : 1);   // под конец искрит
      ctx.strokeStyle = s.c; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y); ctx.stroke();
      return true;
    });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  requestAnimationFrame(frame);

  window.GoalsSalute = {
    party() {
      canvas.classList.add('is-party');
      loud = performance.now() + 4200;
      for (let i = 0; i < 9; i++) setTimeout(() => burst(W * (0.12 + Math.random() * 0.76), H * (0.15 + Math.random() * 0.45), 1.3 + Math.random() * 0.9), i * 230);
    },
  };
})();
