// Код страницы suggest.html (раздел suggest). Подключается из suggest.html, после suggest.js и suggest-form.js.
(function () {
'use strict';
const { LIMITS } = Suggest;
const { state, store } = SuggestForm;
const $ = id => document.getElementById(id);
const NICK = 'hof-suggest-nick';
const box = $('sg-box');
let conf = null;

function collect(text, stop) {
  const nick = $('sg-nick').value.trim();
  if (!nick) return stop('Впиши ник, чтобы было кому сказать спасибо.', $('sg-nick'));
  if (text.length < LIMITS.textMin) return stop('Распиши идею чуть подробнее.', $('sg-text'));
  return { nick, text };
}
function drawForm() {
  SuggestForm.draw({
    box, tpl: $('sg-tpl'), conf, draft: 'hof-suggest-draft', collect,
    done({ nick }) {
      store.set(NICK, nick);
      state(box, 'check', 'Улетело!', 'Стример прочитает. Если идея зайдет, она появится тут.', 'Еще идея', drawForm);
      box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
  });
  $('sg-nick').value = store.get(NICK);
}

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
  if (!conf.api || !conf.sitekey) return state(box, 'clock', 'Прием еще не открыт', 'Скоро тут можно будет накидать идей для стрима. Загляни попозже.');
  drawForm();
  loadPublic();
}).catch(e => {
  console.error(e);
  state(box, 'alert', 'Не загрузилось', 'Обнови страницу или загляни чуть позже.');
});
})();
