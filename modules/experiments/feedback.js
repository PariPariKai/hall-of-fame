// Отзывы на странице experiments.html: программа, версия, текст, скриншоты. Подключается перед experiments.page.js.
// Отзыв уходит в тот же приёмник, что идеи «Предложки» (server/suggest), читается в админке на вкладке «Предложка».
//   XFeedback.start(проекты, настройки)  — вызвать один раз, когда всё загрузилось
//   XFeedback.can(проект)                — можно ли оставить о нём отзыв
//   XFeedback.open('streamfit')          — показать форму с выбранной программой
window.XFeedback = (() => {
  'use strict';
  const { LIMITS } = Suggest;
  const TEXT_MAX = LIMITS.textMax - 120;   // столько приёмник принимает, минус первая строка с программой и версией
  const KINDS = ['opinion', 'bug', 'idea'];
  const NICK = 'hof-suggest-nick';
  const $ = id => document.getElementById(id);
  const t = XLang.t;
  let apps = [], conf = null, drawn = false, sent = false;
  const pick = { app: '', version: '', kind: 'opinion' };

  // О чём можно писать: у проекта есть рабочая ссылка, то есть его реально попробовать
  const testable = x => !!(x.id && (x.links || []).some(l => l && l.url));
  const can = x => !!conf && testable(x);

  // ---------- версии: из релизов GitHub, а где их нет, из data/experiments.json ----------
  const versionsCache = {};
  async function versionsOf(x) {
    if (!x) return [];
    if (x.repo && !versionsCache[x.id]) {
      versionsCache[x.id] = fetch(`https://api.github.com/repos/${x.repo}/releases?per_page=30`, { signal: AbortSignal.timeout(8000) })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(list => list.filter(r => !r.draft).map(r => r.tag_name.replace(/^v(?=\d)/, '')))
        .catch(e => { console.warn('Версии с GitHub:', e.message); delete versionsCache[x.id]; return []; });
    }
    const found = (await versionsCache[x.id]) || [];
    return found.length ? found : x.versions || (x.version ? [x.version] : []);
  }

  const option = (value, label, cls) => { const o = new Option(label, value); if (cls) o.className = cls; return o; };
  async function fillVersions() {
    const sel = $('fb-version'), x = apps.find(a => a.id === pick.app);
    $('fb-version-field').hidden = !x || !(x.repo || x.versions || x.version);
    if ($('fb-version-field').hidden) { sel.replaceChildren(option('-', '-')); return; }
    sel.disabled = true;
    sel.replaceChildren(option('', t('fbVersionLoading')));
    const list = await versionsOf(x);
    if (!sel.isConnected || pick.app !== x.id) return;   // пока грузили, выбрали другую программу или сменили язык
    sel.replaceChildren(option('', t('fbVersionPick')), ...list.map(v => option(v, v)), option('?', t('fbVersionUnknown')));
    sel.value = list.includes(pick.version) || pick.version === '?' ? pick.version : '';
    sel.disabled = false;
  }

  function collect(text, stop) {
    const x = apps.find(a => a.id === pick.app);
    if (!x) return stop(t('fbNoApp'), $('fb-app'));
    const version = $('fb-version').value;
    if (!version) return stop(t('fbNoVersion'), $('fb-version'));
    if (text.length < LIMITS.textMin) return stop(t('fbShort'), $('sg-text'));
    const nick = $('fb-nick').value.trim();
    return {
      typedNick: nick,
      // Без имени — у каждого браузера своё: приёмник считает частоту и по нику, общий «Гость» закрыл бы отзывы всем
      nick: nick || 'Guest-' + SuggestForm.client().slice(0, 5),
      text: Suggest.packFeedback({ app: x.title, version: version === '?' || version === '-' ? '' : version, kind: pick.kind, lang: XLang.lang }, text),
    };
  }

  function draw() {
    const box = $('fb-box');
    drawn = true; sent = false;
    SuggestForm.draw({
      box, tpl: $('fb-tpl'), conf, draft: 'hof-feedback-draft', textMax: TEXT_MAX, lang: XLang.lang, words: t('form'), collect,
      done({ typedNick }) {
        sent = true;
        if (typedNick) SuggestForm.store.set(NICK, typedNick);
        thanks();
        box.scrollIntoView({ block: 'center', behavior: 'smooth' });
      },
    });
    XLang.fill(box);
    $('fb-nick').value = SuggestForm.store.get(NICK);
    $('fb-app').replaceChildren(option('', t('fbAppPick')), ...apps.map(x => option(x.id, XLang.pick(x).title)));
    $('fb-app').value = pick.app;
    $('fb-app').addEventListener('change', e => { pick.app = e.target.value; pick.version = ''; fillVersions(); });
    $('fb-version').addEventListener('change', e => { pick.version = e.target.value; });
    $('fb-kind').innerHTML = KINDS.map(k => `<label class="chip"><input type="radio" name="fb-kind" value="${k}"${k === pick.kind ? ' checked' : ''}>${esc(t('fbKinds')[k])}</label>`).join('');
    $('fb-kind').addEventListener('change', e => { pick.kind = e.target.value; });
    fillVersions();
  }
  const thanks = () => SuggestForm.state($('fb-box'), 'check', t('fbDone'), t('fbDoneText'), t('fbMore'), () => { pick.version = ''; draw(); });

  function open(id) {
    if (!conf) return;
    if (id && apps.some(x => x.id === id)) {
      if (pick.app !== id) pick.version = '';
      pick.app = id;
      if (drawn && !sent && !SuggestForm.busy) { $('fb-app').value = id; fillVersions(); }
    }
    if (!drawn || (sent && id)) draw();
    $('feedback').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function start(items, config) {
    const c = Suggest.setup(config);
    apps = items.filter(testable);
    if (!c.api || !c.sitekey || !apps.length) return;   // приём не настроен: ни формы, ни кнопок
    conf = c;
    $('feedback').hidden = false;
    document.querySelectorAll('[data-feedback]').forEach(b => { b.hidden = false; });
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-feedback]');
      if (!b) return;
      e.preventDefault();
      open(b.dataset.feedback);
    });
    // Капча тяжёлая: форму рисуем, только когда до неё долистали или нажали кнопку
    const seen = new IntersectionObserver(list => { if (list.some(x => x.isIntersecting)) { seen.disconnect(); if (!drawn) draw(); } }, { rootMargin: '300px' });
    seen.observe($('feedback'));
    XLang.onChange(() => { if (drawn && !SuggestForm.busy) { if (sent) thanks(); else draw(); } });
  }

  return { start, can, open };
})();
