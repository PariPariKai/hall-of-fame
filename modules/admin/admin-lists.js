// Простые списки: зал славы, призы, друзья, прайс-лист, шаблоны.
'use strict';

// ===================== зал славы и призы =====================
const RANKS = [['artifact', 'Артефакт'], ['legendary', 'Легендарный'], ['epic', 'Эпический']];
const RANK_TONE = { artifact: 'active', legendary: 'show', epic: 'sub' };
const winnersSection = {
  id: 'winners', label: 'Зал славы', icon: 'trophy', group: 'Зрители', path: 'data/winners.json', page: 'hall.html', one: 'Победа',
  addLabel: 'Добавить победу', search: 'Приз или ник...',
  fields: [
    { k: 'nick', label: 'Победитель', type: 'nick', required: true, w: '200px' },
    { k: 'prize', label: 'Приз', required: true, w: '280px' },
    { k: 'rank', label: 'Редкость', type: 'select', options: RANKS, hint: 'эпические на сайте не показываются' },
    { k: 'chance', label: 'Шанс', w: '100px', ph: '2%' },
    { k: 'date', label: 'Дата', type: 'date' },
    { k: 'unique', label: 'Уникальный приз', type: 'bool', on: 'Карточка-перевёртыш' },
    { k: 'quote', label: 'Цитата / комментарий', type: 'textarea', rows: 2 },
    { k: 'prize_image_url', label: 'Картинка приза', type: 'cover', hint: 'для уникальных' },
  ],
  title: it => it.prize || 'Без приза',
  defaults: () => ({ rank: 'artifact', date: todayStr(), unique: 'FALSE' }),
  row: it => ({
    poster: it.prize_image_url || avatarOf(it.nick), shape: it.prize_image_url ? '' : 'round', title: winnersSection.title(it),
    small: truthy(it.unique) ? 'уникальный' : '', sub: it.quote ? '«' + it.quote + '»' : '', nick: it.nick,
    tag: { tone: RANK_TONE[low(it.rank)] || 'queue', label: (RANKS.find(r => r[0] === low(it.rank)) || [0, it.rank || '—'])[1] },
    aux: it.chance, date: it.date ? esc(shortDay(it.date)) : '',
  }),
  filters: [
    { id: 'all', label: 'Все', fn: () => true },
    ...RANKS.map(([id, label]) => ({ id, label, fn: it => low(it.rank) === id })),
    { id: 'unique', label: 'Уникальные', fn: it => truthy(it.unique) },
  ],
  sorts: [
    { id: 'new', label: 'Новые', fn: (a, b) => ts(b.date) - ts(a.date) },
    { id: 'nick', label: 'По нику', fn: (a, b) => a.nick.localeCompare(b.nick) },
  ],
  match: (it, q) => low(it.prize).includes(q) || low(it.nick).includes(q),
};
const prizesSection = {
  id: 'prizes', label: 'Призы', icon: 'gem', group: 'Сайт', path: 'data/prizes.json', page: 'hall.html', one: 'Баннер приза',
  addLabel: 'Добавить баннер', search: 'Название...',
  note: 'Баннеры «Текущие призы» над залом славы. Без картинки баннер не показывается.',
  fields: [
    { k: 'title', label: 'Подпись', w: '260px' },
    { k: 'link', label: 'Ссылка по клику', type: 'url', w: '260px' },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на сайте' },
    { k: 'image_url', label: 'Картинка баннера', type: 'cover', shape: 'wide' },
  ],
  title: it => it.title || it.link || 'Баннер',
  defaults: () => ({ active: 'TRUE' }),
  row: it => ({ poster: it.image_url, shape: 'wide', title: prizesSection.title(it), sub: it.link, tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: '', date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.title).includes(q) || low(it.link).includes(q),
};
const isOn = it => String(it.active || '').trim() === '' || truthy(it.active);
// Прайс-лист (prices.html): что можно заказать за донат
const PRICE_ICONS = [['film', 'Фильм'], ['tv', 'Сериал'], ['torii', 'Аниме'], ['gamepad', 'Игра'], ['flame', 'Боль'], ['mic', 'Голос'],
  ['star', 'Звезда'], ['crown', 'Корона'], ['gem', 'Камень'], ['coins', 'Монеты'], ['ticket', 'Билет'], ['sparkles', 'Искры'], ['swords', 'Мечи'], ['hand', 'Ладонь'], ['volume', 'Звук']];
const PRICE_SCHEMES = [['', 'Нет'], ['movie', 'Фильм: вечер кино до и после старта'], ['outbid', 'Перебить: лесенка x2 со смайлами'],
  ['series', 'Сериал: что влезает в вечер'],
  ['game', 'Игра: подарок в зачёт тарифа (нужны тарифы)'],
  ['mute', 'Мут: ползунок-калькулятор (тарифы «10 минут», «1 час», последний без минут = до конца стрима)']];
const pricesSection = {
  id: 'prices', label: 'Прайс-лист', icon: 'coins', group: 'Сайт', path: 'data/prices.json', page: 'prices.html', one: 'Товар',
  addLabel: 'Добавить товар', search: 'Название...',
  note: 'Что можно заказать за донат. На сайте товары свёрнуты, по клику раскрываются. Порядок как в списке.',
  fields: [
    { k: 'title', label: 'Название', required: true, w: '260px' },
    { k: 'price', label: 'Цена', w: '120px', hint: 'число = ₽, или текст: x2, от 1200' },
    { k: 'icon', label: 'Иконка', type: 'select', options: PRICE_ICONS },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на сайте' },
    { k: 'tagline', label: 'Одной строкой', w: '420px', hint: 'под названием' },
    { k: 'perks', label: 'Плюсы', type: 'textarea', rows: 4, hint: 'строка = плюс; «Заголовок: пояснение»' },
    { k: 'how', label: 'Как заказать', w: '420px', hint: 'рядом с кнопкой «Задонатить»' },
    { k: 'donate_url', label: 'Ссылка кнопки «Задонатить»', type: 'url', w: '420px', hint: 'пусто: ссылка на донат из настроек' },
    { k: 'tiers', label: 'Тарифы', type: 'textarea', rows: 3, hint: 'строка = тариф «Название: цена: подпись»; *Название = «Выгоднее всего», !Название = красный «тяжёлый»; пусто = без тарифов' },
    { k: 'details', label: 'Все условия', type: 'textarea', rows: 7, hint: 'строка = пункт; спрятаны под кнопкой' },
    { k: 'addon_to', label: 'Дополнение к', w: '160px', hint: 'id товара (movie01): плашка прилепится под него; пусто = сама по себе' },
    { k: 'look', label: 'Оформление', type: 'select', options: [['', 'Обычное'], ['ny', 'Новогодний ивент: гирлянда, красный с золотом']] },
    { k: 'scheme', label: 'Схема', type: 'select', options: PRICE_SCHEMES, hint: 'картинка-пояснение; цены считает от цены фильма' },
  ],
  title: it => it.title || 'Товар',
  defaults: () => ({ active: 'TRUE', icon: 'coins' }),
  normalize: vals => { ['perks', 'tiers', 'details'].forEach(k => { vals[k] = String(vals[k] || '').replace(/\r\n/g, '\n'); }); },
  row: it => ({ poster: '', shape: 'none', title: it.title || 'Товар', sub: it.tagline || '',
    tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: /^\d+$/.test(String(it.price || '').trim()) ? it.price + ' ₽' : (it.price || ''), date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.title).includes(q) || low(it.tagline).includes(q),
};
const friendsSection = {
  id: 'friends', label: 'Рекомендую', icon: 'sparkles', group: 'Сайт', path: 'data/friends.json', page: 'index.html', one: 'Друг-стример',
  addLabel: 'Добавить стримера', search: 'Ник...',
  note: 'Баннеры друзей-стримеров на главной. Робот сам сожмёт картинку и положит копию на сайт.',
  fields: [
    { k: 'nick', label: 'Ник', required: true, w: '200px' },
    { k: 'url', label: 'Ссылка', type: 'url', w: '260px', hint: 'пусто — Twitch по нику' },
    { k: 'active', label: 'Показывать', type: 'bool', emptyOn: true, on: 'Виден на главной' },
    { k: 'image_url', label: 'Баннер 5:1', type: 'cover', shape: 'wide' },
  ],
  title: it => it.nick,
  defaults: () => ({ active: 'TRUE' }),
  row: it => ({ poster: it.image_url, shape: 'wide', title: it.nick, sub: it.url, tag: isOn(it) ? { tone: 'done', label: 'Показан' } : { tone: 'queue', label: 'Скрыт' }, aux: '', date: '' }),
  filters: [{ id: 'all', label: 'Все', fn: () => true }],
  sorts: [{ id: 'order', label: 'Как на сайте', fn: null }],
  match: (it, q) => low(it.nick).includes(q),
};

// ===================== шаблоны: пасты для рейдов, стили титров =====================
// Вкладка на templates.html = значение tab: вписал новое имя — появилась новая вкладка
const TPL_TABS = ['Паста', 'Титры'];
const tplTabs = () => [...new Set(TPL_TABS.concat(items('templates').map(it => it.tab).filter(Boolean)))];
const tplTitle = it => it.title || String(it.text || '').trim().split('\n')[0].slice(0, 60) || 'Без текста';
const templatesSection = {
  id: 'templates', label: 'Шаблоны', icon: 'copy', group: 'Стрим', path: 'data/templates.json', page: 'templates.html', one: 'Шаблон',
  addLabel: 'Добавить шаблон', search: 'Текст или название...',
  note: 'Пасты для рейдов, стили титров и прочие тексты под копирование.',
  fields: [
    { k: 'tab', label: 'Вкладка', required: true, w: '200px', suggest: tplTabs, hint: 'новое имя — новая вкладка' },
    { k: 'title', label: 'Название', w: '300px', hint: 'необязательно' },
    { k: 'text', label: 'Текст', type: 'textarea', rows: 8, required: true },
  ],
  title: tplTitle,
  defaults: () => ({ tab: (views.templates && views.templates.filter !== 'all' && views.templates.filter) || TPL_TABS[0] }),
  normalize: vals => { vals.text = vals.text.replace(/\r\n/g, '\n'); },
  row: it => {
    const n = [...String(it.text || '')].length;
    return { // паста длиннее 500 символов не влезет в одно сообщение Twitch
      poster: '', shape: 'none', title: tplTitle(it), sub: it.title ? String(it.text || '').replace(/\s+/g, ' ').slice(0, 140) : '',
      tag: it.tab === 'Паста' && n > 500 ? { tone: 'dropped', label: 'Длиннее 500' } : { tone: 'queue', label: it.tab || '—' },
      aux: '', date: n + ' симв.', copy: String(it.text || ''),
    };
  },
  get filters() {
    return [{ id: 'all', label: 'Все', fn: () => true }].concat(tplTabs().map(t => ({ id: t, label: t, fn: it => it.tab === t })));
  },
  sorts: [
    { id: 'order', label: 'Как на сайте', fn: null },
    { id: 'title', label: 'А–Я', fn: (a, b) => tplTitle(a).localeCompare(tplTitle(b), 'ru') },
  ],
  match: (it, q) => low(it.title).includes(q) || low(it.text).includes(q),
};
