// Английские картинки StreamFit → experiments/streamfit/en-0N.webp.
// Берёт макет и рендер из проекта StreamFit (store/src) и подменяет в них русские надписи; сам проект не меняет.
// Запуск: node tools/en-images/streamfit.mjs [1,2,...]. Нужны Edge и ffmpeg. Надпись в макете поменялась — скрипт остановится и скажет какая.
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const SRC = process.env.STREAMFIT_SRC || 'E:/Claude  Projects/PariPariStreamFix/store/src';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'experiments', 'streamfit');

const HTML = [
  ['<html lang="ru">', '<html lang="en">'],
  ['Кино<br>на стриме.<br><span class="g">Во весь экран</span>', 'Movie<br>on a stream?<br><span class="g">Go full screen</span>'],
  ['Монитор широкий,<br><span class="g">а кино с ладошку?</span>', 'Huge monitor,<br><span class="g">tiny movie?</span>'],
  ['>БЫЛО<', '>BEFORE<'], ['>СТАЛО<', '>AFTER<'],
  ['left:930px;top:724px;font-size:36px;color:rgb(var(--text))">один клик по 21:9', 'left:930px;top:724px;font-size:36px;color:rgb(var(--text))">one click on 21:9'],
  ['Свет погас. <span class="g">Кино началось</span>', 'Lights off. <span class="g">Movie on</span>'],
  ['Одна кнопка, и всё вокруг видео темнеет на 90%', 'One button dims everything around the video by 90%'],
  ['Прощай, <span class="g">720p</span>', 'Goodbye, <span class="g">720p</span>'],
  ['Twitch режет качество в твоей стране? Вернём.<br>Вплоть до 4K, если стример так стримит', 'Twitch limits quality in your country? Get it back.<br>Up to 4K, if the streamer goes that high'],
  ['Убийца - дворецкий!', 'The butler did it!'],
  ['>Зеркало?</span> <span class="g">Развернём<', '>Mirrored?</span> <span class="g">Flip it back<'],
  ['Одна кнопка, и субтитры снова читаются', 'One button, and the subtitles are readable again'],
  ["'СТРИМЕР ХИТРИТ'", "'SNEAKY STREAMER'"], ["'А МЫ ХИТРЕЕ'", "'SNEAKIER US'"],
  ['Всё в одном<br><span class="g">окошке</span>', 'All in one<br><span class="g">small window</span>'],
  ["'Помнит масштаб для каждого канала', 'Горячие клавиши спят, пока не разбудишь', 'Бесплатно, без рекламы и регистрации', '10 языков'", "'Remembers the zoom for every channel', 'Hotkeys sleep until you wake them', 'Free, no ads, no sign-up', '10 languages'"],
];
const swap = (text, pairs, name) => pairs.reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error(`${name}: не нашёл «${a}»`); return s.replaceAll(a, () => b); }, text);

const tmp = await mkdtemp(join(tmpdir(), 'streamfit-en-'));
try {
  const page = swap(await readFile(join(SRC, 'site-shots.html'), 'utf8'), HTML, 'site-shots.html');
  const left = page.replace(/<!--[\s\S]*?-->|^\s*\/\/.*$|<title>.*?<\/title>/gm, '').match(/.{0,30}[а-яё].{0,30}/gi);
  if (left) throw new Error('Остались русские надписи: ' + left.join(' | '));
  await writeFile(join(tmp, 'page.html'), page);
  const q = s => JSON.stringify(s);
  const render = swap(await readFile(join(SRC, 'render-site.mjs'), 'utf8'), [
    ['dirname(fileURLToPath(import.meta.url))', q(SRC)],
    ["join(HERE, '..', 'site')", q(OUT)],
    ["'_locales', 'ru'", "'_locales', 'en'"], ["getUILanguage: () => 'ru'", "getUILanguage: () => 'en'"],
    ["p === '/hi.png'", `p.endsWith('/site-shots.html') ? ${q(join(tmp, 'page.html'))} : p === '/hi.png'`],
    ['!f.startsWith(TMP)', `!f.startsWith(TMP) && f !== ${q(join(tmp, 'page.html'))}`],
    ['fit3-0${n}.webp', 'en-0${n}.webp'], ["'streamfit-site-render'", "'streamfit-site-render-en'"],
  ], 'render-site.mjs');
  await writeFile(join(tmp, 'render.mjs'), render);
  execFileSync(process.execPath, [join(tmp, 'render.mjs'), ...process.argv.slice(2)], { stdio: 'inherit' });
} finally { await rm(tmp, { recursive: true, force: true }); }
