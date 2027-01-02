// Форма отправки: картинки, капча Google, черновик, ошибки. Общая для «Предложки» (suggest.html) и отзывов (experiments.html).
// Подключается после suggest.js, вид — suggest-form.css. Разметка формы — в <template> страницы, здесь ищутся её части:
//   #sg-form, #sg-text, #sg-count, #sg-drop, #sg-file, #sg-pics, #sg-captcha, #sg-error, #sg-send (внутри <span> с надписью)
// SuggestForm.draw({
//   box, tpl, conf,       — куда рисовать, <template>, Suggest.setup(настройки)
//   draft,                — имя черновика в браузере
//   textMax,              — сколько символов можно (по умолчанию как у приёмника)
//   lang, words,          — язык капчи и надписи, если не русские
//   collect(text, stop)   — собрать { nick, text } или вернуть stop('что не так', поле)
//   done(sent)            — отправлено
// })
(function () {
  'use strict';
  const { LIMITS } = Suggest;
  const $ = id => document.getElementById(id);
  const RU = {
    sending: 'Отправляю...', captchaLoading: 'Загружаю капчу...', captchaFailed: 'Капча не загрузилась. Выключи блокировщик рекламы для этой страницы или попробуй другую сеть.', captchaAgain: 'Загрузить еще раз',
    captchaWait: 'Капча еще не загрузилась.', captchaTick: 'Поставь галочку "Я не робот".', picsWait: 'Секунду, картинки еще готовятся.',
    picsMany: n => `Больше ${n} картинок не влезет.`, notPic: f => `"${f}" - не картинка.`, picBig: (f, mb) => `"${f}" слишком большая. Максимум ${mb} МБ.`, picBroken: f => `"${f}" не открывается. Попробуй JPG или PNG.`,
    pic: n => `Картинка ${n}`, picDel: n => `Убрать картинку ${n}`, tooLong: n => `Слишком длинно, максимум ${n} символов.`, nickLong: n => `Ник длинноват, максимум ${n} символов.`,
    codes: null,   // приёмник сам отвечает по-русски
  };
  const store = {
    get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* без хранилища просто не запомним */ } },
  };
  let opts = null, words = RU, pics = [], widget = null, busy = false, loadingPics = 0;

  // Случайная метка браузера, только чтобы один человек не слал пачками
  function client() {
    let id = store.get('hof-suggest-client');
    if (!id) { id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''); store.set('hof-suggest-client', id); }
    return id;
  }

  // ===================== капча =====================
  // google.com у части зрителей не открывается, тогда берём запасной адрес той же капчи (так советует сам Google)
  let captchaReady = null;
  function loadCaptcha() {
    if (captchaReady) return captchaReady;
    const from = host => new Promise((resolve, reject) => {
      const s = document.createElement('script');
      const timer = setTimeout(() => reject(new Error('timeout')), 12000);
      window.sgCaptchaLoaded = () => { clearTimeout(timer); resolve(); };
      s.src = `https://${host}/recaptcha/api.js?render=explicit&hl=${opts.lang || 'ru'}&onload=sgCaptchaLoaded`;
      s.async = true;
      s.onerror = () => { clearTimeout(timer); reject(new Error('blocked')); };
      document.head.appendChild(s);
    });
    captchaReady = from('www.google.com').catch(() => from('www.recaptcha.net'));
    captchaReady.catch(() => { captchaReady = null; });
    return captchaReady;
  }
  async function drawCaptcha() {
    const box = $('sg-captcha');
    widget = null;
    box.innerHTML = `<p class="hint-inline">${esc(words.captchaLoading)}</p>`;
    try {
      await loadCaptcha();
      if (!box.isConnected) return;
      const el = document.createElement('div');
      box.replaceChildren(el);
      widget = grecaptcha.render(el, {
        sitekey: opts.conf.sitekey, theme: 'dark', size: box.clientWidth < 304 ? 'compact' : 'normal', hl: opts.lang || 'ru',
        callback: () => showError(''),
      });
    } catch (e) {
      console.error(e);
      if (!box.isConnected) return;
      box.innerHTML = `<p class="hint-inline" role="alert">${esc(words.captchaFailed)}</p><button type="button" class="btn btn--sm" style="margin-top:8px">${esc(words.captchaAgain)}</button>`;
      box.querySelector('button').addEventListener('click', drawCaptcha);
    }
  }

  // ===================== картинки =====================
  // Любую картинку перерисовываем в JPEG прямо в браузере: меньше весит и не тащит с собой место съёмки
  async function toImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth) throw new Error('empty');
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
  function jpeg(img, side, quality) {
    const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';   // у JPEG нет прозрачности
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', quality);
    return url.startsWith('data:image/jpeg;base64,') ? url.slice(23) : '';
  }
  function fit(img, tries, maxChars) {
    for (const [side, quality] of tries) {
      const b64 = jpeg(img, side, quality);
      if (b64 && b64.length <= maxChars) return b64;
    }
    return '';
  }
  async function addFiles(files) {
    if (busy) return;
    let error = '';
    showError('');
    for (const file of [...files]) {
      if (pics.length + loadingPics >= LIMITS.images) { error = words.picsMany(LIMITS.images); break; }
      if (file.type && !file.type.startsWith('image/')) { error = words.notPic(file.name); continue; }
      if (file.size > LIMITS.sourceBytes) { error = words.picBig(file.name, LIMITS.sourceBytes / 1024 / 1024); continue; }
      loadingPics++;
      try {
        const img = await toImage(file);
        const full = fit(img, [[1600, 0.85], [1600, 0.7], [1280, 0.7], [1000, 0.6]], Math.floor(LIMITS.fullBytes / 3) * 4);
        const thumb = fit(img, [[360, 0.75], [320, 0.6], [240, 0.5], [160, 0.4]], LIMITS.thumbChars);
        if (!full || !thumb) throw new Error('too big');
        pics.push({ full, thumb });
      } catch (e) { console.error(e); error = words.picBroken(file.name); }
      loadingPics--;
      drawPics();
    }
    if (error) showError(error);
  }
  function drawPics() {
    if (!$('sg-pics')) return;
    $('sg-pics').innerHTML = pics.map((p, i) => `<div class="sg-pic"><img src="data:image/jpeg;base64,${p.thumb}" alt="${esc(words.pic(i + 1))}"><button type="button" data-del="${i}" aria-label="${esc(words.picDel(i + 1))}">✕</button></div>`).join('');
    const full = pics.length >= LIMITS.images;
    $('sg-drop').classList.toggle('is-full', full);
    $('sg-file').disabled = full;
  }

  // ===================== форма =====================
  function showError(text) {
    const el = $('sg-error');
    if (!el) return;
    el.hidden = !text;
    el.innerHTML = text ? icon('alert') + `<span>${esc(text)}</span>` : '';
  }
  const textMax = () => opts.textMax || LIMITS.textMax;
  function count() {
    const n = $('sg-text').value.length, max = textMax();
    $('sg-count').textContent = n > max * 0.8 ? `${n} / ${max}` : '';
    $('sg-count').classList.toggle('is-over', n > max);
  }
  function setBusy(on) {
    busy = on;
    const b = $('sg-send');
    if (!b) return;
    const label = b.querySelector('span');
    b.disabled = on;
    if (on) { label.dataset.was = label.textContent; label.textContent = words.sending; }
    else if (label.dataset.was) label.textContent = label.dataset.was;
  }

  async function send(e) {
    e.preventDefault();
    if (busy) return;
    const now = opts;
    const stop = (msg, el) => { showError(msg); if (el) el.focus(); return null; };
    const text = $('sg-text').value.trim();
    const msg = now.collect(text, stop);
    if (!msg) return;
    if (msg.nick.length > LIMITS.nickMax) return stop(words.nickLong(LIMITS.nickMax));
    if (text.length > textMax()) return stop(words.tooLong(textMax()), $('sg-text'));
    if (loadingPics) return stop(words.picsWait);
    if (widget === null) return stop(words.captchaWait);
    const captcha = grecaptcha.getResponse(widget);
    if (!captcha) return stop(words.captchaTick);

    showError('');
    setBusy(true);
    try {
      await Suggest.post(now.conf.api, { a: 'send', nick: msg.nick, text: msg.text, images: pics, captcha, client: client() });
      store.set(now.draft, '');
      pics = [];
      busy = false;
      now.done(msg);
    } catch (err) {
      setBusy(false);
      // Приём закрыт на стороне приёмника: форма остаётся, чтобы текст не пропал
      showError(words.codes ? words.codes[err.code] || words.codes[''] : err.message);
      if (widget !== null) grecaptcha.reset(widget);   // галочка одноразовая, для новой попытки нужна новая
    }
  }

  function draw(o) {
    opts = o;
    words = o.words || RU;
    o.box.replaceChildren(o.tpl.content.cloneNode(true));
    $('sg-text').value = store.get(o.draft);
    $('sg-form').addEventListener('submit', send);
    $('sg-text').addEventListener('input', () => { store.set(opts.draft, $('sg-text').value.slice(0, 5000)); count(); });
    $('sg-file').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    $('sg-pics').addEventListener('click', e => {
      const b = e.target.closest('[data-del]');
      if (b && !busy) { pics.splice(+b.dataset.del, 1); drawPics(); }
    });
    const drop = $('sg-drop');
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('is-over'); addFiles(e.dataTransfer.files); });
    count();
    drawPics();
    drawCaptcha();
  }
  document.addEventListener('paste', e => {
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter(f => f.type.startsWith('image/'));
    if (files.length && $('sg-form')) { e.preventDefault(); addFiles(files); }
  });

  // Вместо формы: значок, заголовок, пояснение и кнопка
  function state(box, iconName, title, text, button, onClick) {
    box.innerHTML = `<div class="sg-state">${icon(iconName)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${button ? `<button type="button" class="btn">${esc(button)}</button>` : ''}</div>`;
    if (button) box.querySelector('button').addEventListener('click', onClick);
  }

  window.SuggestForm = { draw, state, client, store, get busy() { return busy; } };
})();
