// Стыковка: правила полёта без картинки и звука (поэтому их можно гонять в node, см. конец docs/DOCK.md).
// x, y — отклонение от оси шлюза (вправо и вверх — плюс), z — метры до шлюза, v — скорость сближения.
// Задержка трансляции учтена в трёх местах: толчок гаснет сам, сила толчка делится на число играющих,
// а команда по устаревшей картинке (секунд 15 назад она была верной) почти не мешает и ошибкой не считается.

export const RULES = {
  metersPerMinute: 350,     // длина маршрута на минуту полёта
  startSpeed: 5.5, minSpeed: 1.5, maxSpeed: 13,
  perfect: { off: 1.1, v: 3.6 },   // идеально, если не хуже
  ok: { off: 3.4, v: 6.2 },        // хуже этого — авария
  maxOff: 14,
  stepMove: 1.7, stepSpeed: 1.1,   // толчок от одного человека, если он играет один
  crowd: 0.7,                      // на сколько толпа делит силу: n^0.7
  tau: 1.3,                        // за сколько секунд гаснет толчок
  late: 15,                        // «старая картинка», секунд
  cooldown: 2.5,                   // чаще этого от одного человека не принимаем
  attempts: 3,
};

export const DIRS = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] };
const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };

// ===================== команды из чата =====================
const WORDS = {
  left: 'влево лево налево левее left ← ⬅ 👈', right: 'вправо право направо правее right → ➡ 👉',
  up: 'вверх верх наверх выше up ↑ ⬆ 👆 ☝', down: 'вниз низ ниже down ↓ ⬇ 👇',
  plus: '+ плюс быстрее газ ускорить faster ➕', minus: '- минус медленнее тормоз тормози стоп slower ➖',
};
const DICT = new Map(Object.entries(WORDS).flatMap(([cmd, list]) => list.split(' ').map(w => [w, cmd])));

// Сообщение — команда, только если в нём нет ничего, кроме команд: «влево», «Влево!!!», «вверх вправо», «++», «⬅️⬅️»
export function parseCommand(text) {
  const clean = String(text).toLowerCase()
    .replace(/[\u{E0000}-\u{E007F}\uFE0F\u200B-\u200D\u{1F3FB}-\u{1F3FF}]/gu, '')   // невидимые символы и оттенки эмодзи
    .replace(/[−–—]/g, '-').replace(/[!.,?)(]+/g, ' ')
    .replace(/([+\-←→↑↓⬅➡⬆⬇👈👉👆👇☝➕➖])/gu, ' $1 ');
  const out = [];
  for (const w of clean.split(/\s+/).filter(Boolean)) {
    const cmd = DICT.get(w);
    if (!cmd) return [];
    if (!out.includes(cmd)) out.push(cmd);
  }
  return out.length <= 2 ? out : [];
}

// Слова без управления: «я» — записаться в экипаж, «старт» — вылет (слушаемся только стримера и модеров)
export function parseWord(text) {
  const w = String(text).toLowerCase().replace(/[^a-zа-яё]+/g, '');
  return w === 'я' ? 'join' : w === 'старт' || w === 'start' ? 'start' : null;
}

// ===================== неприятности =====================
export const TROUBLES = {
  wind: { sec: 13 }, meteors: { sec: 10 }, throttle: { sec: 11 }, blackout: { sec: 12 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class DockSim {
  constructor({ minutes = 5, rng = Math.random, emit = () => {} } = {}) {
    this.minutes = minutes; this.rng = rng; this.emit = emit;
    this.crew = new Map();
    this.attempt = 0; this.totalTime = 0;
    this.place(1);
  }

  place(part) {   // part — какую часть маршрута лететь (вторая попытка короче)
    const r = this.rng, side = () => (r() < 0.5 ? -1 : 1);
    this.route = Math.max(300, RULES.metersPerMinute * this.minutes * part);
    this.z = this.route;
    this.x = side() * (4 + r() * 2.5); this.y = side() * (2.5 + r() * 2);
    this.vx = this.vy = 0;
    this.v = this.vGoal = RULES.startSpeed;
    this.t = 0; this.drift = [0, 0]; this.driftGoal = [0, 0]; this.driftNext = 0;
    this.trouble = null; this.troubleNext = 24; this.bag = [];
    this.history = []; this.done = null;
  }
  launch() { this.attempt++; if (this.attempt > 1) this.place(0.4); }

  // ---------- экипаж ----------
  member(user) {
    let m = this.crew.get(user.login);
    if (!m) { m = { ...user, good: 0, bad: 0, total: 0, last: -99, clock: -99 }; this.crew.set(user.login, m); this.emit('join', m); }
    return m;
  }
  join(user) { const known = this.crew.has(user.login); return { m: this.member(user), fresh: !known }; }
  clock() { return this.totalTime; }
  active() {
    let n = 0;
    for (const m of this.crew.values()) if (this.clock() - m.last < 40) n++;
    return Math.max(1, n);
  }

  // Насколько злой космос: одного человека жалеем, толпе достаётся
  danger() { return clamp(0.38 + 0.2 * Math.log(this.active()), 0.38, 1.5); }

  // ---------- команда ----------
  command(user, cmds, flying = true) {
    const m = this.member(user);
    if (this.clock() - m.last < RULES.cooldown) return null;
    m.last = this.clock();
    if (!flying || this.done) return { m, cmds };
    const share = 1 / this.active() ** RULES.crowd;
    for (const cmd of cmds) {
      const verdict = this.judge(cmd);
      m.total++;
      if (verdict === 'good') m.good++;
      if (verdict === 'bad') m.bad++;
      const power = verdict === 'late' ? 0.15 : 1;
      if (DIRS[cmd]) {
        const push = RULES.stepMove * share * power / RULES.tau;
        this.vx += DIRS[cmd][0] * push; this.vy += DIRS[cmd][1] * push;
      } else {
        this.vGoal = clamp(this.vGoal + (cmd === 'plus' ? 1 : -1) * RULES.stepSpeed * share * power, RULES.minSpeed, RULES.maxSpeed);
      }
    }
    return { m, cmds };
  }

  judge(cmd) {
    const useful = s => {
      if (cmd === 'minus') return s.v > this.safeSpeed(s.z);
      if (cmd === 'plus') return s.z > 450 ? s.v < 8 : s.v < 2.2;
      const off = s.x * DIRS[cmd][0] + s.y * DIRS[cmd][1];
      return off < -0.5;
    };
    if (useful(this)) return 'good';
    if (this.history.some(useful)) return 'late';
    if (cmd === 'minus') return 'even';
    if (cmd === 'plus') return this.v > this.safeSpeed(this.z) ? 'bad' : 'even';
    return this.x * DIRS[cmd][0] + this.y * DIRS[cmd][1] > 0.8 ? 'bad' : 'even';
  }

  safeSpeed(z) { return z > 450 ? 9.5 : z > 170 ? 5.6 : RULES.perfect.v - 0.3; }
  off() { return Math.hypot(this.x, this.y); }
  eta() { return this.z / Math.max(this.v, 0.1); }

  // ---------- подсказка ----------
  hint() {
    if (this.v > this.safeSpeed(this.z)) return { id: 'fast', cmd: 'minus', hot: this.z < 170 };
    const ax = Math.abs(this.x), ay = Math.abs(this.y);
    if (Math.max(ax, ay) > 0.95) {
      const side = ax >= ay ? (this.x > 0 ? 'right' : 'left') : (this.y > 0 ? 'up' : 'down');
      return { id: 'off-' + side, side, cmd: OPPOSITE[side], hot: Math.max(ax, ay) > RULES.ok.off };
    }
    if (this.v < 2.2 && this.z > 60) return { id: 'slow', cmd: 'plus', hot: false };
    return { id: 'even', cmd: null, hot: false };
  }

  // ---------- время ----------
  step(dt) {
    this.totalTime += dt;
    if (this.done) return;
    this.t += dt;
    const r = this.rng;

    // ветер космоса: медленно меняет направление, на скорости сносит сильнее, у самого шлюза стихает
    if (this.t >= this.driftNext) {
      const a = r() * Math.PI * 2, f = 0.1 + r() * 0.09;
      this.driftGoal = [Math.cos(a) * f, Math.sin(a) * f * 0.8];
      this.driftNext = this.t + 12 + r() * 10;
    }
    const danger = this.danger(), k = (this.z < 130 ? 0.45 : 1) * (0.65 + this.v / 11) * danger;
    for (let i = 0; i < 2; i++) this.drift[i] += (this.driftGoal[i] - this.drift[i]) * Math.min(1, dt / 2);

    this.runTrouble(dt);

    const keep = Math.exp(-dt / RULES.tau);
    this.vx *= keep; this.vy *= keep;
    let dx = this.vx + this.drift[0] * k, dy = this.vy + this.drift[1] * k;
    if (this.trouble?.type === 'wind') { dx += this.trouble.dir[0] * 0.27 * danger; dy += this.trouble.dir[1] * 0.27 * danger; }
    if (this.z < 40 && this.off() < RULES.ok.off) { dx -= this.x * 0.07; dy -= this.y * 0.07; }   // магниты шлюза
    this.x = clamp(this.x + dx * dt, -RULES.maxOff, RULES.maxOff);
    this.y = clamp(this.y + dy * dt, -RULES.maxOff, RULES.maxOff);
    this.v += (this.vGoal - this.v) * Math.min(1, dt / 1.1);
    this.z -= this.v * dt;

    const h = this.history;
    if (!h.length || this.t - h[h.length - 1].t >= 0.5) {
      h.push({ t: this.t, x: this.x, y: this.y, z: this.z, v: this.v });
      while (h[0].t < this.t - RULES.late) h.shift();
    }
    if (this.z <= 0) this.touch();
  }

  runTrouble(dt) {
    const r = this.rng;
    if (this.trouble) {
      const ev = this.trouble;
      ev.left -= dt;
      if (ev.type === 'throttle') this.vGoal = Math.min(RULES.maxSpeed - 1, this.vGoal + 0.34 * this.danger() * dt);
      if (ev.type === 'meteors' && ev.hits > 0) {   // камень сначала видно в окно, потом удар: нас сносит в другую сторону
        if (!ev.rock && ev.left < ev.nextHit + 1.1) { const side = Object.keys(DIRS)[Math.floor(r() * 4)]; ev.rock = { side, dir: DIRS[side], sec: 1.1 }; this.emit('rock', ev.rock); }
        if (ev.left < ev.nextHit) {
          const hit = 2.5 * this.danger() / RULES.tau;
          this.vx += ev.rock.dir[0] * hit; this.vy += ev.rock.dir[1] * hit;
          this.emit('hit', ev.rock);
          ev.hits--; ev.nextHit -= 2.6; ev.rock = null;
        }
      }
      if (ev.left <= 0) { this.emit('troubleEnd', ev); this.trouble = null; this.troubleNext = this.t + 24 + r() * 14; }
    } else if (this.t >= this.troubleNext && this.z > 230) {
      if (!this.bag.length) this.bag = Object.keys(TROUBLES).sort(() => r() - 0.5);
      const type = this.bag.pop(), sides = Object.keys(DIRS), side = sides[Math.floor(r() * 4)];
      this.trouble = { type, left: TROUBLES[type].sec, sec: TROUBLES[type].sec, side, dir: DIRS[side], hits: 3, nextHit: TROUBLES[type].sec - 3 };
      this.emit('trouble', this.trouble);
    }
  }

  touch() {
    this.z = 0;
    const off = this.off(), v = this.v, { perfect, ok } = RULES;
    const kind = off <= perfect.off && v <= perfect.v ? 'perfect' : off <= ok.off && v <= ok.v ? 'ok' : 'crash';
    if (this.trouble) { this.emit('troubleEnd', this.trouble); this.trouble = null; }
    this.done = { kind, off, v, why: off > ok.off ? 'off' : 'speed', time: this.t };
    this.emit('touch', this.done);
  }

  // ---------- титры ----------
  awards() {
    const all = [...this.crew.values()].filter(m => m.total > 0);
    const top = (list, f) => list.sort((a, b) => f(b) - f(a))[0] || null;
    const pilot = top(all.filter(m => m.good > m.bad), m => m.good - m.bad);
    const saboteur = top(all.filter(m => m !== pilot && m.bad >= 2 && m.bad > m.good), m => m.bad - m.good);
    const busy = top(all.filter(m => m !== pilot && m !== saboteur && m.total >= 3), m => m.total);
    return { pilot, saboteur, busy };
  }
}

// ===================== боты: зрители понарошку, каждый со своей задержкой =====================
const BOT_NAMES = ['Табуретка_3000', 'kot_na_orbite', 'МамаЯвКосмосе', 'pelmen_42', 'Лунтик_Вернулся', 'sonya_zzz', 'ДядяВитя', 'NeZhmiKnopku',
  'чай_с_лимоном', 'valenok', 'Гагарин_внук', 'tapok_judge', 'ЗвёзднаяБелка', 'mr_kaktus', 'Капитан_Носок', 'borsch_lord', 'Тётя_Орбита', 'quiet_otter'];
export class Bots {
  constructor(count, rng = Math.random) {
    this.rng = rng;
    this.list = Array.from({ length: count }, (_, i) => ({
      login: 'bot' + i, nick: BOT_NAMES[i % BOT_NAMES.length] + (i >= BOT_NAMES.length ? i : ''), bot: true,
      lag: 5 + rng() * 9, every: 7 + rng() * 9, next: 1 + rng() * 10, troll: count > 5 && i === 3,
    }));
  }
  // Что написали за этот шаг: [[бот, [команды]], ...]
  tick(sim, flying) {
    const now = sim.clock(), r = this.rng, out = [];
    for (const b of this.list) {
      if (b.next > 30 + now) b.next = now;
      if (now < b.next) continue;
      b.next = now + b.every * (0.6 + r() * 0.8);
      const any = ['left', 'right', 'up', 'down'][Math.floor(r() * 4)];
      if (!flying) { out.push([b, [any]]); continue; }
      const seen = sim.history.find(s => s.t >= sim.t - b.lag);   // картинка, которую видит зритель
      if (!seen || sim.t < b.lag) continue;
      const wanted = DockSim.prototype.hint.call(Object.assign(Object.create(sim), seen)).cmd;
      if (b.troll) { out.push([b, [wanted && OPPOSITE[wanted] || 'plus']]); continue; }
      if (r() < 0.06) out.push([b, [any]]);
      else if (wanted) out.push([b, [wanted]]);
    }
    return out;
  }
}
