// Код страницы suggest.html (раздел suggest). Подключается из suggest.html, после suggest.js.
(function () {
'use strict';
const { LIMITS } = Suggest;
const $ = id => document.getElementById(id);
const DRAFT = 'hof-suggest-draft', NICK = 'hof-suggest-nick', CLIENT = 'hof-suggest-client';
const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  set(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* без хранилища просто не запомним */ } },
};
let conf = null, pics = [], widget = null, busy = false, loadingPics = 0;

function state(iconName, title, text, button) {
  $('sg-box').innerHTML = `<div class="sg-state">${icon(iconName)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${button ? `<button type="button" class="btn" id="sg-again">${esc(button)}</button>` : ''}</div>`;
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
    s.src = `https://${host}/recaptcha/api.js?render=explicit&hl=ru&onload=sgCaptchaLoaded`;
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
  box.innerHTML = '<p class="hint-inline">Загружаю капчу...</p>';
  try {
    await loadCaptcha();
    if (!box.isConnected) return;
    const el = document.createElement('div');
    box.replaceChildren(el);
    widget = grecaptcha.render(el, {
      sitekey: conf.sitekey, theme: 'dark', size: box.clientWidth < 304 ? 'compact' : 'normal',
      callback: () => showError(''),
    });
  } catch (e) {
    console.error(e);
    if (!box.isConnected) return;
    box.innerHTML = '<p class="hint-inline" role="alert">Капча не загрузилась. Выключи блокировщик рекламы для этой страницы или попробуй другую сеть.</p><button type="button" class="btn btn--sm" style="margin-top:8px">Загрузить еще раз</button>';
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
function draw(img, side, quality) {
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
    const b64 = draw(img, side, quality);
    if (b64 && b64.length <= maxChars) return b64;
  }
  return '';
}
async function addFiles(files) {
  if (busy) return;
  const list = [...files];
  let error = '';
  showError('');
  for (const file of list) {
    if (pics.length + loadingPics >= LIMITS.images) { error = `Больше ${LIMITS.images} картинок не влезет.`; break; }
    if (file.type && !file.type.startsWith('image/')) { error = `"${file.name}" - не картинка.`; continue; }
    if (file.size > LIMITS.sourceBytes) { error = `"${file.name}" слишком большая. Максимум ${LIMITS.sourceBytes / 1024 / 1024} МБ.`; continue; }
    loadingPics++;
    try {
      const img = await toImage(file);
      const full = fit(img, [[1600, 0.85], [1600, 0.7], [1280, 0.7], [1000, 0.6]], Math.floor(LIMITS.fullBytes / 3) * 4);
      const thumb = fit(img, [[360, 0.75], [320, 0.6], [240, 0.5], [160, 0.4]], LIMITS.thumbChars);
      if (!full || !thumb) throw new Error('too big');
      pics.push({ full, thumb });
    } catch (e) { console.error(e); error = `"${file.name}" не открывается. Попробуй JPG или PNG.`; }
    loadingPics--;
    drawPics();
  }
  if (error) showError(error);
}
function drawPics() {
  if (!$('sg-pics')) return;
  $('sg-pics').innerHTML = pics.map((p, i) => `<div class="sg-pic"><img src="data:image/jpeg;base64,${p.thumb}" alt="Картинка ${i + 1}"><button type="button" data-del="${i}" aria-label="Убрать картинку ${i + 1}">✕</button></div>`).join('');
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
function count() {
  const n = $('sg-text').value.length;
  $('sg-count').textContent = n > LIMITS.textMax * 0.8 ? `${n} / ${LIMITS.textMax}` : '';
  $('sg-count').classList.toggle('is-over', n > LIMITS.textMax);
}
function setBusy(on) {
  busy = on;
  const b = $('sg-send');
  if (!b) return;
  b.disabled = on;
  b.querySelector('span').textContent = on ? 'Отправляю...' : 'Отправить';
}
function client() {   // случайная метка браузера, только чтобы один человек не слал пачками
  let id = store.get(CLIENT);
  if (!id) { id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''); store.set(CLIENT, id); }
  return id;
}

async function send(e) {
  e.preventDefault();
  if (busy) return;
  const nick = $('sg-nick').value.trim(), text = $('sg-text').value.trim();
  const stop = (msg, el) => { showError(msg); if (el) el.focus(); };
  if (!nick) return stop('Впиши ник, чтобы было кому сказать спасибо.', $('sg-nick'));
  if (nick.length > LIMITS.nickMax) return stop(`Ник длинноват, максимум ${LIMITS.nickMax} символов.`, $('sg-nick'));
  if (text.length < LIMITS.textMin) return stop('Распиши идею чуть подробнее.', $('sg-text'));
  if (text.length > LIMITS.textMax) return stop(`Слишком длинно, максимум ${LIMITS.textMax} символов.`, $('sg-text'));
  if (loadingPics) return stop('Секунду, картинки еще готовятся.');
  if (widget === null) return stop('Капча еще не загрузилась.');
  const captcha = grecaptcha.getResponse(widget);
  if (!captcha) return stop('Поставь галочку "Я не робот".');

  showError('');
  setBusy(true);
  try {
    await Suggest.post(conf.api, { a: 'send', nick, text, images: pics, captcha, client: client() });
    store.set(NICK, nick);
    store.set(DRAFT, '');
    pics = [];
    busy = false;
    state('check', 'Улетело!', 'Стример прочитает. Если идея зайдет, она появится тут.', 'Еще идея');
    $('sg-again').addEventListener('click', drawForm);
    $('sg-box').scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (err) {
    setBusy(false);
    // Приём закрыт на стороне приёмника: форма остаётся, чтобы текст не пропал
    showError(err.message);
    grecaptcha.reset(widget);   // галочка одноразовая, для новой попытки нужна новая
  }
}

function drawForm() {
  $('sg-box').replaceChildren($('sg-tpl').content.cloneNode(true));
  $('sg-nick').value = store.get(NICK);
  $('sg-text').value = store.get(DRAFT);
  $('sg-form').addEventListener('submit', send);
  $('sg-text').addEventListener('input', () => { store.set(DRAFT, $('sg-text').value.slice(0, 5000)); count(); });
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

// ===================== опубликованные идеи =====================
async function loadPublic() {
  let items;
  try { items = (await Suggest.get(conf.api, { a: 'list' })).items; } catch (e) { console.warn(e); return; }   // форма важнее, список просто не покажем
  if (!Array.isArray(items) || !items.length) return;
  $('sg-ideas').innerHTML = items.map(it => `<article class="idea" data-id="${esc(it.id)}">
    <div class="idea__head"><span class="idea__nick">${esc(it.nick)}</span><span class="idea__date">${esc(Suggest.when(it.at))}</span></div>
    <p class="idea__text">${esc(it.text)}</p>${Suggest.thumbsHTML(it)}</article>`).join('');
  $('sg-public').hidden = false;
}
$('sg-ideas').addEventListener('click', e => {
  const b = e.target.closest('[data-pic]');
  if (b) Suggest.openPicture(b.querySelector('img').src, () => Suggest.get(conf.api, { a: 'image', id: b.closest('.idea').dataset.id, n: b.dataset.pic }));
});

// ===================== запуск =====================
hof.config().then(c => {
  conf = Suggest.setup(c);
  if (!conf.api || !conf.sitekey) return state('clock', 'Прием еще не открыт', 'Скоро тут можно будет накидать идей для стрима. Загляни попозже.');
  drawForm();
  loadPublic();
}).catch(e => {
  console.error(e);
  state('alert', 'Не загрузилось', 'Обнови страницу или загляни чуть позже.');
});
})();
