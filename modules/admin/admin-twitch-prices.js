// Картинка с ценами ёлки для панели Twitch (кнопка во вкладке «Ёлка»).
'use strict';

// ===== Плашка с ценами для панели Twitch: canvas 640 в ширину (Twitch показывает панель в 320, на чётких экранах будет резко) =====
function trPanelText(s) {
  if (String(s.panelText || '').trim()) return s.panelText;
  const rows = TreeKit.priceRows(s);
  const how = String(s.panelHow || '').trim();
  return `Повесь свой шарик на ёлку! Твоя аватарка в стеклянном шарике висит на ёлке прямо на стриме.\n\n` +
    rows.map(r => `${r.name}: ${r.price} ₽`).join('\n') +
    `\n\n${how ? how.replace(/[.!]?$/, '. ') : ''}Цены складываются: ${s.priceDay + s.priceHour * 3} ₽ = день и 3 часа. Срок вышел, шарик падает и разбивается.`;
}
function trPanel() {
  const cv = tr.root && tr.root.querySelector('#tr-panel');
  if (!cv) return;
  const s = treeDraft().settings;
  const rows = TreeKit.priceRows(s);
  const W = 320, rowH = 50, gap = 8;
  const how = String(s.panelHow || '').trim();
  const H = 214 + rows.length * (rowH + gap) + (how ? 28 : -4); // без строки «как заказать» карточка кончается сразу под ценами
  cv.width = W * 2; cv.height = H * 2;
  cv.style.aspectRatio = `${W} / ${H}`;
  const c = cv.getContext('2d');
  c.setTransform(2, 0, 0, 2, 0, 0);
  const font = getComputedStyle(document.body).fontFamily;
  const F = (w, px) => `${w} ${px}px ${font}`;
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  // фон
  c.clearRect(0, 0, W, H);
  rr(1, 1, W - 2, H - 2, 16);
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a2138'); bg.addColorStop(1, '#0a0e1a');
  c.fillStyle = bg; c.fill();
  c.save(); c.clip();
  const glow = c.createRadialGradient(W / 2, 70, 10, W / 2, 70, 190);
  glow.addColorStop(0, 'rgba(250,199,117,0.18)'); glow.addColorStop(1, 'rgba(250,199,117,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, 260);
  // гирлянда-нитка поперёк и шарики на ней
  c.strokeStyle = 'rgba(250,199,117,0.55)'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(-10, 14); c.quadraticCurveTo(W / 2, 46, W + 10, 14); c.stroke();
  const threadY = x => { const t = (x + 10) / (W + 20); return (1 - t) * (1 - t) * 14 + 2 * (1 - t) * t * 46 + t * t * 14; };
  const lamp = ['#ff5a5a', '#ffd166', '#6ee7b7', '#7cc4ff', '#f497da'];
  for (let i = 0; i < 13; i++) {
    const x = 8 + i * 25, y = threadY(x) + 3;
    c.fillStyle = lamp[i % lamp.length]; c.shadowColor = lamp[i % lamp.length]; c.shadowBlur = 8;
    c.beginPath(); c.ellipse(x, y + 3, 2.6, 4, 0, 0, Math.PI * 2); c.fill();
  }
  c.shadowBlur = 0;
  const ball = (x, len, r, col, face) => {
    const top = threadY(x), cy = top + len + r;
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, top); c.lineTo(x, cy - r - 5); c.stroke();
    c.fillStyle = '#d9b25a'; rr(x - r * 0.28, cy - r - 6, r * 0.56, 7, 2); c.fill();
    const g = c.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, col); g.addColorStop(1, 'rgba(0,0,0,0.85)');
    c.fillStyle = g; c.beginPath(); c.arc(x, cy, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = col; c.globalAlpha = 0.55; c.beginPath(); c.arc(x, cy, r, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    if (face) { // силуэт аватарки
      c.save(); c.beginPath(); c.arc(x, cy, r * 0.72, 0, Math.PI * 2); c.clip();
      c.fillStyle = 'rgba(10,14,26,0.82)'; c.fill();
      c.fillStyle = col;
      c.beginPath(); c.arc(x, cy - r * 0.16, r * 0.24, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(x, cy + r * 0.52, r * 0.44, r * 0.34, 0, 0, Math.PI * 2); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, cy, r * 0.72, 0, Math.PI * 2); c.stroke();
    }
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.ellipse(x - r * 0.42, cy - r * 0.45, r * 0.16, r * 0.3, -0.6, 0, Math.PI * 2); c.fill();
  };
  ball(62, 16, 17, '#d8263a');
  ball(258, 22, 17, '#2f7de1');
  ball(112, 44, 12, '#f0b429');
  ball(208, 40, 12, '#1fa06d');
  ball(W / 2, 20, 33, '#8e4bd9', true);
  // заголовок
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#FAC775'; c.font = F(700, 23);
  if ('letterSpacing' in c) c.letterSpacing = '3px';
  c.fillText(String(s.panelTitle || '').toUpperCase(), W / 2 + 1.5, 162, W - 24);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.fillStyle = 'rgba(255,255,255,0.72)'; c.font = F(400, 12.5);
  c.fillText(s.panelSub || '', W / 2, 184, W - 24);
  // цены
  let y = 202;
  rows.forEach(r => {
    rr(16, y, W - 32, rowH, 12);
    c.fillStyle = r.best ? 'rgba(250,199,117,0.13)' : 'rgba(255,255,255,0.045)'; c.fill();
    c.strokeStyle = r.best ? 'rgba(250,199,117,0.7)' : 'rgba(255,255,255,0.1)'; c.lineWidth = 1; c.stroke();
    c.textAlign = 'left';
    c.fillStyle = '#fff'; c.font = F(600, 15);
    c.fillText(r.name, 30, y + (r.note ? 22 : 30));
    if (r.note) { c.fillStyle = r.best ? '#FAC775' : 'rgba(255,255,255,0.5)'; c.font = F(400, 11.5); c.fillText(r.note, 30, y + 38); }
    c.textAlign = 'right';
    c.fillStyle = r.best ? '#FAC775' : '#fff'; c.font = F(700, 22);
    c.fillText(r.price.toLocaleString('ru-RU') + ' ₽', W - 30, y + 33);
    y += rowH + gap;
  });
  // как заказать
  c.textAlign = 'center';
  c.fillStyle = '#fff'; c.font = F(600, 13.5);
  c.fillText(how, W / 2, y + 18, W - 24);
  c.restore();
  rr(1, 1, W - 2, H - 2, 16);
  c.strokeStyle = 'rgba(250,199,117,0.35)'; c.lineWidth = 1.2; c.stroke();
  // поля справа: не трогаем то, что сейчас печатают
  tr.root.querySelectorAll('[data-trp]').forEach(el => {
    if (el === document.activeElement) return;
    el.value = el.dataset.trp === 'panelText' ? trPanelText(s) : s[el.dataset.trp];
  });
  const own = !!String(s.panelText || '').trim();
  tr.root.querySelector('#tr-panel-auto').textContent = own ? 'Текст твой: цены в нём сами не меняются. Кнопка ниже соберёт его заново из цен.' : 'Текст собран из цен и меняется вместе с ними. Поправишь его, и он станет твоим.';
  tr.root.querySelector('#tr-panel-reset').hidden = !own;
}

function trBind(sec) {
  const root = tr.root;
  const setting = el => {
    const k = el.dataset.tr;
    const f = TreeKit.GROUPS.flatMap(g => g.fields).find(x => x.k === k);
    const s = treeDraft().settings;
    s[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.type === 'number' ? Math.max(0, Math.floor(Number(el.value) || 0)) : el.value;
    if (el.type === 'range') el.nextElementSibling.textContent = f.zero && s[k] === 0 ? f.zero : s[k] + ' ' + (f.unit || '');
    if (k === 'size') trStat();
    if (/^(price|season)/.test(k)) { trPrice(); trPanel(); }
    trDirty(); trSend();
    if (TR_POS.includes(k)) trPush(150);
  };
  root.addEventListener('input', e => { if (e.target.dataset.tr && e.target.type !== 'checkbox' && e.target.tagName !== 'SELECT') setting(e.target); });
  root.addEventListener('input', e => {
    const k = e.target.dataset.trp;
    if (!k) return;
    treeDraft().settings[k] = e.target.value;
    trDirty(); trPanel();
  });
  root.addEventListener('change', async e => {
    const el = e.target;
    if (el.dataset.tr && (el.type === 'checkbox' || el.tagName === 'SELECT')) return setting(el);
    if (el.hasAttribute('data-tr-until')) {
      if (el.value === '') return;
      const id = el.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      const back = ball && !TreeKit.alive(ball);
      if (back && treeDraft().balls.filter(x => TreeKit.alive(x)).length >= TreeKit.MAX) { el.value = ''; return toast(`На ёлке уже ${TreeKit.MAX} шариков, больше не влезает`, true); }
      el.disabled = true;
      await save(sec, (back ? 'снова висит ' : 'срок шарика ') + (ball ? ball.nick : ''), data => {
        const it = byId(data, id);
        it.until = trUntil(el.value);
        if (back) it.slot = ''; // место могли занять — возьмёт свободное
        trFreeze(data);
      });
      el.disabled = false;
      return;
    }
    if (el.hasAttribute('data-tr-recolor')) {
      const id = el.closest('.tr-ball').dataset.id;
      el.disabled = true;
      await save(sec, 'цвет шарика', data => { byId(data, id).color = el.value; });
      el.disabled = false;
    }
  });
  ['#tr-nick', '#tr-sum'].forEach(q => root.querySelector(q).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); root.querySelector('#tr-hang').click(); } }));
  root.querySelector('#tr-sum').addEventListener('input', () => {
    if (root.querySelector('#tr-sum').value) root.querySelector('#tr-reason').value = 'donate';
    trPrice();
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.trColor != null) { tr.color = b.dataset.trColor; trColors(); }
    else if (b.dataset.trChip) {
      const s = treeDraft().settings;
      s[b.dataset.trChip] = b.dataset.v;
      if (b.dataset.trChip === 'anchor') s.x = { left: 0, center: 50, right: 100 }[b.dataset.v]; // к самому краю, дальше можно подвинуть
      trForm(); trDirty(); trSend(); trPush();
    }
    else if (b.dataset.trDemo != null) {
      tr.demo = Number(b.dataset.trDemo);
      root.querySelectorAll('[data-tr-demo]').forEach(x => x.classList.toggle('is-active', x === b));
      trSendNow();
    } else if (b.dataset.trBg) {
      tr.bg = b.dataset.trBg;
      root.querySelectorAll('[data-tr-bg]').forEach(x => x.classList.toggle('is-active', x === b));
      tr.frame.src = 'tree.html?embed&bg=' + tr.bg;
    } else if (b.id === 'tr-test') {
      const v = items('viewers').filter(x => x.avatar_url);
      const pick = v[Math.floor(Math.random() * v.length)];
      tr.frame.contentWindow.postMessage({ type: 'tree:test', nick: pick ? pick.nick : '', avatar: pick ? pick.avatar_url : '', reason: $('tr-reason').value }, location.origin);
    } else if (b.id === 'tr-panel-dl') {
      trPanel();
      root.querySelector('#tr-panel').toBlob(blob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = 'plashka-shariki.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }, 'image/png');
    } else if (b.id === 'tr-panel-reset') {
      treeDraft().settings.panelText = '';
      trDirty(); trPanel();
    } else if (b.id === 'tr-panel-copy') {
      const t = root.querySelector('#tr-panel-text');
      try { await navigator.clipboard.writeText(t.value); } catch (err) { t.select(); document.execCommand('copy'); }
      toast('Текст скопирован');
    } else if (b.id === 'tr-copy') {
      const url = root.querySelector('#tr-url');
      try { await navigator.clipboard.writeText(url.value); } catch (err) { url.select(); document.execCommand('copy'); }
      b.innerHTML = icon('check') + 'Скопировано';
    } else if (b.id === 'tr-hang') {
      const nick = root.querySelector('#tr-nick').value.trim().replace(/^@/, '');
      if (!nick) { root.querySelector('#tr-nick').focus(); return toast('Впиши ник', true); }
      if (root.querySelector('#tr-sum').value && !trSum()) { root.querySelector('#tr-sum').focus(); return toast(`Маловато: час стоит ${treeDraft().settings.priceHour} ₽`, true); }
      if (treeDraft().balls.filter(x => TreeKit.alive(x)).length >= TreeKit.MAX) return toast(`На ёлке уже ${TreeKit.MAX} шариков, больше не влезает`, true);
      b.disabled = true;
      const known = items('viewers').find(x => low(x.nick) === low(nick));
      const name = known ? known.nick : nick;
      const avatar = await trAvatar(name);
      const sum = trSum();
      let until;
      if (sum) until = TreeKit.forSum(sum, treeDraft().settings).until;
      else {
        const dur = root.querySelector('#tr-dur').value;
        localStorage.setItem('hof-tree-dur', dur);
        until = trUntil(dur);
      }
      const row = { id: newId(), kind: 'ball', nick: name, avatar, reason: root.querySelector('#tr-reason').value, color: tr.color, date: todayStr(), note: '', until, slot: '', sum: sum || '' };
      const ok = await save(sec, 'шарик ' + name, data => { trFreeze(data); data.items.push(row); trFreeze(data); }, b);
      if (ok) {
        root.querySelector('#tr-nick').value = '';
        root.querySelector('#tr-sum').value = '';
        trPrice();
        if (!avatar) toast(`Шарик висит. Аватарку ${name} не нашёл: будут буквы ника.`);
      }
    } else if (b.hasAttribute('data-tr-del')) {
      const id = b.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      if (!ball) return;
      const fallen = !TreeKit.alive(ball);
      if (!confirm(fallen ? `Убрать ${ball.nick} из списка упавших?` : `Снять шарик ${ball.nick}? На стриме он упадёт и разобьётся.`)) return;
      await save(sec, (fallen ? 'убран упавший шарик ' : 'снят шарик ') + ball.nick, data => { trFreeze(data); data.items = data.items.filter(x => x.id !== id); }, b);
    } else if (b.hasAttribute('data-tr-ava')) {
      const id = b.closest('.tr-ball').dataset.id;
      const ball = treeDraft().balls.find(x => x.id === id);
      b.disabled = true;
      const avatar = await trAvatar(ball.nick);
      b.disabled = false;
      if (!avatar) return toast('Аватарку не нашёл. Проверь ник или впиши ссылку во вкладке «Зрители».', true);
      if (avatar === ball.avatar) return toast('Аватарка та же');
      await save(sec, 'аватарка ' + ball.nick, data => { byId(data, id).avatar = avatar; }, b);
    } else if (b.id === 'tr-save') {
      if (!tr.dirty) return toast('Ничего не поменялось');
      const s = Object.assign({}, treeDraft().settings);
      const ok = await save(sec, 'настройки', data => {
        const row = Object.assign({ id: 'settings', kind: 'settings' }, s);
        const i = data.items.findIndex(x => x.kind === 'settings');
        if (i >= 0) data.items[i] = row; else data.items.unshift(row);
      }, b);
      if (ok) { tr.dirty = false; tr.draft = null; root.querySelector('.ck-dirty').hidden = true; }
    }
  });
}
