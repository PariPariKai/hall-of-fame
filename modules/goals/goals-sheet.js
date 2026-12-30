// Лист с целями (раздел goals): рисует страницы A4 на canvas и упаковывает их в PDF. Без библиотек.
//   GoalsSheet.pages({ nick, year, link, cats: [{ title, icon, goals: [] }] }) → [{ blob, w, h }] — JPEG 300 dpi
//   GoalsSheet.pdf(pages, title) → Blob с PDF
// Лист картинкой, а не текстом: так кириллица и эмодзи выглядят одинаково на любом устройстве без вшитых шрифтов.
// Размеры ниже — в пунктах PDF (A4 = 595.28 × 841.89).
(function () {
  'use strict';
  const W = 595.28, H = 841.89, PX = 2480, S = PX / W;
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const INK = '#15243d', BLUE = '#1d5f9f', GOLD = '#b5852c', GREY = '#6b7a90';
  const SIDE = 50, TOP = 156, BOTTOM = H - 78, GUTTER = 28;

  // Чем меньше целей, тем крупнее текст: берём первый вариант, который влез на один лист.
  // Не влез ни один — самый мелкий, на несколько листов.
  const FITS = [[1, 16], [1, 14.5], [1, 13], [2, 13], [2, 12], [2, 11]].map(([cols, size]) => ({ cols, size }));

  const font = (ctx, size, weight) => { ctx.font = `${weight || 400} ${size}px ${FONT}`; };

  function wrap(ctx, text, max) {
    const lines = [];
    let line = '';
    text.split(/\s+/).forEach(word => {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width <= max) { line = next; return; }
      if (line) lines.push(line);
      line = '';
      for (const ch of word) {   // слово длиннее строки — рвём по буквам
        if (line && ctx.measureText(line + ch).width > max) { lines.push(line); line = ''; }
        line += ch;
      }
    });
    if (line) lines.push(line);
    return lines;
  }

  // ---------- раскладка: заголовки и цели текут по колонкам ----------
  function units(ctx, cats, size, colW) {
    const out = [], lh = size * 1.36, indent = size * 1.75;
    cats.forEach(c => {
      out.push({ head: c, h: size * 2.35, gap: size * 1.35 });
      font(ctx, size);
      c.goals.forEach(g => {
        const lines = wrap(ctx, g, colW - indent);
        out.push({ lines, h: lines.length * lh + size * 0.62, lh, indent });
      });
    });
    return out;
  }
  // Категория по возможности целиком в одной колонке (keep). Разорвалась — в новой колонке заголовок повторяется.
  function flow(list, colH, keep) {
    const cols = [[]];
    let y = 0, head = null, splits = 0;
    const newCol = () => { cols.push([]); y = 0; };
    const put = (u, gap) => { cols[cols.length - 1].push(Object.assign({}, u, { y: y + gap })); y += gap + u.h; };
    list.forEach((u, i) => {
      if (!u.head) {
        if (y + u.h > colH && cols[cols.length - 1].length > 1) { splits++; newCol(); put(head, 0); }
        put(u, 0);
        return;
      }
      head = u;
      let block = u.h + list[i + 1].h;   // заголовок не остаётся внизу один
      if (keep) for (let k = i + 2; k < list.length && !list[k].head; k++) block += list[k].h;
      if (y && y + u.gap + block > colH) newCol();
      put(u, y ? u.gap : 0);
    });
    return { cols, splits };
  }
  function layout(ctx, cats) {
    const full = BOTTOM - TOP;
    const plans = FITS.map(f => {
      const colW = (W - SIDE * 2 - GUTTER * (f.cols - 1)) / f.cols;
      return Object.assign({ colW, list: units(ctx, cats, f.size, colW) }, f);
    });
    const fits = keep => plans.find(p => { const r = flow(p.list, full, keep); return r.cols.length <= p.cols && !(keep && r.splits); });
    let keep = true, plan = fits(true);
    if (!plan) { plan = fits(false); keep = !plan; }
    plan = plan || plans[plans.length - 1];
    // Колонки выравниваем: ищем самую маленькую высоту, при которой листов и разрывов не становится больше
    let best = flow(plan.list, full, keep);
    const sheets = Math.ceil(best.cols.length / plan.cols), splits = best.splits;
    if (plan.cols > 1) {
      let lo = 0, hi = full;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2, r = flow(plan.list, mid, keep);
        if (r.cols.length <= sheets * plan.cols && r.splits <= splits) { hi = mid; best = r; } else lo = mid;
      }
    }
    return Object.assign(plan, { sheets, columns: best.cols });
  }

  // ---------- рисование ----------
  // Иконка из общего набора сайта (спрайт core/site.js), сетка 24×24
  function drawIcon(ctx, name, x, y, size, color) {
    const sym = document.getElementById('i-' + name);
    if (!sym) return;
    ctx.save();
    ctx.translate(x, y); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const el of sym.children) {
      const n = a => parseFloat(el.getAttribute(a)) || 0;
      const p = new Path2D(el.tagName === 'path' ? el.getAttribute('d') : undefined);
      if (el.tagName === 'circle') p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2);
      if (el.tagName === 'rect') roundBox(p, n('x'), n('y'), n('width'), n('height'), n('rx'));
      ctx.stroke(p);
    }
    ctx.restore();
  }
  function roundBox(p, x, y, w, h, r) {
    p.moveTo(x + r, y);
    p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r);
    p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r);
    p.closePath();
  }
  function flake(ctx, x, y, r, color, alpha) {
    ctx.save();
    ctx.translate(x, y); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.moveTo(0, 0); ctx.lineTo(0, -r);
      [[0.42, 0.26], [0.7, 0.2]].forEach(([at, len]) => {
        ctx.moveTo(-r * len, -r * (at + len)); ctx.lineTo(0, -r * at); ctx.lineTo(r * len, -r * (at + len));
      });
      ctx.rotate(Math.PI / 3);
    }
    ctx.stroke();
    ctx.restore();
  }
  // Текст вразрядку по центру: letterSpacing на canvas есть не во всех браузерах
  function spaced(ctx, text, cx, y, gap) {
    const chars = Array.from(text), ws = chars.map(c => ctx.measureText(c).width);
    let x = cx - (ws.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)) / 2;
    ctx.textAlign = 'left';
    chars.forEach((c, i) => { ctx.fillText(c, x, y); x += ws[i] + gap; });
  }
  function checkbox(ctx, x, y, size, mark) {
    ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.9, size * 0.085); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const p = new Path2D(); roundBox(p, x, y, size, size, size * 0.18);
    ctx.fillStyle = '#fff'; ctx.fill(p); ctx.stroke(p);
    if (!mark) return;
    ctx.lineWidth = size * 0.14;
    ctx.strokeStyle = mark === 'yes' ? '#3c8a3a' : '#c0433f';
    const m = new Path2D(), at = (a, b) => [x + size * a, y + size * b];
    if (mark === 'yes') { m.moveTo(...at(.24, .54)); m.lineTo(...at(.43, .73)); m.lineTo(...at(.78, .28)); }
    else { m.moveTo(...at(.27, .27)); m.lineTo(...at(.73, .73)); m.moveTo(...at(.73, .27)); m.lineTo(...at(.27, .73)); }
    ctx.stroke(m);
  }

  function background(ctx, year) {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    // год в два этажа почти на весь лист
    const y = String(year), rows = [y.slice(0, 2), y.slice(2)];
    font(ctx, 100, 800);
    const size = 100 * (W - 96) / Math.max(...rows.map(r => ctx.measureText(r).width));
    font(ctx, size, 800);
    ctx.fillStyle = BLUE; ctx.globalAlpha = 0.075; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const cap = size * 0.71, gap = 26, y0 = (H - cap * 2 - gap) / 2 + 24;
    ctx.fillText(rows[0], W / 2, y0 + cap);
    ctx.fillText(rows[1], W / 2, y0 + cap * 2 + gap);
    ctx.globalAlpha = 1;
    [[72, 88, 15], [118, 60, 9], [526, 78, 20], [474, 58, 9], [128, 96, 7], [478, 98, 7]].forEach(([x, yy, r]) => flake(ctx, x, yy, r, BLUE, 0.2));
    // рамка
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1.2; ctx.strokeRect(22, 22, W - 44, H - 44);
    ctx.lineWidth = 0.5; ctx.strokeRect(26.5, 26.5, W - 53, H - 53);
    [[24, 24], [W - 24, 24], [24, H - 24], [W - 24, H - 24]].forEach(([x, yy]) => {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, yy, 13, 0, Math.PI * 2); ctx.fill();
      flake(ctx, x, yy, 10, GOLD, 1);
    });
  }

  function header(ctx, d) {
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK; font(ctx, 40, 700);
    spaced(ctx, 'ЦЕЛИ ' + d.year, W / 2, 90, 5);
    let half = 12;
    const y = 119;
    if (d.nick) {
      let size = 19;
      font(ctx, size, 600);
      const w = ctx.measureText(d.nick).width;
      if (w > 330) { size *= 330 / w; font(ctx, size, 600); }
      ctx.fillStyle = GOLD; ctx.textAlign = 'center';
      ctx.fillText(d.nick, W / 2, y + size * 0.34);
      half = Math.min(w, 330) / 2 + 14;
    } else flake(ctx, W / 2, y, 7, GOLD, 1);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(W / 2 - half - 55, y); ctx.lineTo(W / 2 - half, y);
    ctx.moveTo(W / 2 + half, y); ctx.lineTo(W / 2 + half + 55, y);
    ctx.stroke();
  }

  function footer(ctx, d, page, total) {
    const y = H - 50, size = 9.5, parts = [`31 декабря ${d.year}:`, 'yes', 'сбылось', 'no', 'не вышло'];
    font(ctx, size);
    const wOf = p => (p === 'yes' || p === 'no' ? 11 : ctx.measureText(p).width);
    const gaps = [10, 5, 14, 5];
    let x = W / 2 - (parts.reduce((a, p) => a + wOf(p), 0) + gaps.reduce((a, b) => a + b, 0)) / 2;
    ctx.textAlign = 'left';
    parts.forEach((p, i) => {
      if (p === 'yes' || p === 'no') checkbox(ctx, x, y - 9, 11, p);
      else { ctx.fillStyle = GREY; ctx.fillText(p, x, y); }
      x += wOf(p) + (gaps[i] || 0);
    });
    font(ctx, 8); ctx.fillStyle = GREY;
    ctx.fillText(d.link, SIDE - 4, y);
    ctx.textAlign = 'right';
    if (total > 1) ctx.fillText(`${page} из ${total}`, W - SIDE + 4, y);
  }

  function column(ctx, items, x, size, colW) {
    items.forEach(u => {
      const y = TOP + u.y;
      if (u.head) {
        drawIcon(ctx, u.head.icon, x, y, size * 1.35, BLUE);
        ctx.fillStyle = BLUE; ctx.textAlign = 'left';
        const max = colW - size * 1.9;
        let s = size * 1.12;
        font(ctx, s, 700);
        const title = (u.head.title || 'Разное').toUpperCase(), w = ctx.measureText(title).width;
        if (w > max) { s *= max / w; font(ctx, s, 700); }
        ctx.fillText(title, x + size * 1.9, y + size * 1.08);
        ctx.strokeStyle = GOLD; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(x, y + size * 1.72); ctx.lineTo(x + colW, y + size * 1.72); ctx.stroke();
        return;
      }
      checkbox(ctx, x + 0.5, y + size * 0.14, size * 1.05);
      font(ctx, size); ctx.fillStyle = INK; ctx.textAlign = 'left';
      u.lines.forEach((l, i) => ctx.fillText(l, x + u.indent, y + size * 1.03 + i * u.lh));
    });
  }

  async function pages(d) {
    const canvas = document.createElement('canvas');
    canvas.width = PX; canvas.height = Math.round(H * S);
    const ctx = canvas.getContext('2d');
    ctx.scale(S, S);
    const plan = layout(ctx, d.cats), out = [];
    for (let p = 0; p < plan.sheets; p++) {
      background(ctx, d.year);
      header(ctx, d);
      plan.columns.slice(p * plan.cols, (p + 1) * plan.cols)
        .forEach((items, i) => column(ctx, items, SIDE + i * (plan.colW + GUTTER), plan.size, plan.colW));
      footer(ctx, d, p + 1, plan.sheets);
      // не toBlob: он ждёт простоя страницы и под анимацией снега тянет по несколько секунд на лист
      const url = canvas.toDataURL('image/jpeg', 0.92);
      if (!url.startsWith('data:image/jpeg')) throw new Error('canvas.toDataURL');
      const blob = await (await fetch(url)).blob();
      out.push({ blob, w: canvas.width, h: canvas.height });
    }
    canvas.width = canvas.height = 0;   // айфон держит память canvas, пока его не обнулить
    return out;
  }

  // ---------- PDF: по картинке на страницу ----------
  async function pdf(list, title) {
    const enc = new TextEncoder(), parts = [], offsets = [];
    let size = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, ...body) => { offsets[n] = size; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
    const hex = 'FEFF' + Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('');
    put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${list.length} /Kids [${list.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
    obj(3, `<< /Title <${hex}> >>`);
    for (let i = 0; i < list.length; i++) {
      const n = 4 + i * 3, { blob, w, h } = list[i];
      const jpg = new Uint8Array(await blob.arrayBuffer());
      const draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
      obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream');
    }
    const xref = size, count = 4 + list.length * 3;
    put(`xref\n0 ${count}\n0000000000 65535 f \n` + offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  window.GoalsSheet = { pages, pdf };
})();
