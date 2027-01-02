// Поднимает номера версий ?v=N у всех изменённых скриптов и стилей, а у оверлеев OBS ещё и const VERSION.
//   node tools/bump-versions.mjs        запускать перед коммитом, можно несколько раз подряд
// Сравнивает файлы с последним коммитом: что поменялось, у того номер становится на единицу больше, чем в нём.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
const lines = s => s.split('\n').filter(Boolean);
const atHead = f => { try { return git('show', 'HEAD:' + f); } catch { return ''; } };
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const all = lines(git('ls-files', '--cached', '--others', '--exclude-standard')).filter(f => fs.existsSync(path.join(ROOT, f)));
const assets = all.filter(f => /^(core|kits|modules)\/.*\.(js|css)$/.test(f));
const pages = all.filter(f => /^[^/]+\.html$/.test(f));
const changed = new Set(lines(git('diff', '--name-only', 'HEAD')).concat(lines(git('ls-files', '--others', '--exclude-standard'))));
const heads = new Map();
const head = f => { if (!heads.has(f)) heads.set(f, atHead(f)); return heads.get(f); };

// Ссылки бывают полные (modules/hall/hall.page.js?v=1) и соседние внутри core (nav.css?v=3)
const refs = file => {
  const full = file.replace(/[.]/g, '\\.'), near = path.basename(file).replace(/[.]/g, '\\.');
  return from => new RegExp(`((?<![\\w./-])(?:${full}${path.dirname(from) === path.dirname(file) ? '|(?:\\./)?' + near : ''})\\?v=)(\\d+)`, 'g');
};
let touched = true;
while (touched) {   // стиль или скрипт может сам ссылаться на другой: тогда поднимаем и его
  touched = false;
  for (const file of assets.filter(f => changed.has(f))) {
    const where = [...assets, ...pages], re = refs(file);
    const old = Math.max(0, ...where.flatMap(f => [...head(f).matchAll(re(f))].map(m => +m[2])));
    if (!old) continue;   // новый файл, номер уже стоит в разметке
    for (const f of where) {
      const before = read(f), after = before.replace(re(f), (m, a) => a + (old + 1));
      if (after === before) continue;
      fs.writeFileSync(path.join(ROOT, f), after);
      if (!changed.has(f)) { changed.add(f); touched = true; }
      console.log(`${f}: ${file} → v${old + 1}`);
    }
  }
}

const d = new Date(), today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
for (const f of pages.filter(f => changed.has(f))) {
  const re = /(const VERSION = ')([^']+)(')/, now = re.exec(read(f)), was = re.exec(head(f));
  if (!now || !was || now[2] !== was[2]) continue;
  const [day, n] = was[2].split('.'), next = day === today ? `${today}.${+n + 1}` : `${today}.1`;
  fs.writeFileSync(path.join(ROOT, f), read(f).replace(re, `$1${next}$3`));
  console.log(`${f}: VERSION ${next}`);
}
