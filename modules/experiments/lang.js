// Язык страницы experiments.html: русский или английский, переключается на месте, без перезагрузки.
// Здесь надписи самой страницы. Тексты проектов и вступление — в data/experiments.json, английские рядом с русскими в поле en.
//   XLang.lang             — 'ru' или 'en'
//   XLang.t('ключ', {n})   — надпись на текущем языке; в разметке то же самое делает data-t="ключ" (и data-t-ph для placeholder)
//   XLang.pick(запись)     — запись, у которой поля из en легли поверх русских (когда включён английский)
//   XLang.set('en'), XLang.onChange(fn), XLang.fill(узел)
// Какой язык первым: ?lang= в адресе, потом выбранный раньше, потом откуда пришёл (с этого сайта — русский), потом язык браузера.
window.XLang = (() => {
  'use strict';
  const KEY = 'hof-lang', LANGS = ['ru', 'en'];
  const T = {
    ru: {
      pageTitle: 'Эксперименты — Hall of Fame', title: 'Эксперименты', langLabel: 'Язык страницы',
      subtitle: 'Программы, игры и моды, собранные с нейросетями', testing: 'ждут тестеров:',
      count: n => `${n} ${plural(n, 'эксперимент', 'эксперимента', 'экспериментов')}`,
      donate: 'Закинуть донат', feedback: 'Оставить отзыв', twitch: 'Я на Twitch',
      loading: 'Загружаю эксперименты...', empty: 'Пока пусто. Первый эксперимент уже в работе.', failed: 'Не удалось загрузить эксперименты. Обнови страницу чуть позже.',
      all: 'Все', untitled: 'Без названия', madeWith: 'Сделано с: ', version: 'Версия', needs: 'Что нужно', inside: 'Что внутри', how: 'Как это сделано', soon: '· скоро', cardFeedback: 'Отзыв',
      cardFeedbackFor: x => `Оставить отзыв: ${x.name}`,
      shot: x => `${x.title}: скриншот ${x.i} из ${x.n}`, shotN: n => `Скриншот ${n}`, prev: 'Предыдущий скриншот', next: 'Следующий скриншот', close: 'Закрыть',
      kinds: { game: ['Игра', 'Игры'], mod: ['Мод', 'Моды и патчи'], tool: ['Программа', 'Программы'], site: ['Сайт', 'Сайты'], other: ['Другое', 'Другое'] },
      statuses: { done: 'Готово', testing: 'Нужны тестеры', wip: 'В работе', soon: 'Скоро' },
      links: { play: 'Играть', download: 'Скачать', video: 'Видео', source: 'Исходники', page: 'Открыть' },
      hosts: { gdrive: 'Google Диск', yadisk: 'Яндекс Диск' }, browsers: { yandex: 'Яндекс Браузер' },
      fbTitle: 'Попробовал? Рассказывай', fbNote: 'Что понравилось, что бесит, что сломалось. Читаю всё сам.',
      fbApp: 'Что пробовал', fbAppPick: 'Выбери из списка', fbVersion: 'Версия', fbVersionPick: 'Выбери версию', fbVersionUnknown: 'Не знаю', fbVersionLoading: 'Загружаю...',
      fbKind: 'О чём речь', fbKinds: { opinion: 'Мнение', bug: 'Баг', idea: 'Идея' },
      fbText: 'Отзыв', fbTextPh: 'Если баг: что делал, что ждал и что вышло',
      fbNick: 'Имя или ник', fbNickPh: 'Можно не писать', fbPics: 'Прикрепить скриншоты', fbPicsNote: 'До 3 штук', fbPicsPc: '. Можно перетащить или вставить через Ctrl+V',
      fbSend: 'Отправить', fbFoot: 'Отзыв увижу только я, на сайте он не появится. Ждёшь ответа? Оставь в тексте, где тебя найти.',
      fbNoApp: 'Выбери, что пробовал.', fbNoVersion: 'Выбери версию. Не помнишь, так и отметь.', fbShort: 'Распиши чуть подробнее.',
      fbDone: 'Улетело!', fbDoneText: 'Спасибо, прочитаю.', fbMore: 'Написать ещё', fbClosed: 'Отзывы пока не принимаются', fbClosedText: 'Загляни попозже.',
    },
    en: {
      pageTitle: 'PariPariKai: free apps, games and mods', title: 'Experiments', langLabel: 'Page language',
      subtitle: 'Apps, games and mods built with AI', testing: 'testers wanted:',
      count: n => `${n} ${n === 1 ? 'project' : 'projects'}`,
      donate: 'Donate', feedback: 'Leave feedback', twitch: 'Me on Twitch',
      loading: 'Loading...', empty: 'Nothing here yet. The first one is in the works.', failed: 'Could not load the projects. Try refreshing in a minute.',
      all: 'All', untitled: 'Untitled', madeWith: 'Made with: ', version: 'Version', needs: 'What you need', inside: "What's inside", how: 'How it was made', soon: '· soon', cardFeedback: 'Feedback',
      cardFeedbackFor: x => `Leave feedback: ${x.name}`,
      shot: x => `${x.title}: screenshot ${x.i} of ${x.n}`, shotN: n => `Screenshot ${n}`, prev: 'Previous screenshot', next: 'Next screenshot', close: 'Close',
      kinds: { game: ['Game', 'Games'], mod: ['Mod', 'Mods'], tool: ['App', 'Apps'], site: ['Site', 'Sites'], other: ['Other', 'Other'] },
      statuses: { done: 'Ready', testing: 'Testers wanted', wip: 'In progress', soon: 'Soon' },
      links: { play: 'Play', download: 'Download', video: 'Video', source: 'Source', page: 'Open' },
      hosts: { gdrive: 'Google Drive', yadisk: 'Yandex Disk' }, browsers: { yandex: 'Yandex Browser' },
      fbTitle: 'Tried something? Tell me', fbNote: "What you liked, what's annoying, what broke. I read everything myself.",
      fbApp: 'What did you try', fbAppPick: 'Pick from the list', fbVersion: 'Version', fbVersionPick: 'Pick a version', fbVersionUnknown: 'Not sure', fbVersionLoading: 'Loading...',
      fbKind: 'What is it', fbKinds: { opinion: 'Opinion', bug: 'Bug', idea: 'Idea' },
      fbText: 'Your feedback', fbTextPh: 'For a bug: what you did, what you expected, what happened',
      fbNick: 'Name or nickname', fbNickPh: 'Optional', fbPics: 'Attach screenshots', fbPicsNote: 'Up to 3', fbPicsPc: '. Drag them here or paste with Ctrl+V',
      fbSend: 'Send', fbFoot: "Only I will see this, it won't show up on the site. Want a reply? Leave a contact in the text.",
      fbNoApp: 'Pick what you tried.', fbNoVersion: 'Pick a version. Not sure? There is an option for that.', fbShort: 'A bit more detail, please.',
      fbDone: 'Sent!', fbDoneText: "Thanks, I'll read it.", fbMore: 'Write another one', fbClosed: 'Feedback is closed for now', fbClosedText: 'Come back a bit later.',
      // надписи общей формы (modules/suggest/suggest-form.js), русские лежат в ней самой
      form: {
        sending: 'Sending...', captchaLoading: 'Loading the captcha...', captchaFailed: 'The captcha did not load. Turn off your ad blocker for this page or try another network.', captchaAgain: 'Try again',
        captchaWait: 'The captcha is still loading.', captchaTick: 'Tick "I\'m not a robot".', picsWait: 'One second, still preparing the pictures.',
        picsMany: n => `No more than ${n} pictures.`, notPic: f => `"${f}" is not a picture.`, picBig: (f, mb) => `"${f}" is too big. ${mb} MB max.`, picBroken: f => `Can't open "${f}". Try JPG or PNG.`,
        pic: n => `Picture ${n}`, picDel: n => `Remove picture ${n}`, tooLong: n => `Too long, ${n} characters max.`, nickLong: n => `That name is too long, ${n} characters max.`,
        codes: {
          network: "Couldn't reach the server. Check your connection and try again.", closed: 'Feedback is closed for now.', captcha: 'The captcha expired. Tick the box again.', 'captcha-down': 'Google did not answer the captcha check. Try again in a minute.',
          often: "That's a lot of messages in a row. Take a break and try later.", busy: 'Too many people are writing right now. Try again in 10 minutes.', full: 'The mailbox is full. Come back later.',
          nick: 'Something is wrong with the name. Try another one.', text: 'Something is wrong with the text. Try rewording it.', image: 'One of the pictures did not go through. Try another one.', big: 'Too heavy. Remove one picture.',
          '': 'Something broke. Try again later.',
        },
      },
    },
  };

  const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return ''; } };
  function detect() {
    const asked = new URLSearchParams(location.search).get('lang');
    if (LANGS.includes(asked)) return asked;
    if (LANGS.includes(saved())) return saved();
    try { if (new URL(document.referrer).origin === location.origin) return 'ru'; } catch (e) { /* пришли не по ссылке */ }
    return /^(ru|uk|be|kk|ky)\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || '') ? 'ru' : 'en';
  }

  let lang = detect();
  const listeners = [];
  const t = (key, arg) => { const v = T[lang][key]; return typeof v === 'function' ? v(arg) : v; };

  function pick(x) {
    if (lang === 'ru' || !x.en) return x;
    const links = Array.isArray(x.links) ? x.links.map((l, i) => Object.assign({}, l, (x.en.links || [])[i])) : x.links;
    return Object.assign({}, x, x.en, { links });
  }

  // Надписи разметки: data-t — текст, data-t-ph — подсказка в поле, data-t-label — подпись для чтения с экрана
  function fill(root) {
    root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    root.querySelectorAll('[data-t-ph]').forEach(el => { el.placeholder = t(el.dataset.tPh); });
    root.querySelectorAll('[data-t-label]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.tLabel)); });
  }
  function apply() {
    document.documentElement.lang = lang;
    document.title = t('pageTitle');
    fill(document);
    document.querySelectorAll('[data-lang]').forEach(b => {
      b.classList.toggle('is-active', b.dataset.lang === lang);
      b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    });
  }
  function set(next) {
    if (!LANGS.includes(next) || next === lang) return;
    lang = next;
    try { localStorage.setItem(KEY, lang); } catch (e) { /* в следующий раз спросим браузер */ }
    const url = new URL(location.href);
    url.searchParams.set('lang', lang);   // скопируют ссылку — откроется на том же языке
    history.replaceState(null, '', url);
    apply();
    listeners.forEach(fn => fn(lang));
    window.dispatchEvent(new Event('resize'));   // меню стало другой высоты: гирлянда и сугробы пересчитаются
  }
  // Сразу, до отрисовки: по html[lang] прячется русское меню
  document.documentElement.lang = lang;
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.addEventListener('click', e => { const b = e.target.closest('[data-lang]'); if (b) set(b.dataset.lang); });
  });

  return { get lang() { return lang; }, t, pick, fill, set, onChange: fn => listeners.push(fn) };
})();
