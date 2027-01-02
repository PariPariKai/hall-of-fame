// Стыковка: страница игры. Связывает правила (dock-sim), космос (dock-space), кабину (dock-cockpit), звук и чат.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { DockSim, Bots, RULES, DIRS, parseCommand, parseWord } from './dock-sim.js?v=2';
import { makeSpace } from './dock-space.js?v=3';
import { makeCockpit } from './dock-cockpit.js?v=3';
import { makeSound } from './dock-sound.js?v=2';

const $ = id => document.getElementById(id), stage = $('stage'), qs = new URLSearchParams(location.search);
const num = (key, def, a, b) => { const v = parseFloat(qs.get(key)); return isFinite(v) ? Math.max(a, Math.min(b, v)) : def; };
const MINUTES = num('min', 5, 1, 15), AUTO = num('auto', 0, 0, 3600), NOSE = 3.2, AIM_Y = 480;
const IGNORE = new Set('nightbot streamelements moobot fossabot wizebot streamlabs soundalerts sery_bot commanderroot'.split(' '));
const spread = z => 1 + z * 0.02;   // издалека отклонение в метрах больше, чтобы его было видно в окно

const KEYS = { left: ['←', 'влево', ''], right: ['→', 'вправо', ''], up: ['↑', 'вверх', ''], down: ['↓', 'вниз', ''], plus: ['+', 'быстрее', 'пиши +'], minus: ['-', 'медленнее', 'пиши -'] };
const SIDE = { left: 'влево', right: 'вправо', up: 'вверх', down: 'вниз' };
const OPP = { left: 'right', right: 'left', up: 'down', down: 'up' };
// Неприятности: [крупно, мелко, голосом]. Вариантов несколько, идут по очереди
const TROUBLE = {
  wind: ev => [
    ['Солнечный ветер', `нас тащит ${SIDE[ev.side]}, не сдаёмся`, `Солнечный ветер. Нас тащит ${SIDE[ev.side]}.`],
    ['Опять сквозняк', `дует ${SIDE[ev.side]}, кто открыл окно?`, `Сквозняк. Дует ${SIDE[ev.side]}. Кто открыл окно?`],
  ],
  meteors: () => [
    ['Метеориты!', 'сейчас нас посшибает с курса', 'Метеориты. Держитесь за кресло.'],
    ['Снова метеориты', 'каско такое не покрывает', 'Снова метеориты. Каско такое не покрывает.'],
  ],
  throttle: () => [
    ['Газ заклинило!', 'пишите <b>-</b>, пока не разогнались', 'Заклинило газ. Тормозите всем чатом.'],
    ['Кот спит на педали', 'пишите <b>-</b>, будить жалко', 'Кот уснул на педали газа. Тормозите всем чатом.'],
  ],
  blackout: () => [
    ['Свет вырубило', 'рулим на глаз', 'Кто выключил свет? Рулим на глаз.'],
    ['Опять темно', 'за свет платил кто-нибудь?', 'Опять темно. За свет платил кто-нибудь?'],
  ],
};
const trouble = ev => { const list = TROUBLE[ev.type](ev); return list[(ev.nth || 0) % list.length]; };
// Станция на связи: [за сколько метров, крупно, мелко, голосом]
const RADIO = [
  [1450, 'Станция на связи', 'мы вас видим, к сожалению', 'Станция на связи. Мы вас видим. К сожалению.'],
  [1150, 'Вопрос от станции', 'а права у вас вообще есть?', 'Вопрос от станции. А права у вас вообще есть?'],
  [1000, 'Тысяча метров', 'чайник уже поставили', 'Тысяча метров. Чайник уже поставили.'],
  [750, 'Просьба от станции', 'не сбейте шаурму, там очередь', 'Просьба от станции. Не сбейте шаурму, там очередь.'],
  [500, 'Пятьсот метров', 'страховка кончилась вчера', 'Пятьсот метров. Страховка кончилась вчера.'],
  [330, 'Станция на связи', 'мы на всякий случай отошли', 'Мы на всякий случай отошли подальше.'],
  [200, 'Двести метров', 'утку пристегнули?', 'Двести метров. Утку пристегнули?'],
  [100, 'Сто метров', 'дышим ровно', 'Сто метров. Дышим ровно.'],
];
const CALM = ['так держать', 'даже подозрительно', 'утка одобряет', 'инструктор открыл глаза', 'маме можно не звонить', 'никто ничего не трогает', 'сами в шоке'];

// Знак команды одним рисунком: стрелки в шрифтах разной величины
const TURN = { left: 180, right: 0, up: -90, down: 90 };
const mark = id => `<svg class="mark" viewBox="-12 -12 24 24"><path transform="rotate(${TURN[id] || 0})" d="${id in TURN ? 'M-9 0H8M1-7L8 0L1 7' : id === 'plus' ? 'M-8 0H8M0-8V8' : 'M-8 0H8'}"/></svg>`;

// ===================== картинка =====================
await Promise.all(['700 40px "Sofia Sans Extra Condensed"', '600 40px "Martian Mono"'].map(f => document.fonts.load(f, 'Шлюз').catch(() => {})));
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const space = makeSpace(renderer, spread), cabin = makeCockpit(renderer);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1920, 1080, { type: THREE.HalfFloatType, samples: 4 }));
const cabinPass = new RenderPass(cabin.scene, cabin.camera); cabinPass.clear = false; cabinPass.clearDepth = true;
const bloom = new UnrealBloomPass(new THREE.Vector2(960, 540), 0.32, 0.5, 1.25);
[new RenderPass(space.scene, space.camera), cabinPass, bloom, new OutputPass()].forEach(p => composer.addPass(p));

function resize() {
  const w = Math.min(innerWidth, innerHeight * 16 / 9), px = Math.min(w * devicePixelRatio, 2560);
  document.documentElement.style.fontSize = w / 192 + 'px';
  composer.setPixelRatio(1); renderer.setPixelRatio(1);
  renderer.setSize(Math.round(px), Math.round(px * 9 / 16), false); composer.setSize(Math.round(px), Math.round(px * 9 / 16));
  const c = $('nav'), k = Math.max(1, px / 1920); c.width = 350 * k; c.height = 212 * k;
}
addEventListener('resize', resize); resize();

const sound = makeSound(num('vol', 80, 0, 100) / 100);

// ===================== состояние =====================
let sim, bots = null, phase = 'load', phaseT = 0, time = 0, shake = 0, flash = 0, shown = { id: '', at: -9 }, marks = [], radio = null, nth = {}, autoLeft = AUTO, darkAt = -1, bang = null, tugX = 0, orbit = 0, lastWarn = -99, aside = 1;
const counts = {}, trail = [];
function setPhase(p) { phase = p; phaseT = 0; stage.dataset.phase = p; }

function emit(type, data) {
  if (type === 'join') { sound.fx.join(); if (phase === 'lobby') paintLobby(); }
  if (type === 'trouble') {
    data.nth = nth[data.type] = (nth[data.type] ?? -1) + 1;
    sound.fx.alarm(); sound.say(trouble(data)[2], true);
    if (data.type === 'blackout') darkAt = time + 2.4;
  }
  if (type === 'troubleEnd' && data.type === 'blackout') { darkAt = -1; if (phase === 'flight') sound.fx.on(); }
  if (type === 'rock') { space.rock(data.dir, data.sec); sound.fx.whoosh(data.sec, -data.dir[0]); }
  if (type === 'hit') {
    shake = Math.max(shake, 1); flash = 0.16; sound.fx.hit(); cabin.kick(data.dir[0] * 1.6, data.dir[1] * 1.6); tugX += data.dir[0] * 0.16; bang = { side: data.side, at: time };
    cabin.crack(960 - data.dir[0] * 620 + (Math.random() - 0.5) * 120, 430 + data.dir[1] * 210 + (Math.random() - 0.5) * 60);
  }
  if (type === 'touch') touch(data);
}

function reset() {
  sim = new DockSim({ minutes: MINUTES, emit });
  Object.keys(KEYS).forEach(k => { counts[k] = 0; }); paintKeys();
  $('feed').textContent = $('floats').textContent = ''; $('credits').textContent = '';
  space.station.userData.reset(); space.blast.userData.stop(); space.ship.visible = false; cabinPass.enabled = true;
  darkAt = -1; bang = null; cabin.mend(); flash = shake = 0; autoLeft = AUTO; trail.length = 0; shown = { id: '', at: -9 };
  setPhase('lobby'); paintLobby();
}
function launch() {
  sim.launch(); marks = RADIO.filter(([m]) => m < sim.route - 100); radio = null;
  space.blast.userData.stop(); space.station.userData.reset(); cabinPass.enabled = true; cabin.mend(); bang = null; trail.length = 0; flash = 0;
  setPhase('flight');
  sound.fx.push('plus', 1);
  sound.say(sim.attempt === 1 ? 'Поехали!' : 'Выдан запасной корабль. Этот не разбейте.', true);
}
function touch(res) {
  if (res.kind === 'crash') { shake = 1.6; flash = 1; sound.fx.boom(); setPhase('blast'); cabinPass.enabled = false; space.blast.userData.start(); return; }
  shake = res.kind === 'perfect' ? 0.35 : 1; sound.fx.dock();
  setPhase('docked');
  setTimeout(() => { sound.fx.win(); sound.say((res.kind === 'perfect' ? 'Есть касание! Идеально.' : 'Припарковались, как смогли.') + ' Молодцы! Стрим начинается.', true); }, 1500);
}

// ===================== команды =====================
function play(user, cmds) {
  const flying = phase === 'flight';
  if (!flying && phase !== 'lobby') return;
  const res = sim.command(user, cmds, flying);
  if (!res) return;
  const k = 1 / Math.sqrt(sim.active());
  cmds.forEach(cmd => {
    counts[cmd]++; bumpKey(cmd); cabin.flip(); sound.fx.push(cmd, k); floatNick(res.m, cmd);
    if (DIRS[cmd]) { cabin.kick(DIRS[cmd][0] * 0.2 * k, DIRS[cmd][1] * 0.2 * k); tugX += DIRS[cmd][0] * 0.07 * k; }
  });
  if (flying) feed(res.m, cmds.map(c => KEYS[c][0]).join(' ')); else paintLobby();
}
// «я» — записаться в экипаж. Можно и посреди полёта
function enlist(user) {
  if (phase !== 'lobby' && phase !== 'flight') return;
  const { m, fresh } = sim.join(user);
  if (fresh && phase === 'flight') feed(m, 'в экипаже');
}
// «старт» от стримера или модера. После титров собирает новый экипаж
function order() { if (phase === 'lobby') launch(); else if (phase === 'credits') reset(); }
function feed(m, text) {
  const li = document.createElement('li'), s = document.createElement('span'); li.style.color = m.color; s.textContent = text; li.append(m.nick + ' ', s);
  $('feed').append(li); while ($('feed').children.length > 6) $('feed').firstChild.remove();
}
// Откуда и куда летит ник. Места занимаются по кругу, чтобы ники не ложились друг на друга
const SPOT = { left: [400, 250, -9, 0], right: [1530, 250, 9, 0], up: [960, 235, 0, -5], down: [960, 640, 0, 5], plus: [960, 590, 0, -6], minus: [960, 590, 0, 6] };
let lane = 0;
function floatNick(m, cmd) {
  const box = $('floats'); if (box.children.length > 16) return;
  const [x, y, dx, dy] = SPOT[cmd], el = document.createElement('div'), flat = !dx, n = lane++ % 6;
  el.className = 'float'; el.textContent = `${KEYS[cmd][0]} ${m.nick}`; el.style.color = m.color;
  el.style.left = (x + (flat ? [-330, 110, -110, 330, -220, 220][n] : 0)) / 10 + 'rem'; el.style.top = (y + (flat ? [0, 0, 46, 46, 92, 92][n] : n * 48)) / 10 + 'rem';
  el.style.setProperty('--dx', dx + 'rem'); el.style.setProperty('--dy', dy + 'rem');
  el.addEventListener('animationend', () => el.remove()); box.append(el);
}

// ===================== приборы =====================
function paintKeys() {
  $('keys').innerHTML = Object.entries(KEYS).map(([id, [, word, tip]]) => `<div class="key" id="key-${id}"><b>${mark(id)}</b><span>${word}</span><em>${tip || 0}</em></div>`).join('');
}
function bumpKey(cmd) {
  const el = $('key-' + cmd); el.lastChild.textContent = counts[cmd];
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
}
function board(id, tone, sign, main, sub) {
  if (shown.id === id || (time - shown.at < 1.4 && !id.startsWith('!'))) return;
  shown = { id, at: time };
  $('board').className = 'screen board ' + tone; $('board-sign').innerHTML = sign && mark(sign); $('board-main').textContent = main; $('board-sub').innerHTML = sub;   // sub — только свои строки
}
const write = cmd => `пишите в чат: <b>${cmd === 'plus' ? '+' : cmd === 'minus' ? '-' : KEYS[cmd][1]}</b>`;
function paintBoard() {
  if (phase === 'lobby') return board('!lobby', '', '', 'Идёт набор экипажа', 'рулит весь чат, скафандр свой');
  if (phase === 'docked') return board('!docked', 'calm', '', 'Есть касание!', sim.done.kind === 'perfect' ? 'как по учебнику' : 'бампер потом поправим');
  if (bang && time - bang.at < 2.2) return board('!bang' + bang.at, 'hot', OPP[bang.side], `Бум! Снесло ${SIDE[bang.side]}`, write(OPP[bang.side]));
  const ev = sim.trouble;
  if (ev && ev.sec - ev.left < 4) { const [main, sub] = trouble(ev); return board('!' + ev.type, 'hot', '', main, sub); }
  const h = sim.hint();
  if (radio && time - radio.at < 3.4 && !h.hot && (sim.z > 250 || !h.cmd)) return board('!radio' + radio.at, 'calm', '', radio.main, radio.sub);
  if (h.side) return board(h.id, h.hot ? 'hot' : '', h.cmd, `Сносит ${SIDE[h.side]}`, write(h.cmd));
  if (h.id === 'fast') return board('fast', h.hot ? 'hot' : '', 'minus', h.hot ? 'Тормози!' : 'Слишком быстро', write('minus'));
  if (h.id === 'slow') return board('slow', '', 'plus', 'Еле ползём', write('plus'));
  const n = Math.floor(time / 6); if (n % 2 && sim.z > 450 && sim.v < 7) return board('even+', 'calm', '', 'Идём ровно', 'скучно? <b>+</b> прибавит газу');
  return board('even' + n, 'calm', '', 'Идём ровно', CALM[(n >> 1) % CALM.length]);
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const put = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
function paintInstruments() {
  paintBoard();
  const h = phase === 'flight' ? sim.hint() : {}, safe = sim.safeSpeed(sim.z), fast = sim.v > safe && phase === 'flight';
  Object.keys(KEYS).forEach(k => $('key-' + k).classList.toggle('want', h.cmd === k));
  put('sp-dist', Math.round(sim.z) + ' м'); put('sp-eta', clock(sim.eta())); put('sp-now', (phase === 'docked' ? 0 : sim.v).toFixed(1)); put('sp-word', phase === 'docked' ? 'приехали' : fast ? 'быстро' : 'норма');
  $('speed').classList.toggle('fast', fast); $('sp-safe').style.width = safe / RULES.maxSpeed * 100 + '%'; $('sp-pin').style.left = sim.v / RULES.maxSpeed * 100 + '%';
  const dark = darkAt > 0 && time > darkAt; if (dark !== stage.classList.contains('dark')) { stage.classList.toggle('dark', dark); if (dark) sound.fx.off(); }
  if (dark) ['board', 'nav', 'speed'].forEach((id, i) => $(id).classList.toggle('spark', Math.sin(time * 31 + i * 2) * Math.sin(time * 11 + i) > 0.86));
  paintNav();
}
function paintNav() {   // точка — шлюз относительно нас: рулить надо к ней
  const c = $('nav'), g = c.getContext('2d'), k = c.width / 350, R = 92, s = R / 9; g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#07120d'; g.fillRect(0, 0, 350, 212); g.translate(175, 106);
  g.strokeStyle = 'rgba(143,240,192,.22)'; g.lineWidth = 1; for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(i * 29, -106); g.lineTo(i * 29, 106); g.moveTo(-175, i * 29); g.lineTo(175, i * 29); g.stroke(); }
  g.fillStyle = 'rgba(143,240,192,.14)'; g.strokeStyle = '#8ff0c0'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, RULES.ok.off * s, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.arc(0, 0, RULES.perfect.off * s + 3, 0, 7); g.stroke();
  const p = [Math.max(-165, Math.min(165, -sim.x * s)), Math.max(-96, Math.min(96, sim.y * s))];
  if (phase === 'flight' && (!trail.length || time - trail[trail.length - 1][2] > 0.4)) { trail.push([...p, time]); if (trail.length > 26) trail.shift(); }
  trail.forEach(([x, y], i) => { g.fillStyle = `rgba(255,179,64,${i / trail.length * 0.5})`; g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fill(); });
  const good = sim.off() <= RULES.ok.off; g.fillStyle = good ? '#8ff0c0' : sim.off() > 7 ? '#ff4a2e' : '#ffb340'; g.beginPath(); g.arc(...p, 8, 0, 7); g.fill();
  g.font = '700 22px "Sofia Sans Extra Condensed"'; g.textAlign = p[0] > 100 ? 'right' : 'left'; g.fillText('шлюз', p[0] + (p[0] > 100 ? -14 : 14), p[1] + 7);
}
const probe = new THREE.Vector3();
function paintGate() {
  probe.set(0, 0, 0).project(space.camera);
  const behind = probe.z > 1, x = (probe.x + 1) * 96, y = (1 - probe.y) * 54, out = behind || x < 21 || x > 171 || y < 18 || y > 76;
  const w = Math.max(8, Math.min(40, 620 / (sim.z + NOSE + 4)));
  $('gate').style.display = out ? 'none' : ''; $('gate').style.transform = `translate(${x}rem, ${y}rem)`; $('gate').style.width = $('gate').style.height = w + 'rem'; $('gate').style.margin = -w / 2 + 'rem';
  $('gate').classList.toggle('ok', sim.off() <= RULES.ok.off); put('gate-m', `шлюз ${Math.round(sim.z)} м`);
  $('gate-arrow').style.display = out ? 'block' : 'none';
  if (out) { const a = Math.atan2(sim.y, -sim.x); $('gate-arrow').style.transform = `translate(${96 + Math.cos(a) * 50}rem, ${48 + Math.sin(a) * 24}rem) rotate(${a}rad)`; }
}

// ===================== сбор экипажа, титры =====================
function paintLobby() {
  const all = [...sim.crew.values()];
  put('lobby-n', String(all.length)); put('lobby-word', 'в экипаже');
  $('lobby-names').innerHTML = all.slice(-14).reverse().map(m => `<span style="color:${esc(m.color)}">${esc(m.nick)}</span>`).join(' ');
}
const ENDINGS = {
  perfect: ['Молодцы! Стрим начинается', ['Состыковались идеально. Станция в шоке, мы тоже.', 'Состыковались идеально. Инструктор плачет от счастья.']],
  ok: ['Молодцы! Стрим начинается', ['Припарковались как смогли. Вмятина была до нас.', 'Состыковались. Бампер отвалился, но так даже лучше.']],
  crash: ['Зато стрим начинается', [`Кораблей разбито: ${RULES.attempts}. До станции дойдём пешком.`]],
};
function credits() {
  const { kind, off, v } = sim.done, [title, leads] = ENDINGS[kind], lead = leads[Math.floor(Math.random() * leads.length)], { pilot, saboteur, busy } = sim.awards();
  const who = m => `<span style="color:${esc(m.color)}">${esc(m.nick)}</span>`, times = (n, a, b, c) => `${n} ${plural(n, a, b, c)}`;
  const crew = [...sim.crew.values()].filter(m => m.total || !m.bot).sort((a, b) => b.total - a.total);
  const rows = [];
  if (pilot) rows.push(['Лучший пилот', who(pilot) + `<small>${times(pilot.good, 'точный толчок', 'точных толчка', 'точных толчков')}</small>`]);
  if (saboteur) rows.push(['Главный саботажник', who(saboteur) + `<small>не туда ${times(saboteur.bad, 'раз', 'раза', 'раз')}</small>`]);
  if (busy) rows.push(['Не отпускал штурвал', who(busy) + `<small>${times(busy.total, 'команда', 'команды', 'команд')}</small>`]);
  if (kind !== 'crash') rows.push(['Моральная поддержка', '<span style="color:#ffc81e">Утка</span><small>ни разу не помогла</small>']);
  $('credits').innerHTML = `<h2>${title}</h2><p class="lead">${lead}</p>
    <div class="stats"><div><b>${off.toFixed(1)} м</b>мимо центра</div><div><b>${v.toFixed(1)} м/с</b>скорость касания</div><div><b>${clock(sim.totalTime - lobbyTime)}</b>в пути</div><div><b>${sim.attempt}</b>${plural(sim.attempt, 'попытка', 'попытки', 'попыток')}</div></div>
    ${rows.length ? `<dl class="awards">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>` : ''}
    <div class="crew" id="crew"><h3>Экипаж</h3><p>${crew.length ? crew.map(who).join(' ') : 'Никого. Корабль летел сам.'}</p></div>`;
  space.blast.userData.stop(); space.ship.visible = kind !== 'crash'; space.station.userData.reset(); cabinPass.enabled = false; orbit = 0;
  setPhase('credits');
}
let lobbyTime = 0;

// ===================== кадр =====================
const noiseCtx = $('static').getContext('2d'), noiseImg = noiseCtx.createImageData(480, 270);
function update(dt) {
  time += dt; phaseT += dt;
  const flying = phase === 'flight';
  if (phase === 'lobby') {
    sim.totalTime += dt; lobbyTime = sim.totalTime;
    if (AUTO) { autoLeft -= dt; put('lobby-go', `Вылет через ${clock(Math.max(0, autoLeft))}`); if (autoLeft <= 0) launch(); } else put('lobby-go', 'Вылет, когда стример или модер напишет: старт');
  }
  if (bots && (flying || phase === 'lobby')) bots.tick(sim, flying).forEach(([b, cmds]) => play(b, cmds));
  if (flying) {
    for (let left = dt; left > 0 && !sim.done; left -= 1 / 30) sim.step(Math.min(left, 1 / 30));
    while (marks.length && sim.z < marks[0][0]) { const [, main, sub, voice] = marks.shift(); radio = { main, sub, at: time }; if (!sim.trouble) sound.say(voice); }
    if (phase === 'flight' && sim.z < 130 && sim.v > RULES.ok.v - 0.6 && time - lastWarn > 9) { lastWarn = time; sound.say('Тормози! Тормози!', true); }
  }
  if (phase === 'docked') { if (phaseT > 2.6) space.station.userData.doors(1); if (phaseT > 6) flash = Math.min(1, (phaseT - 6) / 2); if (phaseT > 8.4) { credits(); flash = 1; } }
  if (phase === 'blast' && phaseT > 4.6) {
    const again = sim.attempt < RULES.attempts;
    $('lost-main').textContent = 'Сигнал потерян'; $('lost-sub').textContent = (sim.done.why === 'off' ? 'Промахнулись мимо шлюза.' : 'Влетели на полном ходу.') + (again ? ' Экипаж цел, ищем запасной корабль' : ' Корабли кончились');
    setPhase('lost'); sound.fx.static(4); sound.say(again ? 'Сигнал потерян. Страховку оформляли?' : 'Корабли кончились. Дальше пешком.', true);
  }
  if (phase === 'lost' && phaseT > 4.6) { if (sim.attempt < RULES.attempts) launch(); else credits(); }

  // --- камера
  const cam = space.camera, view = (x, y) => cam.setViewOffset(1920, 1080, x, y, 1920, 1080);
  if (phase === 'blast' || phase === 'lost') {
    const a = 0.75 + phaseT * 0.05; cam.position.set(Math.sin(a) * 42, 15, Math.cos(a) * 42); cam.lookAt(0, 0, -4); view(0, 0);
  } else if (phase === 'credits') {
    orbit += dt;   // сначала корабль вблизи, потом отъезд: видно, какая станция большая
    const p = sim.done.kind === 'crash' ? 1 : Math.max(0, Math.min(1, (orbit - 7) / 16)), k = p * p * (3 - 2 * p), a = 0.95 - k * 0.2 + Math.sin(orbit * 0.05) * 0.22, r = 30 * (620 / 30) ** k;
    cam.position.set(Math.sin(a) * r, r * 0.34, Math.cos(a) * r + 11 - 180 * k); cam.lookAt(0, 0, 11 - 180 * k); view(-400, 0);
  } else {
    aside += ((phase === 'lobby' ? 1 : 0) - aside) * Math.min(1, dt * (phase === 'lobby' ? 9 : 0.9));   // на сборе станция сбоку от заголовка
    tugX *= Math.exp(-dt * 1.6); const s = spread(sim.z) * (1 - aside), calm = phase === 'docked' ? Math.exp(-phaseT * 2) : 1, slide = phase === 'docked' ? Math.min(1, phaseT / 3) : 0;
    cam.position.set(sim.x * s * (1 - slide * 0.85) + Math.sin(time * 0.5) * 0.05 * calm, sim.y * s * (1 - slide * 0.85) + Math.sin(time * 0.37) * 0.05 * calm, sim.z + NOSE);
    cam.rotation.set(Math.sin(time * 0.31) * 0.004 * calm + sim.vy * 0.006, Math.sin(time * 0.23) * 0.004 * calm - sim.vx * 0.006, (Math.sin(time * 0.19) * 0.008 - tugX * 0.5) * calm); view(-290 * aside, 540 - AIM_Y + 120 * aside);
  }
  cam.updateMatrixWorld();

  const ev = flying ? sim.trouble : null, dark = darkAt > 0 && time > darkAt;
  space.tick(dt, time, { speed: flying || phase === 'lobby' ? sim.v : 0, wind: ev?.type === 'wind' ? ev.dir : null, meteors: ev?.type === 'meteors', cockpit: cabinPass.enabled });
  cabin.tick(dt, time, { alarm: !!ev && ev.type !== 'blackout', dark, roll: cam.rotation.z, yaw: cam.rotation.y, thrust: flying ? sim.v / RULES.maxSpeed : 0.05, nerves: flying ? Math.min(1, sim.off() / 8 + (ev ? 0.35 : 0) + (sim.v > sim.safeSpeed(sim.z) ? 0.3 : 0)) : 0.08 });
  sound.tick(dt, { flying, z: sim.z, speed: flying ? sim.v : 2, dark });

  // --- тряска, вспышка, помехи, приборы
  shake *= Math.exp(-dt * 2.6);
  const tr = shake > 0.01 ? `translate(${(Math.random() - 0.5) * shake * 4}rem, ${(Math.random() - 0.5) * shake * 4}rem) scale(${1 + shake * 0.03})` : '';
  $('view').style.transform = $('hud').style.transform = tr;
  if (phase !== 'docked') flash *= Math.exp(-dt * 1.9);
  $('flash').style.opacity = flash < 0.004 ? 0 : flash;
  if (phase === 'lost') { const d = new Uint32Array(noiseImg.data.buffer); for (let i = 0; i < d.length; i++) { const v = Math.random() * 120 | 0; d[i] = 0xff000000 | v << 16 | v << 8 | v; } noiseCtx.putImageData(noiseImg, 0, 0); }
  if (cabinPass.enabled) { paintInstruments(); paintGate(); }
  if (phase === 'credits') { const c = $('crew'), over = c.scrollHeight - c.clientHeight; if (over > 4) c.scrollTop = Math.max(0, (phaseT - 5) * 28 % (over + 260)); }
}

// ===================== кнопки =====================
const doThe = {
  go: order,
  bots() { bots = bots ? null : new Bots(num('bots', 8, 1, 200)); bots?.list.forEach(b => { b.color = hof.nickColor('', b.login + b.nick, 0.68); }); paintTools(); },
  sound() { sound.toggle(); paintTools(); },
  full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); },
  reset() { reset(); },
};
function paintTools() { document.querySelector('[data-do=bots]').classList.toggle('on', !!bots); document.querySelector('[data-do=sound]').classList.toggle('on', sound.on); }
$('tools').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { doThe[b.dataset.do](); b.blur(); } });
const captain = { login: '#captain', nick: 'Капитан', color: '#ffd27a' };
const HOT = { Space: 'go', KeyB: 'bots', KeyM: 'sound', KeyF: 'full', KeyR: 'reset' };
const STEER = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Equal: 'plus', NumpadAdd: 'plus', Minus: 'minus', NumpadSubtract: 'minus' };
addEventListener('pointerdown', () => { sound.start(); paintTools(); });
addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  sound.start();
  if (HOT[e.code]) { e.preventDefault(); doThe[HOT[e.code]](); } else if (STEER[e.code]) { e.preventDefault(); play(captain, [STEER[e.code]]); }
  paintTools();
});
let idle = 0; const wake = () => { stage.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => stage.classList.add('idle'), 2600); };
addEventListener('pointermove', wake); wake();

// ===================== чат =====================
async function connect() {
  const cfg = await hof.config().catch(() => ({}));
  if (cfg.streamer_name) captain.nick = cfg.streamer_name;
  const channel = qs.get('channel') || (String(cfg.streamer_twitch_url || '').match(/twitch\.tv\/(\w+)/i) || [])[1];
  if (!channel) { $('status').textContent = 'Канал не указан'; return; }
  TwitchChat.connect(channel, {
    emotes: false,
    onStatus: s => { $('status').textContent = s === 'online' ? `Чат ${channel} на связи` : 'Подключаюсь к чату'; },
    onBan: login => { if (sim.crew.delete(login)) paintLobby(); },
    onMessage: m => {
      if (IGNORE.has(m.login)) return;
      const word = parseWord(m.text), user = { login: m.login, nick: m.nick, color: m.color };
      if (word === 'start') { if (m.boss) order(); return; }
      if (word === 'join') { enlist(user); return; }
      const cmds = parseCommand(m.text); if (cmds.length) play(user, cmds);
    },
  });
}

put('lobby-when', `Стрим примерно через ${MINUTES} ${plural(MINUTES, 'минуту', 'минуты', 'минут')}.`);
reset(); connect();
if (qs.has('bots') && num('bots', 0, 0, 200) > 0) doThe.bots();
if (AUTO) sound.start();   // в OBS звук разрешён без нажатия
paintTools();
hof.autoUpdate(VERSION, { busy: () => phase !== 'lobby' || sim.crew.size > 0 });

const timer = new THREE.Timer(); timer.connect?.(document);
renderer.setAnimationLoop(() => { timer.update(); update(Math.min(timer.getDelta(), 0.2)); composer.render(); });

// Для проверки: dock.skip(30) — промотать 30 секунд, dock.sim — состояние полёта
window.dock = { get sim() { return sim; }, get phase() { return phase; }, play, cabin, skip(sec) { for (let i = 0; i < sec * 15; i++) update(1 / 15); composer.render(); }, renderer };
