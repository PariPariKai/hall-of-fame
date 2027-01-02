// Общее для «Предложки» и отзывов: страницы suggest.html и experiments.html, вкладка «Предложка» в админке.
// Сами идеи лежат не на сайте, а у стримера в Google (server/suggest/Code.gs, установка — docs/SUGGEST.md).
// Адрес приёмника и открытый ключ капчи — в data/config.json: suggest_api, suggest_sitekey. Они не секретные.
(function () {
  'use strict';
  // Те же ограничения проверяет приёмник (LIMITS в Code.gs). Меняешь здесь — поменяй и там.
  const LIMITS = { textMin: 10, textMax: 2000, nickMax: 40, images: 3, fullBytes: 1024 * 1024, thumbChars: 40000, sourceBytes: 20 * 1024 * 1024 };
  // Только настоящий адрес Google (или свой компьютер при проверке): опечатка в настройках не уведёт идеи и ключ на чужой сайт
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const goodApi = url => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || (LOCAL && /^http:\/\/(localhost|127\.0\.0\.1):\d+\/exec$/.test(url));
  const setup = c => {
    const api = String(c.suggest_api || '').trim(), sitekey = String(c.suggest_sitekey || '').trim();
    return { api: goodApi(api) ? api : '', sitekey };
  };

  // Ответ приёмника: {ok, …}. Любая беда превращается в Error с понятным текстом и code.
  async function read(url, opts) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 90000);
    let data;
    try {
      const res = await fetch(url, Object.assign({ signal: stop.signal, credentials: 'omit' }, opts));
      data = await res.json();
    } catch (e) {
      const err = new Error(navigator.onLine === false ? 'Нет интернета. Проверь связь и отправь еще раз.' : 'Не достучались до приемника. Попробуй еще раз через минуту.');
      err.code = 'network';
      throw err;
    } finally { clearTimeout(timer); }
    if (data && data.ok) return data;
    const err = new Error((data && data.error) || 'Что-то сломалось. Попробуй позже.');
    err.code = (data && data.code) || 'broken';
    throw err;
  }
  const get = (api, params) => read(api + '?' + new URLSearchParams(params));
  // Строка в body = text/plain, без проверочного OPTIONS, на который Apps Script не отвечает
  const post = (api, body) => read(api, { method: 'POST', body: JSON.stringify(body) });

  // Картинки от приёмника — base64 JPEG. Всё, что не похоже, не вставляем.
  const jpegUrl = b64 => (/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b64) ? 'data:image/jpeg;base64,' + b64 : '');
  const thumbsHTML = it => {
    const list = (it.thumbs || []).map((t, n) => [jpegUrl(t), n]).filter(x => x[0]);
    return list.length ? `<div class="idea__pics">${list.map(([src, n]) =>
      `<button type="button" class="idea__pic" data-pic="${n}" aria-label="Открыть картинку ${n + 1}"><img src="${src}" alt=""></button>`).join('')}</div>` : '';
  };
  function when(ms) {
    try { return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: siteProfile.tz }).format(new Date(ms)); } catch (e) { return ''; }
  }

  // Большая картинка поверх страницы. Сразу показываем мини, большая догружается (load — функция, отдаёт base64).
  let box = null;
  async function openPicture(thumbSrc, load) {
    if (!box) {
      box = document.createElement('dialog');
      box.className = 'pic-view';
      box.innerHTML = '<img alt=""><p class="pic-view__note" role="status"></p><button type="button" class="pic-view__x" aria-label="Закрыть">✕</button>';
      box.addEventListener('click', () => box.close());
      document.body.appendChild(box);
    }
    const img = box.querySelector('img'), note = box.querySelector('p');
    img.src = thumbSrc;
    note.textContent = 'Загружаю...';
    box.showModal();
    const mine = box.turn = (box.turn || 0) + 1;
    try {
      const src = jpegUrl((await load()).jpeg);
      if (mine !== box.turn) return;   // уже открыли другую
      if (!src) throw new Error('Картинка не открылась.');
      img.src = src;
      note.textContent = '';
    } catch (e) { if (mine === box.turn) note.textContent = e.message; }
  }

  // Отзывы о программах (experiments.html) идут в тот же приёмник. Что за программа — первой строкой текста,
  // поэтому сам приёмник менять не надо, а в таблице всё читается глазами: [Отзыв | StreamFit | 1.8.1 | bug | en]
  const FEEDBACK = /^\[Отзыв \| ([^|\]\n]+) \| ([^|\]\n]*) \| (\w+) \| (\w+)\]\n?/;
  const plain = s => String(s || '').replace(/[|\]\n]+/g, ' ').trim();
  const packFeedback = (f, text) => `[Отзыв | ${plain(f.app)} | ${plain(f.version) || '-'} | ${f.kind} | ${f.lang}]\n${text}`;
  function parseFeedback(text) {
    const m = FEEDBACK.exec(String(text || ''));
    return m && { app: m[1], version: m[2] === '-' ? '' : m[2], kind: m[3], lang: m[4], text: text.slice(m[0].length) };
  }

  window.Suggest = { LIMITS, goodApi, setup, get, post, thumbsHTML, when, openPicture, packFeedback, parseFeedback };
})();
